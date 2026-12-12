package online.havkar.app

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Compiled only when android/app/google-services.json is present.
 * Shows a basic system notification for message / call / missed_call data payloads.
 * Full CallStyle / FGS UI remains experimental Phase2 (#379) — not auto-merged.
 */
class HavkarFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Log.i(TAG, "onNewToken length=${token.length}")
        HavkarFcmRegistrar.cacheToken(token)
        // Upload still goes through WebView /api/chat-notify?action=register once session exists.
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val data = message.data
        val kind = data["kind"] ?: "message"
        Log.i(TAG, "onMessageReceived kind=$kind dataKeys=${data.keys}")

        if (kind == "call_clear") {
            val tag = data["tag"] ?: ("havkar-call-" + (data["call_id"] ?: ""))
            val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(tag, NOTIFY_ID_CALL)
            return
        }

        ensureChannels()
        val title =
            message.notification?.title
                ?: data["title"]
                ?: "HAVKAR"
        val body =
            message.notification?.body
                ?: data["body"]
                ?: if (kind == "missed_call") "Missed call" else "New message"
        val tag = data["tag"] ?: ("havkar-" + kind)
        val channel =
            if (kind == "call" || kind == "missed_call") CHANNEL_CALLS else CHANNEL_MESSAGES
        val launch = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            data["url"]?.let { putExtra(EXTRA_PUSH_URL, it) }
            data["call_id"]?.let { putExtra(EXTRA_CALL_ID, it) }
            putExtra(EXTRA_PUSH_KIND, kind)
        }
        val pi = PendingIntent.getActivity(
            this,
            tag.hashCode(),
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = NotificationCompat.Builder(this, channel)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(title)
            .setContentText(body)
            .setAutoCancel(true)
            .setContentIntent(pi)
            .setPriority(
                if (kind == "call") NotificationCompat.PRIORITY_MAX
                else NotificationCompat.PRIORITY_DEFAULT
            )
        if (kind == "call") {
            builder.setCategory(NotificationCompat.CATEGORY_CALL)
            builder.setOngoing(true)
        }
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val id = if (kind == "call" || kind == "missed_call") NOTIFY_ID_CALL else NOTIFY_ID_MSG
        nm.notify(tag, id, builder.build())
    }

    private fun ensureChannels() {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        nm.createNotificationChannel(
            NotificationChannel(
                CHANNEL_MESSAGES,
                "HAVKAR Messages",
                NotificationManager.IMPORTANCE_DEFAULT
            )
        )
        nm.createNotificationChannel(
            NotificationChannel(
                CHANNEL_CALLS,
                "HAVKAR Calls",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                setBypassDnd(false)
                enableVibration(true)
            }
        )
    }

    companion object {
        private const val TAG = "HavkarFcm"
        const val CHANNEL_MESSAGES = "havkar_messages"
        const val CHANNEL_CALLS = "havkar_calls"
        const val NOTIFY_ID_MSG = 41001
        const val NOTIFY_ID_CALL = 41002
        const val EXTRA_PUSH_URL = "havkar_push_url"
        const val EXTRA_PUSH_KIND = "havkar_push_kind"
        const val EXTRA_CALL_ID = "havkar_call_id"
    }
}
