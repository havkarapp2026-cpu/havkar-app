import UIKit
import WebKit

final class HavkarWebController: UIViewController, WKNavigationDelegate {
    private let webView: WKWebView = {
        let configuration = WKWebViewConfiguration()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.websiteDataStore = .default()
        return WKWebView(frame: .zero, configuration: configuration)
    }()

    private var observers: [NSObjectProtocol] = []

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
        registerBridgeObservers()
        if let startURL = HavkarLinks.startURL {
            webView.load(URLRequest(url: startURL))
        }
    }

    deinit {
        observers.forEach { NotificationCenter.default.removeObserver($0) }
    }

    private func registerBridgeObservers() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: .havkarFcmTokenUpdated, object: nil, queue: .main) { [weak self] _ in
            self?.injectFcmTokenBridge()
        })
        observers.append(center.addObserver(forName: .havkarVoipTokenUpdated, object: nil, queue: .main) { [weak self] _ in
            self?.injectVoipTokenBridge()
        })
        observers.append(center.addObserver(forName: .havkarIncomingCallReported, object: nil, queue: .main) { [weak self] note in
            self?.dispatchCallEvent("havkar_native_incoming_call", note.userInfo)
        })
        observers.append(center.addObserver(forName: .havkarCallAnswered, object: nil, queue: .main) { [weak self] note in
            self?.dispatchCallEvent("havkar_native_call_answered", note.userInfo)
        })
        observers.append(center.addObserver(forName: .havkarCallDeclinedOrEnded, object: nil, queue: .main) { [weak self] note in
            self?.dispatchCallEvent("havkar_native_call_ended", note.userInfo)
        })
    }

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

    private func injectVoipTokenBridge() {
        guard let lit = HavkarPushKitRegistrar.shared.tokenJsLiteralOrNull() else { return }
        let js =
            "(function(){try{window.__HAVKAR_VOIP_TOKEN__='\(lit)';" +
            "window.__HAVKAR_FCM_PLATFORM__='ios';" +
            "window.dispatchEvent(new CustomEvent('havkar_voip_token'," +
            "{detail:{platform:'ios',token:window.__HAVKAR_VOIP_TOKEN__,token_kind:'voip'}}));" +
            "}catch(e){}})();"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private func dispatchCallEvent(_ name: String, _ info: [AnyHashable: Any]?) {
        let callId = String(describing: info?["call_id"] ?? "")
            .replacingOccurrences(of: "'", with: "")
        let conv = String(describing: info?["conversation_id"] ?? "")
            .replacingOccurrences(of: "'", with: "")
        let modality = String(describing: info?["modality"] ?? "audio")
            .replacingOccurrences(of: "'", with: "")
        let js =
            "(function(){try{window.dispatchEvent(new CustomEvent('\(name)'," +
            "{detail:{call_id:'\(callId)',conversation_id:'\(conv)',modality:'\(modality)'}}));" +
            "}catch(e){}})();"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        injectFcmTokenBridge()
        injectVoipTokenBridge()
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
