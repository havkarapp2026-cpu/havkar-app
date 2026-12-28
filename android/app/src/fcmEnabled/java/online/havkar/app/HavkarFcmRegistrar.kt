package online.havkar.app

import android.content.Context
import android.util.Log
import com.google.firebase.messaging.FirebaseMessaging

/**
 * Active only when android/app/google-services.json exists (BuildConfig.HAVKAR_FCM_CLIENT_ENABLED).
 * Uploads FCM token to /api/chat-notify?action=register via WebView/JS bridge separately.
 */
object HavkarFcmRegistrar {
    private const val TAG = "HavkarFcm"

    val isClientEnabled: Boolean
        get() = BuildConfig.HAVKAR_FCM_CLIENT_ENABLED

    @Volatile
    private var cachedToken: String? = null

    /** Called on any thread as soon as a token is cached; the open page may already be loaded. */
    @Volatile
    var onTokenReady: (() -> Unit)? = null

    fun cacheToken(token: String?) {
        cachedToken = token?.takeIf { it.isNotBlank() }
        if (cachedToken != null) onTokenReady?.invoke()
    }

    fun registerIfEnabled(context: Context) {
        if (!isClientEnabled) return
        FirebaseMessaging.getInstance().token
            .addOnCompleteListener { task ->
                if (!task.isSuccessful) {
                    Log.w(TAG, "FCM token fetch failed", task.exception)
                    return@addOnCompleteListener
                }
                cacheToken(task.result)
                Log.i(TAG, "FCM token ready (length=${cachedToken?.length ?: 0})")
            }
    }

    fun currentTokenOrNull(): String? = cachedToken

    /** Safe for WebView evaluateJavascript — escapes quotes/newlines. */
    fun tokenJsLiteralOrNull(): String? {
        val t = cachedToken ?: return null
        return t
            .replace("\\", "\\\\")
            .replace("'", "\\'")
            .replace("\n", "")
            .replace("\r", "")
    }
}
