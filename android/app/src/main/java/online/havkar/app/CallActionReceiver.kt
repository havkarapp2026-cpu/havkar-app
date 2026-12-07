package online.havkar.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Handles Answer / Decline / Hangup from CallStyle notification actions.
 * Brings MainActivity up with a deep link; does not invent call state itself.
 */
class CallActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        if (intent == null) return
        val callId = intent.getStringExtra(CallIntents.EXTRA_CALL_ID)?.trim().orEmpty()
        val conversationId =
            intent.getStringExtra(CallIntents.EXTRA_CONVERSATION_ID)?.trim().orEmpty()
        val modality = intent.getStringExtra(CallIntents.EXTRA_MODALITY)?.trim().orEmpty()
            .ifBlank { "voice" }
        val callerName = intent.getStringExtra(CallIntents.EXTRA_CALLER_NAME)?.trim().orEmpty()
        val deepLink = intent.getStringExtra(CallIntents.EXTRA_DEEP_LINK)?.trim().orEmpty()

        when (intent.action) {
            CallIntents.ACTION_ANSWER -> {
                CallNotificationHelper.clearIncoming(context, callId)
                val open = MainActivity.callActionIntent(
                    context,
                    action = "answer",
                    callId = callId,
                    conversationId = conversationId,
                    modality = modality,
                    callerName = callerName,
                    deepLink = deepLink
                )
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                context.startActivity(open)
                CallForegroundService.start(context, callId, modality, callerName)
            }
            CallIntents.ACTION_DECLINE -> {
                CallNotificationHelper.clearAllForCall(context, callId)
                CallForegroundService.stop(context)
                val open = MainActivity.callActionIntent(
                    context,
                    action = "decline",
                    callId = callId,
                    conversationId = conversationId,
                    modality = modality,
                    callerName = callerName,
                    deepLink = deepLink
                )
                open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                context.startActivity(open)
            }
            CallIntents.ACTION_HANGUP, CallIntents.ACTION_CLEAR -> {
                CallNotificationHelper.clearAllForCall(context, callId)
                CallForegroundService.stop(context)
                if (intent.action == CallIntents.ACTION_HANGUP) {
                    val open = MainActivity.callActionIntent(
                        context,
                        action = "hangup",
                        callId = callId,
                        conversationId = conversationId,
                        modality = modality,
                        callerName = callerName,
                        deepLink = deepLink
                    )
                    open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    context.startActivity(open)
                }
            }
        }
    }
}
