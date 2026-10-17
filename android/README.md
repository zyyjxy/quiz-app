# 刷题 · Android APK

把 `E:\agent\workforce\quiz-app\` 的网页版刷题应用，用 WebView 壳打包成独立 Android 应用。

## 交付物

| 文件 | 大小 | 说明 |
| --- | --- | --- |
| `quiz-app-release.apk` | 见 `dir` 输出 | 推荐安装。无 debuggable 标记，资源已优化 |
| `quiz-app-debug.apk` | 见 `dir` 输出 | 调试版，保留调试符号，可连 adb 调试 |
| `*.apk.sha256` | — | 对应 APK 的 SHA256 校验值 |

两个包都已完成 `apksigner` V2 签名校验和 `zipalign -c 4` 对齐校验，可直接侧载安装。

## 安装

1. 把 `quiz-app-release.apk` 传到手机（微信文件传输 / USB / 网盘均可）。
2. 手机上点开 APK，允许「安装未知来源应用」。
3. 安装后桌面图标名称为 **刷题**。

要求：Android 8.0（API 26）及以上。

## 应用信息

- 包名：`com.zyyjxy.quiz`
- 版本：1.0（versionCode 1）
- 最低系统：Android 8.0（API 26）
- 目标系统：Android 16（API 37）
- 签名：Android Debug 证书（CN=Android Debug，RSA 2048）
- 权限：无。应用不联网、不申请任何运行时权限；导入题库走系统文件选择器（SAF），由用户逐个授权文件，不需要存储权限

> 因为用的是 debug 证书，后续若要上架应用商店或用正式证书覆盖安装，需要重新签名并卸载旧版。

## 数据存放

练习记录、错题本、练习历史、题库设置全部存在 WebView 的 `localStorage` 里，origin 为 `https://quiz.local`。

- 卸载应用会清空全部数据。
- 系统「清除数据」也会清空。
- 升级安装（同签名）会保留数据。

APK 内的 WebView 与网页版是同一套代码，但 **localStorage 不同源，两边数据不互通**：
- 网页版（`http://127.0.0.1:8848` 或 `file://`）的数据留在浏览器里；
- APK 里的数据留在应用沙箱里。

题库本身（1000 题）不落 localStorage，每次启动从 `assets/bank.js` 读进内存，所以换题库只需重新打包。

## 工程结构

```
android/
├── build.bat                          一键构建（debug + release）
├── settings.gradle
├── build.gradle                       AGP 9.1.1
├── gradle.properties                  含 Windows 中文用户名规避参数
├── local.properties                   sdk.dir
├── gradlew / gradlew.bat / gradle/    Gradle 9.3.1 wrapper
└── app/
    ├── build.gradle                   namespace com.zyyjxy.quiz
    └── src/main/
        ├── AndroidManifest.xml        单 Activity，无权限
        ├── assets/                    网页版 5 个文件（index.html / style.css / app.js / store.js / bank.js）
        ├── java/com/zyyjxy/quiz/
        │   └── MainActivity.java      WebView + assets 拦截 + 返回键处理
        └── res/
            ├── values/                strings / colors / themes
            ├── drawable/              图标前景（对勾）
            └── mipmap-anydpi-v26/     自适应图标
```

## 技术实现

### assets 映射

`MainActivity` 用 `WebViewClient.shouldInterceptRequest` 把 `https://quiz.local/*` 的请求映射到 APK 内的 `assets/*`，按扩展名给 MIME 类型。用自定义 https 域名而不是 `file://`，是为了让 `localStorage` 有稳定的 origin，且能绕过 `file://` 下的同源限制。

### localStorage

`setDomStorageEnabled(true)` + `setDatabaseEnabled(true)`。`setAllowFileAccess(false)`（不读 `file://`），`setAllowContentAccess(true)` —— 导入题库需要 WebView 读取用户通过系统文件选择器授权的 `content://` 文件。

### 导入题库（文件选择器）

`<input type="file">` 在 WebView 里不会自己弹选择器，必须由宿主接管。`MainActivity` 实现了 `WebChromeClient.onShowFileChooser`：

1. 优先用 `FileChooserParams.createIntent()`（会带上 `<input accept>` 的类型限制）；
2. 抛异常则退回 `ACTION_GET_CONTENT` + `CATEGORY_OPENABLE` + `*/*`；
3. `startActivityForResult(intent, REQ_FILE)`，`onActivityResult` 里把 `getClipData()`（多选）或 `getData()`（单选）的 Uri 数组回传给 `ValueCallback<Uri[]>`。

因为走的是 SAF，应用不需要 `READ_EXTERNAL_STORAGE` 权限。

### 返回键

`onBackPressed()` 里执行一段 JS，按当前界面决定行为：

1. 答题卡抽屉开着 → 关抽屉
2. 答题页 → 触发 `#btn-quit`（弹出「放弃本次练习」确认）
3. 结果页 → 触发 `#btn-result-back`
4. 设置页 → 触发 `#btn-settings-back`
5. 首页 → JS 返回 `"exit"`，原生 `finish()` 退出

