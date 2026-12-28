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
    private val deliverFcmToken: () -> Unit = {
        runOnUiThread { if (!isDestroyed) injectFcmTokenBridge(webView) }
    }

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
    ) { /* Web/chat push still depends on browser Notification permission + VAPID/FCM config. */ }

    private val microphonePermission = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val request = pendingWebPermissionRequest ?: return@registerForActivityResult
        if (!granted) {
            pendingWebPermissionRequest = null
            request.deny()
            return@registerForActivityResult
        }
        // After mic, continue to camera when video capture was requested (tip-o).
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
            // Mic may already be allowed — still deny Web video request as incomplete.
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
        webView = WebView(this)
        setContentView(webView)
        configureWebView()
        maybeRequestNotifications()
        // No-op until android/app/google-services.json exists (BuildConfig.HAVKAR_FCM_CLIENT_ENABLED).
        HavkarFcmRegistrar.onTokenReady = deliverFcmToken
        HavkarFcmRegistrar.registerIfEnabled(this)
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
        // Launcher / MAIN always opens the 15-tile Home. Owner EUR micro-test is never start.
        webView.loadUrl(resolveInitialUrl(intent))
    }

    override fun onDestroy() {
        if (HavkarFcmRegistrar.onTokenReady === deliverFcmToken) {
            HavkarFcmRegistrar.onTokenReady = null
        }
        super.onDestroy()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        // singleTask: returning via app icon must reset to Home, not the last WebView page
        // (e.g. owner-eur1-checkout.html left open from a prior Owner smoke test).
        webView.loadUrl(resolveInitialUrl(intent))
    }

    private fun resolveInitialUrl(intent: Intent?): String {
        val action = intent?.action
        val launcherIntent =
            action == Intent.ACTION_MAIN ||
                intent?.categories?.contains(Intent.CATEGORY_LAUNCHER) == true
        val pushUrl = HavkarPushExtras.launchUrlFromIntent(intent)
        val incoming = pushUrl ?: intent?.dataString
        return HavkarLinks.resolveLaunchUrl(incoming, launcherIntent)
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

    /** Expose FCM token to WebView so chat can POST /api/chat-notify?action=register. */
    private fun injectFcmTokenBridge(view: WebView?) {
        if (view == null || !HavkarFcmRegistrar.isClientEnabled) return
        val lit = HavkarFcmRegistrar.tokenJsLiteralOrNull() ?: return
        val js =
            "(function(){try{window.__HAVKAR_FCM_TOKEN__='$lit';" +
                "window.__HAVKAR_FCM_PLATFORM__='android';" +
                "window.dispatchEvent(new CustomEvent('havkar_fcm_token'," +
                "{detail:{platform:'android',token:window.__HAVKAR_FCM_TOKEN__}}));" +
                "}catch(e){}})();"
        view.evaluateJavascript(js, null)
    }

    private fun configureWebView() {
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            // Production Buy & Sell / chat HTML must not reuse stale WebView disk cache.
            cacheMode = WebSettings.LOAD_NO_CACHE
            // Allow remote call media autoplay inside shell; still not a native Telecom tray.
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            userAgentString = userAgentString + " HAVKAR-Android/1.0.6"
        }
        // Consented personal-trip GPS bridge (screen-off via Foreground Service).
        webView.addJavascriptInterface(TravelGpsBridge(this), "HAVKAR_ANDROID_TRAVEL")
        // Drop old WebView HTTP cache entries that can keep broken checkout HTML after deploys.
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
                // After each navigation, drop HTTP cache so the next listing/chat open is fresh.
                view?.clearCache(false)
                injectFcmTokenBridge(view)
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val originHost = request.origin?.host?.lowercase()?.trim('.') ?: ""
                val allowedOrigin =
                    originHost == "havkar.online" ||
                        originHost == "www.havkar.online" ||
                        originHost == "havkar-app.vercel.app" ||
                        originHost.endsWith(".havkar.online") ||
                        originHost.endsWith(".vercel.app")
                val wantsAudio = request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                val wantsVideo = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                if (!allowedOrigin || (!wantsAudio && !wantsVideo)) {
                    request.deny()
                    return
                }
                val grant = mutableListOf<String>()
                if (wantsAudio) grant.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                // Unpaid shell prep: grant camera capture when Manifest CAMERA is present.
                // Still NOT Core-Telecom / FCM / lock-screen native incoming.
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
                    // tip-o: dedicated CAMERA runtime when only video grant is missing.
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
            // The device has no handler for this address.
        }
    }
}
