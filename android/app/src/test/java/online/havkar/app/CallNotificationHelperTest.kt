package online.havkar.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class CallNotificationHelperTest {
    @Test
    fun incomingNotificationIdsAreStablePerCall() {
        val a = CallNotificationHelper.incomingNotificationId("call-aaa")
        val b = CallNotificationHelper.incomingNotificationId("call-aaa")
        val c = CallNotificationHelper.incomingNotificationId("call-bbb")
        assertEquals(a, b)
        assertNotEquals(a, c)
        assertTrue(a >= CallNotificationHelper.NOTIF_INCOMING_BASE)
    }

    @Test
    fun channelIdsAreStable() {
        assertEquals("havkar_calls_incoming", CallNotificationHelper.CHANNEL_INCOMING)
        assertEquals("havkar_calls_ongoing", CallNotificationHelper.CHANNEL_ONGOING)
    }
}
