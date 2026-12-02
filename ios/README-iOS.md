# iOS 打包说明（Windows 主机也能走通）

## 一句话结论

**能打包，但本机（Windows 10 + 无 Xcode）不能直接产出 `.ipa`。**
`.app` / `.ipa` 必须由 macOS 上的 Xcode 工具链生成，这是 Apple 的硬约束，不是配置问题。

可行链路是下面三条，按推荐顺序：

| 方案 | 谁出 ipa | 成本 | 适用 |
| --- | --- | --- | --- |
| A. GitHub Actions macOS runner（推荐） | 云端 Xcode | 免费额度内 0 元 | 想真机安装、长期维护 |
| B. 一台 Mac / Mac 云主机 | 本地 Xcode | 借机器或按小时租 | 要调试、要连真机 |
| C. PWA（Safari 添加到主屏幕） | 不需要 ipa | 0 | **多台手机、长期用、不想每 7 天重签** → 见「免费装到多台 iPhone」 |

方案 A 的工程、CI、图标、资源同步都已经在这个目录里准备好了，推到 GitHub 就能出包。
方案 C 需要的 manifest、Service Worker、主屏幕图标和 Pages 部署流水线也已经配好，
推到 GitHub 打开 Pages 就能给任意多台手机装。

---

## 目录结构

```
quiz-app/
├── .github/workflows/ios-build.yml   # 云端 macOS 构建，产出 .ipa
└── ios/
    ├── project.yml                   # XcodeGen 工程定义（.xcodeproj 由它生成）
    ├── QuizApp/
    │   ├── AppDelegate.swift         # 入口
    │   ├── WebViewController.swift   # WKWebView 壳：加载、返回、JS 弹窗、版本桥
    │   ├── LocalHTTPServer.swift     # 127.0.0.1 loopback 静态服务器
    │   ├── Info.plist
    │   ├── Assets.xcassets/          # AppIcon（1024 PNG）+ 启动色
    │   └── www/index.html            # 单文件网页（由 dist 同步进来）
    └── scripts/
        ├── sync-web.ps1              # 把 dist\刷题.html 同步到 www/
        └── make-icon.py              # 重新生成 1024 图标
```

### 与 Android 壳的对应关系

| 能力 | Android（MainActivity.java） | iOS（WebViewController.swift） |
| --- | --- | --- |
| 页面来源 | `https://quiz.local/` → assets | `http://127.0.0.1:<随机端口>/` → Bundle/www |
| 版本号 | `addJavascriptInterface(VersionBridge)` | `WKUserScript` 注入 `window.QuizApp.version()` |
| 返回逻辑 | 物理返回键 → `BACK_JS` | 左边缘右滑手势 → 同一份 `BACK_JS` |
| JS 弹窗 | `onJsAlert` / `onJsConfirm` | `WKUIDelegate` 的 alert / confirm |
| 导入题库 | `onShowFileChooser` | iOS 14+ WKWebView 原生支持 `<input type="file">` |
| 数据存储 | WebView localStorage | http 源下的 localStorage（比 `file://` 稳） |

> 为什么不用 `loadFileURL`：`file://` 页面在 WKWebView 里属于 "file" 安全域，
> localStorage 在部分 iOS 版本上会被系统清理。起一个只监听 `127.0.0.1` 的
> 极简 HTTP 服务（`LocalHTTPServer.swift`，纯 Network.framework，无第三方依赖），
> 页面就是正常 http 安全上下文，题库和进度都能稳定落盘。回环地址不会触发
> iOS 14+ 的「本地网络」权限弹窗，也不暴露到局域网。
> 万一端口起不来，代码里有 `file://` 兜底分支，不会白屏。

---

## 方案 A：GitHub Actions 出包（推荐）

仓库已带 `.github/workflows/ios-build.yml`。

### 1. 同步最新网页

网页改完后先重新构建单文件，再同步进 iOS 资源目录：

```powershell
cd E:\agent\workforce\quiz-app
node _dist\build-dist.js
.\ios\scripts\sync-web.ps1          # 明文版用 .\ios\scripts\sync-web.ps1 -Plain
```

### 2. 推上去

```powershell
git add ios .github
git commit -m "add iOS target"
git push origin main
```

### 3. 触发构建

- 网页端：Actions → **iOS Build** → Run workflow（`sign` 保持 false）
- 或打 tag 自动触发：`git tag ios-v1.6 && git push origin ios-v1.6`

构建约 5–10 分钟，完成后在该次 run 的 **Artifacts** 里下载 `QuizApp-ipa-<run号>`，
里面有 `QuizApp-unsigned.ipa` 和对应的 sha256。

### 4. 装到 iPhone（Windows 侧完成）

