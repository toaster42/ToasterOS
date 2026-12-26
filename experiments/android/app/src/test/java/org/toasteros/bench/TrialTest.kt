package org.toasteros.bench

import org.junit.Assert.*
import org.junit.Test

class TrialTest {
    @Test fun validatesOrderAndWatchdogs() {
        val trial = Trial()
        trial.record("t0", 5)
        assertThrows(IllegalStateException::class.java) { trial.record("t1", 6) }
        assertThrows(IllegalStateException::class.java) { trial.record("ready", 4) }
        trial.record("ready", 10)
        assertThrows(IllegalStateException::class.java) { trial.record("ready", 11) }
        for (step in 1..6) trial.record("t$step", 10L + step)
        trial.record("closed", 20)
        assertEquals(9, trial.times.size)
        assertEquals(15, timeout("step"))
        assertEquals(30, timeout("start"))
    }

    @Test fun rejectsStaleDuplicateAndInvalidReplies() {
        val reply = Expected("3")
        assertFalse(reply.accept("2", true))
        assertThrows(IllegalStateException::class.java) { reply.accept("3", false) }
        val valid = Expected("4")
        assertTrue(valid.accept("4", true))
        assertThrows(IllegalStateException::class.java) { valid.accept("4", true) }
    }

    @Test fun detectsLostResidentSession() {
        val fake = object : Resident {
            override fun resume() = false
            override fun close() {}
        }
        assertThrows(IllegalStateException::class.java) { verifyResident(fake) }
        assertThrows(IllegalStateException::class.java) { verifyResident(null) }
    }
}
