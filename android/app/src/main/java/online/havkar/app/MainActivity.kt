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

/**
 * Phase-1 experimental WebView shell for Messenger Preview tip j.
 * Grants mic+camera only for allowed app origins. No FCM/Telecom (Phase 2).
 * No secrets embedded.
 */
class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null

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

    private val avPermissions = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val request = pendingWebPermissionRequest
        pendingWebPermissionRequest = null
        if (request == null) return@registerForActivityResult
        resolveWebMediaPermission(request, grants)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        webView = WebView(this)
        setContentView(webView)
        configureWebView()
        maybeRequestNotifications()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) webView.goBack() else finish()
            }
        })
        // Phase-1 launcher opens Preview #371 messenger-owner-entry (not Production Home).
        webView.loadUrl(resolveInitialUrl(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        webView.loadUrl(resolveInitialUrl(intent))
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
            // Production Buy & Sell / chat HTML must not reuse stale WebView disk cache.
            cacheMode = WebSettings.LOAD_NO_CACHE
            // WebRTC remote audio/video must play without a second tap after Accept.
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            javaScriptCanOpenWindowsAutomatically = false
            setSupportMultipleWindows(false)
            // Phase-1 marker in UA — no secrets.
            userAgentString = userAgentString + " HAVKAR-Android/1.0.6-phase1"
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
                val resources = request.resources ?: emptyArray()
                val wantsAudio = resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
                val wantsVideo = resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                if (!wantsAudio && !wantsVideo) {
                    request.deny()
                    return
                }

                val needAudio = wantsAudio &&
                    ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.RECORD_AUDIO
                    ) != PackageManager.PERMISSION_GRANTED
                val needCamera = wantsVideo &&
                    ContextCompat.checkSelfPermission(
                        this@MainActivity,
                        Manifest.permission.CAMERA
                    ) != PackageManager.PERMISSION_GRANTED

                if (!needAudio && !needCamera) {
                    grantWebMedia(request, wantsAudio, wantsVideo)
                    return
                }

                pendingWebPermissionRequest = request
                val pending = mutableListOf<String>()
                if (needAudio) pending.add(Manifest.permission.RECORD_AUDIO)
                if (needCamera) pending.add(Manifest.permission.CAMERA)
                avPermissions.launch(pending.toTypedArray())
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

    private fun resolveWebMediaPermission(
        request: PermissionRequest,
        grants: Map<String, Boolean>
    ) {
        val resources = request.resources ?: emptyArray()
        val wantsAudio = resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
        val wantsVideo = resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)

        val audioOk = !wantsAudio ||
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.RECORD_AUDIO
            ) == PackageManager.PERMISSION_GRANTED ||
            grants[Manifest.permission.RECORD_AUDIO] == true

        val videoOk = !wantsVideo ||
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.CAMERA
            ) == PackageManager.PERMISSION_GRANTED ||
            grants[Manifest.permission.CAMERA] == true

        // Voice-only: audio alone is enough. Video: both requested media types must be granted.
        if (wantsVideo) {
            if (audioOk && videoOk) {
                grantWebMedia(request, wantsAudio = true, wantsVideo = true)
            } else {
                request.deny()
            }
            return
        }
        if (wantsAudio && audioOk) {
            grantWebMedia(request, wantsAudio = true, wantsVideo = false)
        } else {
            request.deny()
        }
    }

    private fun grantWebMedia(
        request: PermissionRequest,
        wantsAudio: Boolean,
        wantsVideo: Boolean
    ) {
        val granted = mutableListOf<String>()
        if (wantsAudio) granted.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE)
        if (wantsVideo) granted.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
        if (granted.isEmpty()) {
            request.deny()
            return
        }
        request.grant(granted.toTypedArray())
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
