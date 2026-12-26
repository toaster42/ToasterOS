package org.toasteros.bench

import android.app.Activity
import android.net.LocalServerSocket
import android.net.LocalSocket
import android.os.Bundle
import android.os.PowerManager
import android.os.Process
import android.os.SystemClock.elapsedRealtimeNanos
import android.view.WindowManager
import android.widget.TextView
import org.json.JSONObject
import java.util.concurrent.TimeoutException
import java.util.concurrent.Executors
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

/** One foreground activity and one authenticated local adb connection per process. */
class MainActivity : Activity() {
    @Volatile private var listener: LocalServerSocket? = null
    @Volatile private var client: LocalSocket? = null
    private var guest: OfflineGuest? = null
    private var resident: Resident? = null
    private var initialized = false
    private val trial = Trial()
    private var checked = false
    private val updates = Executors.newSingleThreadExecutor()
    @Volatile private var pressure = false

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val nonce = intent.getStringExtra("nonce")
        if (nonce == null || !Regex("[0-9a-f]{32}").matches(nonce)) {
            finish()
            return
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(TextView(this).apply { text = getString(org.toasteros.bench.R.string.waiting) })
        val server = LocalServerSocket("toasterbench")
        listener = server
        thread(name = "benchmark-controller") {
            try {
                server.accept().use { socket ->
                    client = socket
                    check(socket.peerCredentials.uid in setOf(0, 2000))
                    serve(socket, nonce)
                }
            } catch (_: java.io.IOException) {
                // A disconnected driver terminates this attempt.
            } finally {
                updates.shutdownNow()
                guest?.destroy()
                resident?.close()
                server.close()
                runOnUiThread { finish() }
            }
        }
    }

    override fun onDestroy() {
        runCatching { client?.close() }
        runCatching { listener?.close() }
        super.onDestroy()
    }

    private fun serve(socket: LocalSocket, nonce: String) {
        val reader = socket.inputStream.bufferedReader()
        val writer = socket.outputStream.bufferedWriter()
        val thermal = getSystemService(PowerManager::class.java)
        fun emit(reply: JSONObject) {
            writer.write(reply.toString())
            writer.newLine()
            writer.flush()
        }
        while (true) {
            val line = reader.readLine() ?: return
            if (line.length > 4096) return
            val request = JSONObject(line)
            if (request.getString("nonce") != nonce) return
            val op = request.getString("op")
            val result = try {
                execute(op, request) { event, ns ->
                    updates.execute {
                        emit(JSONObject().put("event", event)
                            .put("eventsNs", JSONObject().put(event, ns.toString())))
                    }
                }.put("ok", true)
            } catch (e: Throwable) {
                val reason = when {
                    e is TimeoutException -> "TIMEOUT"
                    op == "probe" -> "UNSUPPORTED"
                    op == "init" && request.has("modelSha256") -> "BAD_MODEL"
                    op == "resumeModel" -> "MODEL_LOST"
                    op == "lifecycle" -> "STALE_STATE"
                    else -> "INVALID"
                }
                JSONObject().put("ok", false).put("reasonCode", reason)
            }
            if (op == "run" || op == "steps") updates.submit {}.get(5, TimeUnit.SECONDS)
            if (trial.times.isNotEmpty() && op != "resumeModel") result.put("eventsNs", timestamps())
            emit(result.put("thermalStatus", thermal.currentThermalStatus.toString()))
            if (!result.getBoolean("ok")) return
        }
    }

    private fun timestamps() = JSONObject(trial.times.mapValues { it.value.toString() })

    private fun initialize(request: JSONObject): JSONObject {
        check(!initialized)
        val runtime = request.getString("runtimeId")
        require(runtime in setOf("javascript", "python", "linux", "shell", "native"))
        val result = JSONObject().put("pid", Process.myPid())
        if (request.has("modelSha256")) {
            val loaded = loadModel(this, request.getString("modelSha256"),
                request.getString("delegate"), request.getInt("contextWindowRequested"))
            resident = loaded.model
            result.put("prefillTokens", loaded.prefill).put("decodeTokens", loaded.decode)
                .put("prefillProvenance", "measured").put("decodeProvenance", "measured")
                .put("contextWindowVerified", loaded.window)
        }
        if (runtime == "native") {
            check(resident != null)
        } else {
            val web = OfflineGuest(this, runtime)
            guest = web
            web.connect()
            result.put("webViewVersion", web.version)
        }
        initialized = true
        return result
    }

