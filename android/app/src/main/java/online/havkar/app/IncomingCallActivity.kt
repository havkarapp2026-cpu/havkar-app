package online.havkar.app

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.setPadding

/**
 * Full-screen incoming call surface for lock-screen / FSI.
 * Delegates accept/decline to MainActivity + existing WebRTC stack.
 */
class IncomingCallActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
            val km = getSystemService(KeyguardManager::class.java)
            km?.requestDismissKeyguard(this, null)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON or
                    WindowManager.LayoutParams.FLAG_DISMISS_KEYGUARD
            )
        }

        val callId = intent.getStringExtra(CallIntents.EXTRA_CALL_ID).orEmpty()
        val conversationId = intent.getStringExtra(CallIntents.EXTRA_CONVERSATION_ID).orEmpty()
        val modality = intent.getStringExtra(CallIntents.EXTRA_MODALITY).orEmpty().ifBlank { "voice" }
        val callerName =
            intent.getStringExtra(CallIntents.EXTRA_CALLER_NAME).orEmpty().ifBlank { "HAVKAR" }
        val deepLink = intent.getStringExtra(CallIntents.EXTRA_DEEP_LINK).orEmpty()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48)
        }
        val title = TextView(this).apply {
            textSize = 22f
            text = if (modality.equals("video", true)) {
                "تماس تصویری از $callerName"
            } else {
                "تماس صوتی از $callerName"
            }
        }
        val hint = TextView(this).apply {
            textSize = 14f
            text = "Phase2 experimental · WebRTC داخل شل HAVKAR"
        }
        val answer = Button(this).apply {
            text = "قبول"
            setOnClickListener {
                CallNotificationHelper.clearIncoming(this@IncomingCallActivity, callId)
                startActivity(
                    MainActivity.callActionIntent(
                        this@IncomingCallActivity,
                        action = "answer",
                        callId = callId,
                        conversationId = conversationId,
                        modality = modality,
                        callerName = callerName,
                        deepLink = deepLink
                    )
                )
                CallForegroundService.start(this@IncomingCallActivity, callId, modality, callerName)
                finish()
            }
        }
        val decline = Button(this).apply {
            text = "رد"
            setOnClickListener {
                CallNotificationHelper.clearAllForCall(this@IncomingCallActivity, callId)
                startActivity(
                    MainActivity.callActionIntent(
                        this@IncomingCallActivity,
                        action = "decline",
                        callId = callId,
                        conversationId = conversationId,
                        modality = modality,
                        callerName = callerName,
                        deepLink = deepLink
                    )
                )
                CallForegroundService.stop(this@IncomingCallActivity)
                finish()
            }
        }
        root.addView(title)
        root.addView(hint)
        root.addView(answer)
        root.addView(decline)
        setContentView(root)
    }

    companion object {
        fun intent(
            context: Context,
            callId: String,
            conversationId: String,
            modality: String,
            callerName: String,
            deepLink: String
        ): Intent =
            Intent(context, IncomingCallActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
                putExtra(CallIntents.EXTRA_CONVERSATION_ID, conversationId)
                putExtra(CallIntents.EXTRA_MODALITY, modality)
                putExtra(CallIntents.EXTRA_CALLER_NAME, callerName)
                putExtra(CallIntents.EXTRA_DEEP_LINK, deepLink)
            }
    }
}
