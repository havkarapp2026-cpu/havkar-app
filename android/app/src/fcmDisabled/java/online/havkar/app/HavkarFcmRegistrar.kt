package online.havkar.app

import android.content.Context
import android.util.Log

/**
 * FCM client stub — active while android/app/google-services.json is absent.
 * BuildConfig.HAVKAR_FCM_CLIENT_ENABLED is false; no Firebase dependency is linked.
 * When Owner adds google-services.json, Gradle switches to src/fcmEnabled.
 */
object HavkarFcmRegistrar {
    private const val TAG = "HavkarFcm"

    val isClientEnabled: Boolean
        get() = BuildConfig.HAVKAR_FCM_CLIENT_ENABLED

    /** Never called while the FCM client is flagged OFF. */
    var onTokenReady: (() -> Unit)? = null

    fun registerIfEnabled(context: Context) {
        if (!isClientEnabled) {
            Log.i(
                TAG,
                "FCM client flagged OFF (no google-services.json). Web Push/VAPID may still work in WebView."
            )
            return
        }
        // Enabled path lives in src/fcmEnabled — this stub never runs when enabled.
        Log.w(TAG, "Unexpected: enabled flag true in fcmDisabled source set")
    }

    fun currentTokenOrNull(): String? = null

    fun cacheToken(token: String?) {
        // no-op while FCM client flagged OFF
    }

    fun tokenJsLiteralOrNull(): String? = null
}
