package org.toasteros.bench

import android.content.Context
import com.google.ai.edge.litertlm.*
import java.io.File
import java.security.MessageDigest

// This file is the only reference to Java 21 SDK types. Controller tests use Resident.
@OptIn(ExperimentalApi::class)
private class LiteResident(private val engine: Engine, private val chat: Conversation) : Resident {
    override fun resume(): Boolean {
        val next = chat.sendMessage("Continue the sequence.")
        return next.contents.contents.isNotEmpty()
    }
    override fun close() {
        try { chat.close() } finally { engine.close() }
    }
}

@OptIn(ExperimentalApi::class)
fun loadModel(context: Context, hash: String, delegate: String, window: Int): LoadedModel {
    require(hash.matches(Regex("[0-9a-f]{64}")) && window in setOf(4096, 8192))
    val source = File(requireNotNull(context.getExternalFilesDir(null)), "model.litertlm")
    val target = File(context.filesDir, "active.litertlm")
    if (!target.isFile || checksum(target) != hash) {
        val pending = File(context.filesDir, "incoming.tmp")
        try {
            source.copyTo(pending, overwrite = true)
            require(checksum(pending) == hash)
            check(pending.renameTo(target))
        } finally {
            pending.delete()
        }
    }
    val backend = when (delegate.uppercase()) {
        "CPU" -> Backend.CPU(threadCount = 4)
        "GPU" -> Backend.GPU()
        else -> error("Unsupported delegate")
    }
    val engine = Engine(EngineConfig(modelPath = target.absolutePath, backend = backend,
        maxNumTokens = window, cacheDir = context.cacheDir.absolutePath))
    try {
        engine.initialize()
        val chat = engine.createConversation(ConversationConfig(
            samplerConfig = SamplerConfig(topK = 1, topP = 1.0, temperature = 0.0),
            automaticToolCalling = false, maxOutputToken = 16))
        try {
            check(chat.sendMessage("Count upwards from 1 to 100, separated by spaces.").contents.contents.isNotEmpty())
            val info = chat.getBenchmarkInfo()
            check(info.lastDecodeTokenCount == 16 && info.lastPrefillTokenCount > 0)
            return LoadedModel(LiteResident(engine, chat), info.lastPrefillTokenCount,
                info.lastDecodeTokenCount, info.maxNumTokens.takeIf { it > 0 })
        } catch (error: Throwable) {
            chat.close()
            throw error
        }
    } catch (error: Throwable) {
        engine.close()
        throw error
    }
}

private fun checksum(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().buffered().use { input ->
        val buffer = ByteArray(65536)
        while (true) {
            val length = input.read(buffer)
            if (length < 0) break
            digest.update(buffer, 0, length)
        }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
}
