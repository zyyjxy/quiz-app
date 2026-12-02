import UIKit
import WebKit

/// 唯一界面：一个铺满全屏的 WKWebView，里面跑打包好的单文件网页。
///
/// 对齐 Android 壳（`android/.../MainActivity.java`）的三件事：
/// 1. 页面资源走本地站点（Android 是 `https://quiz.local/` 映射 assets，这里是 127.0.0.1 的 loopback HTTP）；
/// 2. 把版本号以 `window.QuizApp.version()` 暴露给页面，设置页底部会显示；
/// 3. 保留同一套「返回」脚本，交给左边缘右滑手势触发，行为与 Android 返回键一致。
final class WebViewController: UIViewController {

    /// 与 Android 版完全一致的返回逻辑：先关答题卡抽屉，再逐级回退，
    /// 回到首页时返回 "exit"（iOS 没有物理返回键，此处不再退出，只是什么都不做）。
    private static let backScript = """
    (function(){
      var sheet=document.querySelector('#sheet');
      if(sheet&&sheet.classList.contains('show')){var c=document.querySelector('#btn-sheet-close');if(c){c.click();return 'handled';}}
      var a=document.querySelector('.screen.active');
      if(!a) return 'exit';
      if(a.id==='screen-home') return 'exit';
      if(a.id==='screen-quiz'){var q=document.querySelector('#btn-quit');if(q){q.click();return 'handled';}return 'exit';}
      if(a.id==='screen-result'){var h=document.querySelector('#btn-result-back');if(h){h.click();return 'handled';}return 'exit';}
      if(a.id==='screen-settings'){var b=document.querySelector('#btn-settings-back');if(b){b.click();return 'handled';}return 'exit';}
      if(a.id==='screen-paper'){var p=document.querySelector('#btn-paper-back');if(p){p.click();return 'handled';}return 'exit';}
      return 'exit';
    })()
    """

    private let pageBackground = UIColor(red: 0xF4 / 255.0,
                                        green: 0xF5 / 255.0,
                                        blue: 0xF7 / 255.0,
                                        alpha: 1)

    private var webView: WKWebView!
    private var server: LocalHTTPServer?
    private var hasLoaded = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .allButUpsideDown }

    // MARK: - 生命周期

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = pageBackground
        buildWebView()
        installEdgeSwipeBack()
        loadLocalSite()
    }

    deinit {
        server?.stop()
    }

    override func didReceiveMemoryWarning() {
        super.didReceiveMemoryWarning()
        // 页面本身只有几 MB，真正的风险是 WebContent 进程被回收，见下面的代理回调。
    }

    // MARK: - 构建

    private func buildWebView() {
        let configuration = WKWebViewConfiguration()

        // localStorage / IndexedDB 需要默认（持久）数据仓库。
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = true
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []

        // 版本号桥：等价于 Android 的 addJavascriptInterface(new VersionBridge(), "QuizApp")。
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "1.0"
        let build = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"
        let bridge = """
        window.QuizApp={version:function(){return '\(version) (\(build))';}};
        """
        configuration.userContentController.addUserScript(
            WKUserScript(source: bridge,
                         injectionTime: .atDocumentStart,
                         forMainFrameOnly: true)
        )

        let webView = WKWebView(frame: view.bounds, configuration: configuration)
        webView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        webView.isOpaque = false
        webView.backgroundColor = pageBackground
        webView.scrollView.backgroundColor = pageBackground
        // 页面自己用 env(safe-area-inset-*) 留白，这里关掉系统自动内边距，避免双重留白。
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.bounces = false
        webView.allowsBackForwardNavigationGestures = false
        webView.navigationDelegate = self
        webView.uiDelegate = self

        view.addSubview(webView)
        self.webView = webView
    }

    private func installEdgeSwipeBack() {
        let swipe = UIScreenEdgePanGestureRecognizer(target: self, action: #selector(handleEdgeSwipe(_:)))
        swipe.edges = .left
        webView.addGestureRecognizer(swipe)
    }

    // MARK: - 加载

    private func loadLocalSite() {
        guard let www = Bundle.main.url(forResource: "www", withExtension: nil) else {
            // 资源没打进 Bundle 时退回单文件，至少不会白屏。
            if let html = Bundle.main.url(forResource: "index", withExtension: "html") {
                webView.loadFileURL(html, allowingReadAccessTo: html.deletingLastPathComponent())
                hasLoaded = true
            }
            return
        }

        do {
            let server = LocalHTTPServer(root: www)
            let port = try server.start()
            self.server = server
            guard let url = URL(string: "http://127.0.0.1:\(port)/index.html") else {
                throw NSError(domain: "WebViewController", code: 1,
                              userInfo: [NSLocalizedDescriptionKey: "URL 组装失败"])
            }
            webView.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10))
            hasLoaded = true
        } catch {
            // loopback 起不来（极少数系统策略问题）时用 file:// 兜底，
            // 代价是 localStorage 持久性不如 http 源，但功能不会中断。
            let html = www.appendingPathComponent("index.html")
            webView.loadFileURL(html, allowingReadAccessTo: www)
            hasLoaded = true
        }
    }

    // MARK: - 返回

    @objc private func handleEdgeSwipe(_ gesture: UIScreenEdgePanGestureRecognizer) {
        guard gesture.state == .ended else { return }
        navigateBack()
    }

    private func navigateBack() {
        webView.evaluateJavaScript(Self.backScript) { result, _ in
            // "exit" 表示已经在首页，iOS 侧不需要也不应该主动结束进程。
            _ = result as? String
        }
    }

    // MARK: - 其他

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        webView.frame = view.bounds
    }
}

// MARK: - WKNavigationDelegate

extension WebViewController: WKNavigationDelegate {

    /// 只允许本地站点在主框架里导航；外部链接交给系统浏览器。
    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.allow)
            return
        }

        if url.scheme == "http", url.host == "127.0.0.1" {
            decisionHandler(.allow)
            return
        }
        if url.scheme == "file" {
            decisionHandler(.allow)
            return
        }
        if url.scheme == "about" {
            decisionHandler(.allow)
            return
        }

        if navigationAction.navigationType == .linkActivated {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        decisionHandler(.cancel)
    }

    /// 系统在后台回收了 WebContent 进程时，重新加载，避免回到前台白屏。
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        guard hasLoaded else { return }
        webView.reload()
    }
}

// MARK: - WKUIDelegate

extension WebViewController: WKUIDelegate {

    /// 页面里的 alert / confirm 用原生弹窗，和 Android 的 onJsAlert / onJsConfirm 对齐。
    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "好", style: .default) { _ in completionHandler() })
        present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "确定", style: .default) { _ in completionHandler(true) })
        present(alert, animated: true)
    }
}
