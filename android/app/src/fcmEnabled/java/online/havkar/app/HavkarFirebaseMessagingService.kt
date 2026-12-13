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
 * Shows system notifications for message / call / missed_call data payloads.
 * Full CallStyle / FGS / full-screen intent remains Phase2 — not native lock-screen Telecom.
 */
class HavkarFirebaseMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        Log.i(TAG, "onNewToken length=${token.length}")
        HavkarFcmRegistrar.cacheToken(token)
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
        val baseUrl = data["url"]

        if (kind == "missed_call") {
            val callId = data["call_id"] ?: ""
            val ringTag = if (callId.isNotEmpty()) "havkar-call-$callId" else tag
            val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(ringTag, NOTIFY_ID_CALL)
        }

        val contentIntent = pendingLaunch(data, baseUrl, null, tag.hashCode() + 1)
        val builder =
            NotificationCompat.Builder(this, channel)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(contentIntent)
                .setPriority(
                    if (kind == "call") NotificationCompat.PRIORITY_MAX
                    else NotificationCompat.PRIORITY_DEFAULT
                )
        if (kind == "call") {
            builder.setCategory(NotificationCompat.CATEGORY_CALL)
            builder.setOngoing(true)
            builder.setVibrate(longArrayOf(0, 180, 80, 180, 80, 180))
            builder.addAction(
                0,
                "قبول",
                pendingLaunch(data, baseUrl, HavkarPushExtras.ACTION_ANSWER, tag.hashCode() + 2)
            )
            builder.addAction(
                0,
                "رد",
                pendingLaunch(data, baseUrl, HavkarPushExtras.ACTION_DECLINE, tag.hashCode() + 3)
            )
        }
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        val id = if (kind == "call" || kind == "missed_call") NOTIFY_ID_CALL else NOTIFY_ID_MSG
        nm.notify(tag, id, builder.build())
    }

    private fun pendingLaunch(
        data: Map<String, String>,
        relativeOrAbsoluteUrl: String?,
        callAction: String?,
        requestCode: Int
    ): PendingIntent {
        val kind = data["kind"] ?: "message"
        val launch =
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(HavkarPushExtras.EXTRA_PUSH_KIND, kind)
                data["call_id"]?.let { putExtra(HavkarPushExtras.EXTRA_CALL_ID, it) }
                relativeOrAbsoluteUrl?.let { putExtra(HavkarPushExtras.EXTRA_PUSH_URL, it) }
                if (!callAction.isNullOrBlank()) {
                    putExtra(HavkarPushExtras.EXTRA_CALL_ACTION, callAction)
                }
            }
        return PendingIntent.getActivity(
            this,
            requestCode,
            launch,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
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
    }
}