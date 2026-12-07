package online.havkar.app

/**
 * Shared intent extras / actions for native incoming-call UI.
 * No secrets. Call ids are opaque UUIDs from Messenger signaling.
 */
object CallIntents {
    const val ACTION_INCOMING = "online.havkar.app.action.INCOMING_CALL"
    const val ACTION_ANSWER = "online.havkar.app.action.ANSWER_CALL"
    const val ACTION_DECLINE = "online.havkar.app.action.DECLINE_CALL"
    const val ACTION_HANGUP = "online.havkar.app.action.HANGUP_CALL"
    const val ACTION_CLEAR = "online.havkar.app.action.CLEAR_CALL"

    const val EXTRA_CALL_ID = "call_id"
    const val EXTRA_CONVERSATION_ID = "conversation_id"
    const val EXTRA_MODALITY = "modality"
    const val EXTRA_CALLER_NAME = "caller_name"
    const val EXTRA_DEEP_LINK = "deep_link"
    const val EXTRA_CALL_ACTION = "havkar_call_action"
}
