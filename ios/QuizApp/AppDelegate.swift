import UIKit

/// 极简应用入口。
///
/// 刻意不使用 UIScene 生命周期：整个 app 只有一个窗口、一个控制器，
/// 没有多窗口 / 状态恢复需求，AppDelegate + window 这条路在 iOS 15~18 上
/// 行为完全一致，少一个文件也少一处需要同步的配置。
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.backgroundColor = UIColor(red: 0xF4 / 255.0,
                                         green: 0xF5 / 255.0,
                                         blue: 0xF7 / 255.0,
                                         alpha: 1)
        window.rootViewController = WebViewController()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }
}