manifest 里设了 `android:enableOnBackInvokedCallback="false"`，保证 Android 13+ 仍走旧的 `onBackPressed` 回调。

### 原生对话框

网页里的 `confirm()` / `alert()` 通过 `WebChromeClient.onJsConfirm` / `onJsAlert` 映射成原生 `AlertDialog`，否则 WebView 默认直接返回 false，会导致「放弃练习」点不动。

### 兼容性处理

CSS 里 `gap`（flex 布局）、`inset`、`aspect-ratio` 属于较新的特性。为老 WebView 做了 fallback：

- `inset: 0` 前补了 `top/right/bottom/left: 0`
- `.sheet-grid button` 加 `min-height: 38px`，`aspect-ratio` 失效时按钮仍可用

JS 侧没有使用 optional chaining、nullish coalescing、`replaceAll`、`structuredClone`、`globalThis` 等新语法，Android 8 的 WebView 也能解析。

## 重新构建

```
cd E:\agent\workforce\quiz-app\android
build.bat
```

`build.bat` 会设置好全部环境变量（JDK 21、Android SDK、Gradle 缓存目录、TEMP 重定向），依次执行 `assembleDebug` 和 `assembleRelease`，最后把产物复制到工程根目录。

### 环境变量说明

脚本里写死了这台机器的路径：

```
JAVA_HOME          = E:\agent\workforce\_tools\jdk-21
ANDROID_HOME       = E:\agent\workforce\_tools\android-sdk
ANDROID_USER_HOME  = E:\agent\workforce\_tools\android-home
GRADLE_USER_HOME   = E:\agent\workforce\_tools\gradle-home
TEMP / TMP         = E:\agent\workforce\_tools\tmp
```

同时清空了 `ANDROID_SDK_ROOT`、`ANDROID_PREFS_ROOT`、`ANDROID_SDK_HOME`、`ANDROID_AVD_HOME`。

**为什么要重定向 TEMP 和 user.home**：这台机器的 Windows 账户名是中文「远」，JVM 用 ANSI 代码页解码后得到损坏路径 `C:\Users\Զ`，该目录不存在，AGP 的 AIDL 编译等需要写临时文件的任务会报「拒绝访问」。把 `java.io.tmpdir` 和 `user.home` 指到纯 ASCII 目录后解决。

### 更新网页内容

改了 `E:\agent\workforce\quiz-app\` 里的文件后，要先同步到 assets 再构建：

```
copy E:\agent\workforce\quiz-app\*.html android\app\src\main\assets\
copy E:\agent\workforce\quiz-app\*.css  android\app\src\main\assets\
copy E:\agent\workforce\quiz-app\*.js   android\app\src\main\assets\
build.bat
```

## 本轮改动（真机反馈修复）

针对首版真机试用提出的 7 条问题：

| # | 问题 | 处理 |
| --- | --- | --- |
| 1 | 滑动方向反了 | 改为**左滑下一题、右滑上一题**（`bindSwipe()` 的 touchend 分支互换），设置页文案同步 |
| 2 | 手机上导入题库点了没反应 | 补上 `onShowFileChooser` + `onActivityResult`，并把 `setAllowContentAccess` 改为 `true` |
| 3 | 练习历史点不进去 | 历史记录里新增 `items`（每题所属题库、题号、我的答案）；`renderHistory()` 每行可点击 → `showHistoryDetail()` 复用结果页渲染完整解析；题目已不在题库时提示「N 题已不在当前题库中」 |
| 4 | 结果页不需要三个按钮 | 删掉「再练一遍 / 只练错题 / 返回首页」，改为左上角一个 `‹` 返回图标；从练习进入回首页、从历史进入回设置页 |
| 5 | 自动跳题停顿太久 | `autoNextDelay` 350ms → **120ms**；旧版本存下的 350 会在读取时自动归一到新默认 |
| 6 | 横屏两侧大片灰白 | 新增 `@media (orientation: landscape) and (min-width: 600px)`：主容器 `max-width` 480 → 940px，首页卡片 2 列 → **4 列**，各页左右内边距加大，结果页头部压缩 |
| 7 | 桌面名称 | `app_name` 改为 **刷题** |

## 已知限制

- **没有真机验证过**。构建环境没有连接 Android 设备或模拟器，交付前只做了静态校验：APK 结构、签名、对齐、assets 内容与网页版逐字节比对一致。首次安装后建议先跑一遍完整流程（选模式 → 答题 → 交卷 → 看解析 → 进设置页）。
- 打包进 APK 的网页文件与 `E:\agent\workforce\quiz-app\` 的源文件是两份拷贝，改代码需要手动同步。
- 签名用的是 debug 证书，同一台机器以外的环境重新构建会产生不同的签名，无法覆盖安装。