未签名 ipa 不能直接装，需要在 Windows 上重新签名：

**Sideloadly（最简单）**

1. 下载安装 [Sideloadly](https://sideloadly.io/) + Windows 版 iTunes（只为装 USB 驱动）
2. iPhone 用数据线连电脑，首次连接在手机上点「信任」
3. Sideloadly 里选设备 → 拖入 `QuizApp-unsigned.ipa` → Apple ID 填自己的
4. 点 Start，输入 Apple ID 密码（用于生成免费签名证书，7 天有效）
5. 装好后手机上：设置 → 通用 → VPN 与设备管理 → 信任该开发者证书
6. 打开 app；7 天后过期就再跑一次 Sideloadly（数据不丢，localStorage 在 App 沙箱里）

**AltStore**：同理，走 AltServer + 同一套免费证书，支持 7 天自动续签（需电脑在线）。

> 想免 7 天折腾就上付费开发者账号（$99/年），配 Secrets 用签名模式出包，有效期 1 年。

### 5. 签名模式（有开发者账号时）

在仓库 Settings → Secrets and variables → Actions 里加：

| Secret | 内容 |
| --- | --- |
| `BUILD_CERTIFICATE_BASE64` | `.p12` 证书的 base64：`base64 -w0 cert.p12` |
| `P12_PASSWORD` | p12 导出密码 |
| `PROVISIONING_PROFILE_BASE64` | `.mobileprovision` 的 base64 |
| `PROVISIONING_PROFILE_SPECIFIER` | 描述文件名（Xcode 里的 Name 字段） |
| `APPLE_TEAM_ID` | 10 位 Team ID |
| `KEYCHAIN_PASSWORD` | 随便一个临时密码，仅 CI 内部用 |

然后 Run workflow 时勾上 `sign=true`，`export_method` 选 `development`（真机直装）
或 `ad-hoc`（限定设备 UDID）/ `app-store-connect`（上架 TestFlight）。

Bundle ID 固定 `com.zyyjxy.quiz`，与 Android 的 `applicationId` 一致；
描述文件必须覆盖这个 Bundle ID。

---

## 方案 B：本地 Mac 出包

```bash
brew install xcodegen
cd ios
xcodegen generate
open QuizApp.xcodeproj
```

Xcode 里选自己的 Team，连真机 Run 即可。命令行出包：

```bash
xcodebuild -project QuizApp.xcodeproj -scheme QuizApp \
  -configuration Release -sdk iphoneos \
  -archivePath build/QuizApp.xcarchive archive
```

---

## 免费装到多台 iPhone（不付费的完整答案）

结论：**免费能做到，但「免费」和「省事」在 iOS 上只能二选一。**

| 方案 | 设备数上限 | 有效期 | 每台手机要做什么 | 需要电脑 | 花钱 |
| --- | --- | --- | --- | --- | --- |
| **PWA 添加到主屏幕** | 无限 | 永久 | 浏览器打开 → 添加到主屏幕 | 不需要 | 0 |
| Sideloadly + 免费 Apple ID | 同一账号约 100 台/年 | **7 天** | 连电脑签一次，到期重签 | 每次重签都要 | 0 |
| AltStore + AltServer | 同上 | 7 天（自动续） | 首次连电脑，之后同 WiFi 自动 | 电脑常开 | 0 |
| SideStore | 同上 | 7 天（自动续） | 首次连电脑配对，之后手机自己续 | 仅首次 | 0 |
| TestFlight | 10000 人 | 90 天 | 装 TestFlight 收邀请 | 不需要 | $99/年 |
| Ad Hoc 分发 | 100 台/年 | 1 年 | 提供设备 UDID | 不需要 | $99/年 |

### 免费 Apple ID 的硬限制（绕不过去）

1. **7 天过期**。这是 provisioning profile 的硬性有效期，没有免费延长手段。
2. **一台设备同时最多 3 个自签 App**。
3. **每台手机必须物理连电脑签一次**。签名时登录的 Apple ID 会把该设备 UDID 注册进描述文件——所以「装到 5 台手机」就是「连 5 次电脑」，没有批量远程的办法。
4. **iOS 16+ 要手动开「开发者模式」**：设置 → 隐私与安全性 → 开发者模式 → 打开 → 重启 → 确认。不开会直接闪退。
5. 同一个 Apple ID 可以给多台设备签，但设备名额按年计（约 100 台），超了要等下一年。

> 一个常见误解：把签名后的 ipa 拷给别人装。**不行**——别人的设备 UDID 不在你的描述文件里，装上会立刻报「无法验证 App」。除非用他自己的 Apple ID 重签一次。

### 推荐：PWA 添加到主屏幕（多设备场景唯一不折腾的方案）

工程里已经把 PWA 需要的都配好了：

- `pwa/manifest.webmanifest` — 应用名、主题色、独立窗口模式
- `pwa/sw.js` — Service Worker，首屏缓存后离线可用
- `pwa/icon-{180,192,512}.png` — 主屏幕图标（180 是 iOS 专用尺寸）
- `index.html` 的 `<head>` 里已有 `apple-mobile-web-app-capable`、`apple-touch-icon`、`manifest` 引用
- `.github/workflows/pages.yml` — 推到 main 就自动构建并发布到 GitHub Pages

**操作（每台手机各做一次，2 分钟）**

1. 推到 GitHub：`git add -A && git commit -m "pwa" && git push origin main`
2. 仓库 Settings → Pages → Source 选 **GitHub Actions**（私有仓库开 Pages 需要 Pro）
3. 等 Actions 里的 **Deploy PWA** 跑完，拿到 `https://<用户名>.github.io/quiz-app/`
4. iPhone 用 **Safari**（必须 Safari，Chrome 不行）打开这个地址
5. 点底部「分享」→ **添加到主屏幕** → 命名「刷题」→ 添加
6. 桌面上出现独立图标，点开是全屏无地址栏的应用，断网也能用

**多台手机**：把这个网址发给任何一台 iPhone/Android，各自重复第 4–5 步即可。不限台数、不过期、不用电脑、不用 Apple ID。

**限制**

- 首次打开要联网（之后有 Service Worker 缓存，可离线）
- 数据存在 Safari 的本地存储里。iOS 的 ITP 会清理「长期不访问」站点的可写存储，经常用就没问题；重要的题库建议在设置页定期导出备份
- 没有原生能力（推送、后台、文件系统深度访问）——本项目用不到

**不想用 GitHub Pages** 也行，`dist/` 目录是纯静态站点，丢到 Vercel / Netlify / Cloudflare Pages / 自己的服务器 / 甚至局域网 HTTP 服务都一样。

### 一定要原生 App 外壳：用 SideStore 把续签变成自动

原生壳的价值在于图标更「真」、能和 Android 版共用一套代码路径。如果就是要装原生版又不想每 7 天连电脑：

1. 电脑装 [AltServer](https://altstore.io/)（Windows 版需要 iTunes 和 iCloud）
2. 手机连电脑，用 AltServer 把 **SideStore** 装到手机上（这一步用免费 Apple ID）
3. SideStore 首次启动需要导入一个「配对文件」（电脑上生成），之后**不再需要电脑**
4. 在手机上的 SideStore 里安装 `QuizApp-unsigned.ipa`，它会自己每 7 天续签
5. 每台手机重复 1–4 步

代价：每台设备首次要连一次电脑，且 iOS 16+ 的开发者模式、信任证书这些步骤一样不少。

---

## 版本号维护

iOS 版本号在 `ios/project.yml` 的 `settings.base` 里：

```yaml
MARKETING_VERSION: "1.6"      # 显示版本，对应 Android versionName
CURRENT_PROJECT_VERSION: "7"  # 构建号，对应 Android versionCode
```

改完提交即可，CI 会用新值。设置页底部显示的「版本 x.y (z)」就是这两个值，
和 Android 版同一套口径。

---

## 排错

| 现象 | 原因 / 处理 |
| --- | --- |
| CI 报 `xcodegen: command not found` | `brew install xcodegen` 那步失败，重跑；或改用 `mint run yonaskolb/XcodeGen` |
| 归档报 `No signing certificate "iOS Development" found` | 未签名模式漏了 `CODE_SIGNING_ALLOWED=NO`，检查 workflow |
| 装好后打开白屏 | 先看 Console.app 日志；多数是 `www/index.html` 没进 Bundle，检查 `xcodegen generate` 后工程里有没有 `www` 蓝色文件夹引用 |
| 数据每次更新都丢 | 说明走了 `file://` 兜底分支，检查 `LocalHTTPServer` 是否启动失败（端口被占极少见，重装即可） |
| 导入题库点不动 | iOS 需要真机测试，模拟器上 `<input type="file">` 行为不同 |
| 图标没生效 | `Assets.xcassets/AppIcon.appiconset/icon-1024.png` 必须是 1024×1024 且**无 alpha 通道**，用 `python ios/scripts/make-icon.py` 重新生成 |

---

## 需要 Apple 账号吗

- 只想自己用：**不需要付费账号**。免费 Apple ID 走 Sideloadly 签名，7 天续一次。
- 想长期稳定 / 给多台设备装 / 上架：需要付费开发者账号（$99/年）。
- 上架 App Store 还有额外要求（隐私清单、审核），这个壳只做本地 WebView，不联网、不采集数据，审核面很窄。
