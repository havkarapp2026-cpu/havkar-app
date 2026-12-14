import UIKit
import WebKit

final class HavkarWebController: UIViewController, WKNavigationDelegate {
    private let webView: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.websiteDataStore = .default()
        return WKWebView(frame: .zero, configuration: configuration)
    }()

    private var tokenObserver: NSObjectProtocol?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .white
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
        TravelLocationBridge.shared.attach(to: webView)
        tokenObserver = NotificationCenter.default.addObserver(
            forName: .havkarFcmTokenUpdated,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.injectFcmTokenBridge()
        }
        if let startURL = HavkarLinks.startURL {
            webView.load(URLRequest(url: startURL))
        }
    }

    deinit {
        if let tokenObserver {
            NotificationCenter.default.removeObserver(tokenObserver)
        }
    }

    /// Expose FCM token to WebView so chat can POST /api/chat-notify?action=register.
    private func injectFcmTokenBridge() {
        guard HavkarPushRegistration.apnsClientEnabled else { return }
        guard let lit = HavkarPushRegistration.tokenJsLiteralOrNull() else { return }
        let js =
            "(function(){try{window.__HAVKAR_FCM_TOKEN__='\(lit)';" +
            "window.__HAVKAR_FCM_PLATFORM__='ios';" +
            "window.dispatchEvent(new CustomEvent('havkar_fcm_token'," +
            "{detail:{platform:'ios',token:window.__HAVKAR_FCM_TOKEN__}}));" +
            "}catch(e){}})();"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        injectFcmTokenBridge()
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let raw = navigationAction.request.url?.absoluteString
        if HavkarLinks.isAllowedNavigation(raw) {
            decisionHandler(.allow)
            return
        }
        if let url = navigationAction.request.url,
           let scheme = url.scheme?.lowercased(),
           scheme == "https" || scheme == "mailto" || scheme == "tel" {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        decisionHandler(.cancel)
    }
}
