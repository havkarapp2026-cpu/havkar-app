package online.havkar.app

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat

/**
 * Foreground service while a Messenger call is live (microphone / phoneCall type).
 * Pattern mirrors TravelLocationService — only starts from explicit bridge/intent.
 */
class CallForegroundService : Service() {
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                CallNotificationHelper.clearOngoing(this)
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
            else -> {
                val callId = intent?.getStringExtra(CallIntents.EXTRA_CALL_ID)?.trim().orEmpty()
                val modality =
                    intent?.getStringExtra(CallIntents.EXTRA_MODALITY)?.trim().orEmpty()
                        .ifBlank { "voice" }
                val peer =
                    intent?.getStringExtra(CallIntents.EXTRA_CALLER_NAME)?.trim().orEmpty()
                        .ifBlank { "HAVKAR" }
                if (callId.isEmpty()) {
                    stopSelf()
                    return START_NOT_STICKY
                }
                CallNotificationHelper.ensureChannels(this)
                val notif = buildOngoingNotification(callId, modality, peer)
                val type = foregroundTypes()
                if (Build.VERSION.SDK_INT >= 29 && type != 0) {
                    startForeground(CallNotificationHelper.NOTIF_ONGOING, notif, type)
                } else {
                    startForeground(CallNotificationHelper.NOTIF_ONGOING, notif)
                }
            }
        }
        return START_STICKY
    }

    private fun foregroundTypes(): Int {
        if (Build.VERSION.SDK_INT >= 34) {
            return ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or
                ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL
        }
        if (Build.VERSION.SDK_INT >= 29) {
            return ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        return 0
    }

    private fun buildOngoingNotification(
        callId: String,
        modality: String,
        peerName: String
    ): Notification {
        val hangup = PendingIntent.getBroadcast(
            this,
            callId.hashCode() + 3,
            Intent(this, CallActionReceiver::class.java).apply {
                action = CallIntents.ACTION_HANGUP
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val open = PendingIntent.getActivity(
            this,
            callId.hashCode() + 4,
            Intent(this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
                putExtra(CallIntents.EXTRA_CALL_ACTION, "focus")
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val self = Person.Builder().setName("You").setImportant(true).build()
        val peer = Person.Builder().setName(peerName).setImportant(true).build()
        val style = NotificationCompat.CallStyle.forOngoingCall(self, hangup)
            .setIsVideo(modality.equals("video", ignoreCase = true))
        return NotificationCompat.Builder(this, CallNotificationHelper.CHANNEL_ONGOING)
            .setSmallIcon(android.R.drawable.ic_menu_call)
            .setContentTitle(if (modality.equals("video", true)) "تماس تصویری" else "تماس صوتی")
            .setContentText(peerName)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(open)
            .setStyle(style)
            .addPerson(peer)
            .build()
    }

    companion object {
        const val ACTION_START = "online.havkar.app.action.START_CALL_FGS"
        const val ACTION_STOP = "online.havkar.app.action.STOP_CALL_FGS"

        fun start(context: Context, callId: String, modality: String, peerName: String) {
            val intent = Intent(context, CallForegroundService::class.java).apply {
                action = ACTION_START
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
                putExtra(CallIntents.EXTRA_MODALITY, modality)
                putExtra(CallIntents.EXTRA_CALLER_NAME, peerName)
            }
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (_: Exception) {
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, CallForegroundService::class.java).apply {
                action = ACTION_STOP
            }
            try {
                context.startService(intent)
            } catch (_: Exception) {
            }
        }
    }
}
