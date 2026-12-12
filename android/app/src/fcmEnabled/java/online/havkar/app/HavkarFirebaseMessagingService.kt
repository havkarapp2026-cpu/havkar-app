package online.havkar.app

import android.util.Log
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Compiled only when google-services.json is present. Manifest registration is
 * added dynamically by the google-services plugin / merge; keep service declared
 * in AndroidManifest only when FCM is armed (see Manifest comments).
 */
class HavkarFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Log.i("HavkarFcm", "onNewToken length=${token.length}")
        // Token upload goes through WebView register path once Owner arms secrets.
    }

    override fun onMessageReceived(message: RemoteMessage) {
        Log.i(
            "HavkarFcm",
            "onMessageReceived from=${message.from} dataKeys=${message.data.keys}"
        )
        // Full CallStyle UI remains Phase2 (#379) — not auto-enabled here.
    }
}