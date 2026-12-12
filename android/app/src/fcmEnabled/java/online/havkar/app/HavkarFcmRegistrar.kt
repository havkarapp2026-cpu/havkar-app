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

    fun registerIfEnabled(context: Context) {
        if (!isClientEnabled) return
        FirebaseMessaging.getInstance().token
            .addOnCompleteListener { task ->
                if (!task.isSuccessful) {
                    Log.w(TAG, "FCM token fetch failed", task.exception)
                    return@addOnCompleteListener
                }
                cachedToken = task.result
                Log.i(TAG, "FCM token ready (length=${cachedToken?.length ?: 0})")
            }
    }

    fun currentTokenOrNull(): String? = cachedToken
}
