package online.havkar.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null
    private var pendingCallInject: String? = null

    private val fileChooser = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileCallback
        fileCallback = null
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        callback?.onReceiveValue(uris)
    }

    private val notificationPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { /* CallStyle + Web Push still need OS grant. */ }

    private val microphonePermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val request = pendingWebPermissionRequest ?: return@registerForActivityResult
        if (!granted) {
            pendingWebPermissionRequest = null
            request.deny()
            return@registerForActivityResult
        }
        val wantsVideo = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        val camOk = !wantsVideo || ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
        if (camOk) {
            pendingWebPermissionRequest = null
            grantWebCapture(request)
        } else {
            cameraPermission.launch(Manifest.permission.CAMERA)
        }
    }

    private val cameraPermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val request = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (request == null) return@registerForActivityResult
        if (!granted) {
            request.deny()
            return@registerForActivityResult
        }
        grantWebCapture(request)
    }

    private fun grantWebCapture(request: PermissionRequest) {
        val grant = mutableListOf<String>()
        if (request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
            grant.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
        }
        if (request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
            grant.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        }
        if (grant.isEmpty()) {
            request.deny()
        } else {
            request.grant(grant.toTypedArray())
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        CallNotificationHelper.ensureChannels(this)
        webView = WebView(this)
        setContentView(webView)
        configureWebView()
        maybeRequestNotifications()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
        handleIncomingIntent(intent, initial = true)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent, initial = false)
    }

    private fun handleIncomingIntent(intent: Intent?, initial: Boolean) {
        val callAction = intent?.getStringExtra(CallIntents.EXTRA_CALL_ACTION)?.trim().orEmpty()
        val callId = intent?.getStringExtra(CallIntents.EXTRA_CALL_ID)?.trim().orEmpty()
        val conversationId =
            intent?.getStringExtra(CallIntents.EXTRA_CONVERSATION_ID)?.trim().orEmpty()
        val modality =
            intent?.getStringExtra(CallIntents.EXTRA_MODALITY)?.trim().orEmpty().ifBlank { "voice" }
        val deepLink = intent?.getStringExtra(CallIntents.EXTRA_DEEP_LINK)?.trim().orEmpty()
        val dataUrl = intent?.dataString

        if (callAction.isNotEmpty() && callId.isNotEmpty()) {
            val target = when {
                deepLink.isNotEmpty() && HavkarLinks.isAllowedNavigation(deepLink) -> deepLink
                conversationId.isNotEmpty() ->
                    HavkarLinks.buildIncomingDeepLink(conversationId, callId)
                dataUrl != null && HavkarLinks.isAllowedNavigation(dataUrl) -> dataUrl
                else -> HavkarLinks.buildIncomingDeepLink("", callId)
            }
            pendingCallInject = buildCallInject(callAction, callId)
            if (initial || callAction != "focus") {
                webView.loadUrl(target)
            } else {
                injectPendingCallAction()
            }
            return
        }

        if (!dataUrl.isNullOrBlank() && HavkarLinks.isIncomingCallDeepLink(dataUrl)) {
            val id = HavkarLinks.extractCallId(dataUrl).orEmpty()
            if (id.isNotEmpty()) {
                pendingCallInject = buildCallInject("open", id)
            }
            webView.loadUrl(HavkarLinks.resolveLaunchUrl(dataUrl, launcherIntent = false))
            return
        }

        webView.loadUrl(resolveInitialUrl(intent))
    }

    private fun buildCallInject(action: String, callId: String): String {
        val safeAction = action.replace("\\", "\\\\").replace("\"", "\\\"")
        val safeId = callId.replace("\\", "\\\\").replace("\"", "\\\"")
        return """
            (function(){
              try {
                window.__HAVKAR_ANDROID_CALL_ACTION = { action: "$safeAction", call_id: "$safeId", at: Date.now() };
                window.dispatchEvent(new CustomEvent("havkar_android_call_action", {
                  detail: window.__HAVKAR_ANDROID_CALL_ACTION
                }));
              } catch (e) {}
            })();
        """.trimIndent()
    }

    private fun injectPendingCallAction() {
        val js = pendingCallInject ?: return
        pendingCallInject = null
        webView.evaluateJavascript(js, null)
    }

    private fun resolveInitialUrl(intent: Intent?): String {
        val action = intent?.action
        val launcherIntent =
            action == Intent.ACTION_MAIN ||
                intent?.categories?.contains(Intent.CATEGORY_LAUNCHER) == true
        return HavkarLinks.resolveLaunchUrl(intent?.dataString, launcherIntent)
    }

    private fun maybeRequestNotifications() {
        if (Build.VERSION.SDK_INT < 33) return
        val granted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.POST_NOTIFICATIONS
        ) == PackageManager.PERMISSION_GRANTED
        if (!granted) {
            notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
    }

    private fun configureWebView() {
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            cacheMode = WebSettings.LOAD_NO_CACHE
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            userAgentString = userAgentString + " HAVKAR-Android/1.0.8-phase2"
        }
        webView.addJavascriptInterface(TravelGpsBridge(this), "HAVKAR_ANDROID_TRAVEL")
        webView.addJavascriptInterface(HavkarCallBridge(this), "HAVKAR_ANDROID_CALL")
        webView.clearCache(true)
        webView.clearHistory()
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url?.toString()
                if (HavkarLinks.isAllowedNavigation(url)) return false
                openOutside(url)
                return true
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                view?.clearCache(false)
                injectPendingCallAction()
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val originHost = request.origin?.host?.lowercase()?.trim('.') ?: ""
                if (!HavkarLinks.isAllowedMediaOriginHost(originHost)) {
                    request.deny()
                    return
                }
                val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                val wantsVideo = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                if (!wantsAudio && !wantsVideo) {
                    request.deny()
                    return
                }
                val grant = mutableListOf<String>()
                if (wantsAudio) grant.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                if (wantsVideo) grant.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                val micOk = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
                val camOk = !wantsVideo || ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.CAMERA
                ) == PackageManager.PERMISSION_GRANTED
                if (micOk && camOk) {
                    request.grant(grant.toTypedArray())
                    return
                }
                pendingWebPermissionRequest = request
                if (!micOk) {
                    microphonePermission.launch(Manifest.permission.RECORD_AUDIO)
                } else {
                    cameraPermission.launch(Manifest.permission.CAMERA)
                }
            }

            override fun onShowFileChooser(
                view: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = filePathCallback
                val intent = fileChooserParams?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                }
                return try {
                    fileChooser.launch(intent)
                    true
                } catch (_: Exception) {
                    fileCallback = null
                    filePathCallback?.onReceiveValue(null)
                    false
                }
            }
        }
    }

    private fun openOutside(url: String?) {
        if (url.isNullOrBlank()) return
        val scheme = Uri.parse(url).scheme?.lowercase()
        if (scheme != "https" && scheme != "mailto" && scheme != "tel") return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
        } catch (_: Exception) {
        }
    }

    companion object {
        fun callActionIntent(
            context: android.content.Context,
            action: String,
            callId: String,
            conversationId: String,
            modality: String,
            callerName: String,
            deepLink: String
        ): Intent =
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(CallIntents.EXTRA_CALL_ACTION, action)
                putExtra(CallIntents.EXTRA_CALL_ID, callId)
                putExtra(CallIntents.EXTRA_CONVERSATION_ID, conversationId)
                putExtra(CallIntents.EXTRA_MODALITY, modality)
                putExtra(CallIntents.EXTRA_CALLER_NAME, callerName)
                putExtra(CallIntents.EXTRA_DEEP_LINK, deepLink)
            }
    }
}