    private fun execute(op: String, request: JSONObject, emit: (String, Long) -> Unit): JSONObject {
        if (op == "init") return initialize(request)
        check(initialized)
        if (op == "resumeModel") {
            verifyResident(resident)
            return JSONObject().put("modelResumed", true)
        }
        val web = requireNotNull(guest)
        fun mark(event: String) {
            val stamp = elapsedRealtimeNanos()
            trial.record(event, stamp)
            if (op == "run" || op == "steps") {
                emit(event, stamp)
            }
        }
        when (op) {
            "probe" -> web.send("probe")
            "start", "run", "steps" -> {
                if (op != "steps") {
                    mark("t0")
                    web.send("start")
                    mark("ready")
                }
                if (op != "start") {
                    check(trial.times.keys.last() == "ready")
                    for (i in 1..6) {
                        web.send("step", i)
                        mark("t$i")
                    }
                }
            }
            "readback" -> {
                check(!checked && trial.times.keys.last() == "t6")
                web.send("readback")
                checked = true
            }
            "close" -> {
                check(checked)
                web.send("close")
                mark("closed")
            }
            "lifecycle" -> return lifecycle(web, request)
            else -> error("Unsupported operation")
        }
        return JSONObject()
    }

    private var lastTurn = 0
    private var workspace = 0
    @Suppress("DEPRECATION")
    override fun onTrimMemory(level: Int) {
        super.onTrimMemory(level)
        if (level >= TRIM_MEMORY_RUNNING_LOW) pressure = true
    }

    @Suppress("DEPRECATION")
    private fun lifecycle(web: OfflineGuest, request: JSONObject): JSONObject {
        val strategy = request.getString("strategy")
        val scenario = request.getString("scenario")
        val turn = request.getInt("turn")
        check(turn == lastTurn + 1 && turn in 1..20)
        lastTurn = turn
        val result = JSONObject()
        val issued = mutableSetOf<Pair<Int, Int>>()
        var emptyChecks = 0
        var observed = 0
        var cancelled = false
        var lease = workspace
        fun step(job: Int, step: Int) {
            check(!cancelled && lease == workspace && !pressure)
            check(issued.add(job to step))
            web.send("step", step)
        }
        require(strategy in setOf("one_shot", "turn", "idle"))
        require(scenario in setOf("repeat", "cancel", "switch", "pressure"))
        if (strategy != "idle") {
            var live = false
            try {
                for (job in 1..2) {
                    val start = elapsedRealtimeNanos()
                    if (!live) {
                        lease = workspace
                        cancelled = false
                        web.send("start")
                        live = true
                    } else web.send("reset")
                    web.send("checkEmpty")
                    emptyChecks++
                    if (job == 1 && scenario != "repeat") {
                        step(job, 1)
                        when (scenario) {
                            "cancel" -> cancelled = true
                            "pressure" -> {
                                val trimmed = CountDownLatch(1)
                                runOnUiThread {
                                    onTrimMemory(TRIM_MEMORY_RUNNING_LOW)
                                    trimmed.countDown()
                                }
                                check(trimmed.await(5, TimeUnit.SECONDS))
                            }
                            "switch" -> workspace++
                        }
                        check(cancelled || lease != workspace || pressure)
                        // Abort after staging, then require a clean workspace on next startup.
                        web.send("close")
                        observed += web.stepCalls
                        live = false
                        pressure = false
                        continue
                    }
                    for (i in 1..6) {
                        check(!pressure)
                        step(job, i)
                    }
                    web.send("readback")
                    if (strategy == "one_shot" || job == 2) {
                        web.send("close")
                        observed += web.stepCalls
                        live = false
                    }
                    result.put("job${job}Ms", (elapsedRealtimeNanos() - start) / 1e6)
                }
            } finally {
                if (live) runCatching { web.send("close") }
            }
        }
        val idle = strategy == "idle"
        val expected = if (idle) 0 else if (scenario == "repeat") 12 else 7
        return result.put("staleAccess", emptyChecks != if (idle) 0 else 2)
            .put("replayed", issued.size != expected || observed != issued.size)
    }
}
