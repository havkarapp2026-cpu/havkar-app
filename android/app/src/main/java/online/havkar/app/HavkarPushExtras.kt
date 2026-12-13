package online.havkar.app

import android.content.Intent
import java.net.URLEncoder

/** Shared push notification extras for FCM → MainActivity deep links. */
object HavkarPushExtras {
    const val EXTRA_PUSH_URL = "havkar_push_url"
    const val EXTRA_PUSH_KIND = "havkar_push_kind"
    const val EXTRA_CALL_ID = "havkar_call_id"
    const val EXTRA_CALL_ACTION = "havkar_call_action"

    const val ACTION_ANSWER = "answer"
    const val ACTION_DECLINE = "decline"

    fun appendCallAction(url: String?, callAction: String?): String? {
        val base = String(url ?: "").trim()
        if (base.isEmpty()) return null
        val action = String(callAction ?: "").trim()
        if (action != ACTION_ANSWER && action != ACTION_DECLINE) return base
        val sep = if (base.contains("?")) "&" else "?"
        return base + sep + "hm_call_action=" + URLEncoder.encode(action, Charsets.UTF_8.name())
    }

    /**
     * Turn FCM data url (often relative /chat.html?...) into an allowed https launch URL.
     */
    fun absolutizePushUrl(url: String?): String? {
        val raw = String(url ?: "").trim()
        if (raw.isEmpty()) return null
        if (raw.startsWith("https://", ignoreCase = true)) return raw
        if (raw.startsWith("http://", ignoreCase = true)) return null
        val path = if (raw.startsWith("/")) raw else "/$raw"
        return HavkarLinks.START_URL.trimEnd('/') + path
    }

    fun launchUrlFromIntent(intent: Intent?): String? {
        if (intent == null) return null
        val fromExtra = intent.getStringExtra(EXTRA_PUSH_URL)?.trim().orEmpty()
        val fromData = intent.dataString?.trim().orEmpty()
        val callAction = intent.getStringExtra(EXTRA_CALL_ACTION)?.trim().orEmpty()
        val merged =
            when {
                fromExtra.isNotEmpty() -> appendCallAction(fromExtra, callAction)
                fromData.isNotEmpty() -> appendCallAction(fromData, callAction)
                else -> null
            }
        return absolutizePushUrl(merged)
    }
}