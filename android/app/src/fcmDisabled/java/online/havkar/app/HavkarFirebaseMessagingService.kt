package online.havkar.app

import android.app.Service
import android.content.Intent
import android.os.IBinder
import android.util.Log

/**
 * Stub compiled when google-services.json is absent.
 * Keeps AndroidManifest MESSAGING_EVENT registration safe (class resolves)
 * without linking Firebase. Real FCM handling lives in src/fcmEnabled.
 */
class HavkarFirebaseMessagingService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.i(TAG, "FCM stub service started — client flagged OFF (no google-services.json)")
        stopSelf(startId)
        return START_NOT_STICKY
    }

    companion object {
        private const val TAG = "HavkarFcm"
    }
}
