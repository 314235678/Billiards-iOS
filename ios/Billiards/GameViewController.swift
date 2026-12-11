import UIKit
import WebKit
import AVFoundation

/// 8 号球 · 3D 台球 iOS 外壳
/// 用 WKWebView 全屏承载单文件网页游戏（www/index.html），
/// 关闭滚动/回弹/缩放/长按菜单，锁定即游戏窗口。
final class GameViewController: UIViewController, WKNavigationDelegate {

    private var webView: WKWebView!
    private var errLabel: UILabel?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black

        setupAudio()
        setupWebView()
        loadGame()

        // 玩游戏时别让屏幕自动锁
        UIApplication.shared.isIdleTimerDisabled = true
    }

    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        [.landscapeLeft, .landscapeRight, .portrait]
    }

    // MARK: - 音频

    private func setupAudio() {
        // .ambient：跟随系统静音键，并且不打断用户正在听的音乐
        do {
            try AVAudioSession.sharedInstance().setCategory(.ambient, mode: .default, options: [.mixWithOthers])
            try AVAudioSession.sharedInstance().setActive(true)
        } catch {
            // 忽略：拿不到音频会话时游戏静音运行即可
        }
    }

    // MARK: - WebView

    private func setupWebView() {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.websiteDataStore = .nonPersistent()   // 不缓存旧页面，升级后不会加载到旧版本
        cfg.suppressesIncrementalRendering = false

        webView = WKWebView(frame: .zero, configuration: cfg)
        webView.navigationDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.isOpaque = false
        webView.backgroundColor = .black
        webView.scrollView.backgroundColor = .black
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.pinchGestureRecognizer?.isEnabled = false
        webView.allowsLinkPreview = false
        if #available(iOS 16.0, *) {
            webView.isInspectable = false
        }
        if #available(iOS 15.0, *) {
            webView.scrollView.contentInsetAdjustmentBehavior = .never
        }

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])
    }

    // MARK: - 加载资源

    private func wwwRoot() -> URL? {
        if let www = Bundle.main.url(forResource: "www", withExtension: nil) {
            return www
        }
        // 兼容：某些 XcodeGen 组合会把 www 平铺到 App 根目录
        if Bundle.main.url(forResource: "index.html", withExtension: nil) != nil {
            return Bundle.main.resourceURL
        }
        return nil
    }

    private func loadGame() {
        guard let www = wwwRoot() else {
            showFatal("找不到 www 资源目录")
            return
        }
        URLCache.shared.removeAllCachedResponses()
        let index = www.appendingPathComponent("index.html")
        guard FileManager.default.fileExists(atPath: index.path) else {
            showFatal("找不到 www/index.html")
            return
        }
        webView.loadFileURL(index, allowingReadAccessTo: www)
    }

    private func showFatal(_ msg: String) {
        let l = UILabel()
        l.text = msg
        l.textColor = .lightGray
        l.textAlignment = .center
        l.numberOfLines = 0
        l.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(l)
        NSLayoutConstraint.activate([
            l.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            l.centerYAnchor.constraint(equalTo: view.centerYAnchor),
            l.widthAnchor.constraint(equalTo: view.widthAnchor, multiplier: 0.8)
        ])
    }

    // MARK: - WKNavigationDelegate

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        webView.evaluateJavaScript("document.body.style.backgroundColor='#0a0c0f';") { _, _ in }
    }

    func webView(_ webView: WKWebView,
                 didFail navigation: WKNavigation!,
                 withError error: Error) {
        showFatal("页面加载失败：\(error.localizedDescription)")
    }

    func webView(_ webView: WKWebView,
                 didFailProvisionalNavigation navigation: WKNavigation!,
                 withError error: Error) {
        showFatal("页面加载失败：\(error.localizedDescription)")
    }
}
