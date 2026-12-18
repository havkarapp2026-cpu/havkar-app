package online.havkar.app

import android.content.Intent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class HavkarPushExtrasTest {
    @Test
    fun appendCallAction_adds_query_param() {
        val out =
            HavkarPushExtras.appendCallAction(
                "/chat.html?havkar_db=staging&call_id=abc",
                HavkarPushExtras.ACTION_ANSWER
            )
        assertTrue(out!!.contains("hm_call_action=answer"))
    }

    @Test
    fun absolutizePushUrl_prepends_production_host() {
        val out = HavkarPushExtras.absolutizePushUrl("/chat.html?x=1")
        assertEquals("https://havkar.online/chat.html?x=1", out)
    }

    @Test
    fun launchUrlFromIntent_reads_extras() {
        val intent =
            Intent().apply {
                putExtra(HavkarPushExtras.EXTRA_PUSH_URL, "/chat.html?call_id=z")
                putExtra(HavkarPushExtras.EXTRA_CALL_ACTION, HavkarPushExtras.ACTION_DECLINE)
            }
        val url = HavkarPushExtras.launchUrlFromIntent(intent)
        assertTrue(url!!.startsWith("https://havkar.online/chat.html"))
        assertTrue(url.contains("hm_call_action=decline"))
    }
}