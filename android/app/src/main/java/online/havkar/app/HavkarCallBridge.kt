package online.havkar.app

import android.os.Build
import android.webkit.JavascriptInterface

/**
 * WebView bridge: window.HAVKAR_ANDROID_CALL
 * Thin native tray / FGS control over existing WebRTC Messenger stack.
 * FCM token APIs return not_configured until google-services + server key exist.
 */
class HavkarCallBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun platform(): String = "android"

    @JavascriptInterface
    fun sdkInt(): Int = Build.VERSION.SDK_INT

    @JavascriptInterface
    fun capabilities(): String {
        return """{"ok":true,"call_style":true,"full_screen_intent":true,"fgs_phone_call":true,"fcm":${BuildConfig.FCM_CLIENT_ENABLED},"webview_only_is_not_complete":true}"""
    }

    @JavascriptInterface
    fun showIncoming(
        callId: String,
        conversationId: String,
        modality: String,
        callerName: String,
        deepLink: String
    ): String {
        val id = callId.trim()
        if (id.isEmpty()) return """{"ok":false,"error":"call_id_required"}"""
        val mod = if (modality.equals("video", true)) "video" else "voice"
        val name = callerName.trim().ifBlank { "HAVKAR" }.take(80)
        val link = deepLink.trim().ifBlank {
            HavkarLinks.buildIncomingDeepLink(conversationId.trim(), id)
        }
        activity.runOnUiThread {
            CallNotificationHelper.showIncoming(
                activity,
                id,
                conversationId.trim(),
                mod,
                name,
                link
            )
        }
        return """{"ok":true,"shown":true,"call_id":${jsonString(id)}}"""
    }

    @JavascriptInterface
    fun clearIncoming(callId: String): String {
        val id = callId.trim()
        activity.runOnUiThread {
            CallNotificationHelper.clearIncoming(activity, id)
        }
        return """{"ok":true,"cleared":true}"""
    }

    @JavascriptInterface
    fun startOngoing(callId: String, modality: String, peerName: String): String {
        val id = callId.trim()
        if (id.isEmpty()) return """{"ok":false,"error":"call_id_required"}"""
        CallForegroundService.start(
            activity,
            id,
            if (modality.equals("video", true)) "video" else "voice",
            peerName.trim().ifBlank { "HAVKAR" }
        )
        return """{"ok":true,"fgs":true}"""
    }

    @JavascriptInterface
    fun endCall(callId: String): String {
        CallNotificationHelper.clearAllForCall(activity, callId.trim())
        CallForegroundService.stop(activity)
        return """{"ok":true,"ended":true}"""
    }

    @JavascriptInterface
    fun fcmStatus(): String {
        return if (BuildConfig.FCM_CLIENT_ENABLED) {
            """{"ok":true,"configured":true,"note":"client_plugin_present"}"""
        } else {
            """{"ok":true,"configured":false,"reason":"fcm_client_not_configured","note":"Needs google-services.json + FCM_SERVER_KEY on Preview. WebView alone is not complete background calling."}"""
        }
    }

    @JavascriptInterface
    fun registerFcmToken(accessToken: String): String {
        // No Firebase dependency in this experimental APK until Owner supplies google-services.json.
        return """{"ok":false,"error":"fcm_client_not_configured"}"""
    }

    @JavascriptInterface
    fun revokeLocalTokens(): String {
        // Placeholder for future FCM token deleteInstanceId — safe no-op without Firebase.
        return """{"ok":true,"revoked_local":false,"reason":"fcm_client_not_configured"}"""
    }

    private fun jsonString(value: String): String {
        val escaped = value
            .replace("\\", "\\\\")
            .replace("\"", "\\\"")
            .replace("\n", "\\n")
        return "\"$escaped\""
    }
}
