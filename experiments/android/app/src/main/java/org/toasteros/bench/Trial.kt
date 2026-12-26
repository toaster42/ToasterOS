package org.toasteros.bench

data class LoadedModel(val model: Resident, val prefill: Int, val decode: Int, val window: Int?)

interface Resident : AutoCloseable {
    fun resume(): Boolean
}

fun verifyResident(model: Resident?) {
    check(model?.resume() == true)
}

class Trial {
    private val order = listOf("t0", "ready", "t1", "t2", "t3", "t4", "t5", "t6", "closed")
    val times = linkedMapOf<String, Long>()
    fun record(event: String, ns: Long) {
        check(order.getOrNull(times.size) == event)
        check(ns >= (times.values.lastOrNull() ?: 0L))
        times[event] = ns
    }
}

fun timeout(op: String) = if (op == "step") 15 else 30

class Expected(private val id: String) {
    private var finished = false
    fun accept(reply: String, ok: Boolean): Boolean {
        if (reply != id) return false
        check(!finished && ok)
        finished = true
        return true
    }
}
