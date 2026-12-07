package online.havkar.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person

/**
 * CallStyle tray for experimental Phase-2 shell.
 * Titles stay generic — never embeds private chat message bodies.
 */
object CallNotificationHelper {
    const val CHANNEL_INCOMING = "havkar_calls_incoming"
    const val CHANNEL_ONGOING = "havkar_calls_ongoing"
    const val NOTIF_INCOMING_BASE = 71001
    const val NOTIF_ONGOING = 71002

    fun ensureChannels(context: Context) {
        if (Build.VERSION.SDK_INT < 26) return
        val mgr = context.getSystemService(NotificationManager::class.java) ?: return
        val incoming = NotificationChannel(
            CHANNEL_INCOMING,
            "HAVKAR incoming calls",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Incoming Messenger calls (experimental)"
            setSound(null, null)
            enableVibration(true)
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        }
        val ongoing = NotificationChannel(
            CHANNEL_ONGOING,
            "HAVKAR ongoing calls",
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = "Active Messenger call"
            setSound(null, null)
            enableVibration(false)
        }
        mgr.createNotificationChannel(incoming)
        mgr.createNotificationChannel(ongoing)
    }

    fun incomingNotificationId(callId: String): Int {
        val h = callId.hashCode()
        return NOTIF_INCOMING_BASE + (h and 0x0fff)
    }

    fun showIncoming(
        context: Context,
        callId: String,
        conversationId: String,
        modality: String,
        callerName: String,
        deepLink: String
    ) {
        if (callId.isBlank()) return
        ensureChannels(context)
        val safeName = callerName.trim().ifBlank { "HAVKAR" }.take(80)
        val isVideo = modality.equals("video", ignoreCase = true)
        val title = if (isVideo) "تماس تصویری ورودی" else "تماس صوتی ورودی"
        // Public lock-screen text: no private chat body.
        val body = safeName

        val fullScreen = PendingIntent.getActivity(
            context,
            callId.hashCode(),
            IncomingCallActivity.intent(
                context,
                callId,
                conversationId,
                modality,
                safeName,
                deepLink
            ),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val answerPi = PendingIntent.getBroadcast(
            context,
            callId.hashCode() + 1,
            Intent(context, CallActionReceiver::class.java).apply {
                action = CallIntents.ACTION_ANSWER
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
                putExtra(CallIntents.EXTRA_CONVERSATION_ID, conversationId)
                putExtra(CallIntents.EXTRA_MODALITY, modality)
                putExtra(CallIntents.EXTRA_CALLER_NAME, safeName)
                putExtra(CallIntents.EXTRA_DEEP_LINK, deepLink)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val declinePi = PendingIntent.getBroadcast(
            context,
            callId.hashCode() + 2,
            Intent(context, CallActionReceiver::class.java).apply {
                action = CallIntents.ACTION_DECLINE
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
                putExtra(CallIntents.EXTRA_CONVERSATION_ID, conversationId)
                putExtra(CallIntents.EXTRA_MODALITY, modality)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val caller = Person.Builder().setName(safeName).setImportant(true).build()
        val style = NotificationCompat.CallStyle.forIncomingCall(caller, declinePi, answerPi)

        val notification = NotificationCompat.Builder(context, CHANNEL_INCOMING)
            .setSmallIcon(android.R.drawable.ic_menu_call)
            .setContentTitle(title)
            .setContentText(body)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setOngoing(true)
            .setAutoCancel(false)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setFullScreenIntent(fullScreen, true)
            .setContentIntent(fullScreen)
            .setStyle(style)
            .setTimeoutAfter(55_000L)
            .build()

        try {
            NotificationManagerCompat.from(context)
                .notify(incomingNotificationId(callId), notification)
        } catch (_: SecurityException) {
            // POST_NOTIFICATIONS may be denied — bridge still wakes MainActivity via deep link.
        }
    }

    fun showOngoing(context: Context, callId: String, modality: String, peerName: String) {
        ensureChannels(context)
        val safeName = peerName.trim().ifBlank { "HAVKAR" }.take(80)
        val hangup = PendingIntent.getBroadcast(
            context,
            callId.hashCode() + 3,
            Intent(context, CallActionReceiver::class.java).apply {
                action = CallIntents.ACTION_HANGUP
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val open = PendingIntent.getActivity(
            context,
            callId.hashCode() + 4,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
                putExtra(CallIntents.EXTRA_CALL_ACTION, "focus")
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val self = Person.Builder().setName("You").setImportant(true).build()
        val peer = Person.Builder().setName(safeName).setImportant(true).build()
        val style = NotificationCompat.CallStyle.forOngoingCall(self, hangup)
            .setIsVideo(modality.equals("video", ignoreCase = true))
        // forOngoingCall needs the peer via Person in style on API 31+; keep title generic.
        val notification = NotificationCompat.Builder(context, CHANNEL_ONGOING)
            .setSmallIcon(android.R.drawable.ic_menu_call)
            .setContentTitle(if (modality.equals("video", true)) "تماس تصویری" else "تماس صوتی")
            .setContentText(safeName)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .setStyle(style)
            .addPerson(peer)
            .build()
        try {
            NotificationManagerCompat.from(context).notify(NOTIF_ONGOING, notification)
        } catch (_: SecurityException) {
        }
    }

    fun clearIncoming(context: Context, callId: String?) {
        val mgr = NotificationManagerCompat.from(context)
        if (!callId.isNullOrBlank()) {
            mgr.cancel(incomingNotificationId(callId))
        }
    }

    fun clearOngoing(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIF_ONGOING)
    }

    fun clearAllForCall(context: Context, callId: String?) {
        clearIncoming(context, callId)
        clearOngoing(context)
    }
}
