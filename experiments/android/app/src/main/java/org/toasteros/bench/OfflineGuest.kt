package org.toasteros.bench

import android.annotation.SuppressLint
import android.app.Activity
import android.net.Uri
import android.webkit.*
import org.json.JSONObject
import java.io.ByteArrayInputStream
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.concurrent.atomic.AtomicLong

private const val ORIGIN = "https://appassets.androidplatform.net"

private val isolation = mapOf(
    "Cross-Origin-Opener-Policy" to "same-origin",
    "Cross-Origin-Embedder-Policy" to "require-corp",
    "Cross-Origin-Resource-Policy" to "same-origin",
    "Cache-Control" to "no-store"
)

class OfflineGuest(private val activity: Activity, private val runtime: String) {
    private val inbox = ArrayBlockingQueue<JSONObject>(8)
    private val sequence = AtomicLong()
    private var completedId: String? = null
    var stepCalls: Int = 0
        private set
    private var view: WebView? = null
    private var port: WebMessagePort? = null
    @Volatile private var failed = false
    @Volatile var version = ""
        private set

    @SuppressLint("SetJavaScriptEnabled")
    fun connect() {
        activity.runOnUiThread {
            version = WebView.getCurrentWebViewPackage()?.versionName.orEmpty()
            val web = WebView(activity)
            view = web
            web.settings.apply {
                javaScriptEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                blockNetworkLoads = true
            }
            web.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse {
                    val uri = request.url
                    val name = uri.path.orEmpty().removePrefix("/")
                    if (request.method == "GET" && uri.scheme == "https" && uri.authority == Uri.parse(ORIGIN).authority &&
                        name.isNotBlank() && name.split('/').none { it == ".." || it == "." || it.isEmpty() }) {
                        val mime = when (name.substringAfterLast('.')) {
                            "html" -> "text/html"
                            "js", "mjs" -> "application/javascript"
                            "wasm" -> "application/wasm"
                            "json" -> "application/json"
                            "css" -> "text/css"
                            else -> "application/octet-stream"
                        }
                        try {
                            return WebResourceResponse(mime, null, 200, "OK", isolation, activity.assets.open(name))
                        } catch (_: java.io.IOException) { /* deny below */ }
                    }
                    return WebResourceResponse("text/plain", null, 404, "Missing", isolation, ByteArrayInputStream(byteArrayOf()))
                }

                override fun onPageFinished(view: WebView, url: String) {
                    if (url != "$ORIGIN/index.html" || port != null) return
                    val pair = view.createWebMessageChannel()
                    port = pair[0]
                    pair[0].setWebMessageCallback(object : WebMessagePort.WebMessageCallback() {
                        override fun onMessage(port: WebMessagePort, message: WebMessage) {
                            val value = runCatching {
                                JSONObject(requireNotNull(message.data).also { require(it.length <= 1024) })
                            }.getOrNull()
                            if (value == null || !inbox.offer(value)) fail()
                        }
                    })
                    view.postWebMessage(WebMessage("connect", arrayOf(pair[1])), Uri.parse(ORIGIN))
                }

                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    fail()
                    destroy()
                    return true
                }
            }
            activity.setContentView(web)
            web.loadUrl("$ORIGIN/index.html")
        }
        await("connected", 30)
    }

    private fun fail() {
        failed = true
        inbox.offer(JSONObject())
    }

    private fun await(id: String, seconds: Int) {
        val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds.toLong())
        val expected = Expected(id)
        while (true) {
            val reply = inbox.poll(end - System.nanoTime(), TimeUnit.NANOSECONDS) ?: throw TimeoutException()
            check(!failed)
            val received = reply.getString("id")
            check(received != completedId)
            if (received != id) {
                check(received.toLong() < id.toLong())
                continue
            }
            check(expected.accept(received, reply.getBoolean("ok")))
            completedId = received
            stepCalls = reply.getInt("stepCalls")
            check(inbox.isEmpty())
            return
        }
    }

    fun send(op: String, step: Int = 0) {
        check(!failed)
        val id = sequence.incrementAndGet().toString()
        val payload = JSONObject().put("id", id).put("runtimeId", runtime)
            .put("op", op).put("step", step).toString()
        activity.runOnUiThread { port?.postMessage(WebMessage(payload)) }
        await(id, if (op == "probe") 150 else timeout(op))
    }

    fun destroy() {
        activity.runOnUiThread {
            port?.close()
            port = null
            view?.let {
                (it.parent as? android.view.ViewGroup)?.removeView(it)
                it.destroy()
            }
            view = null
        }
    }
}
