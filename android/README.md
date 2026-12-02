# 刷题 · Android APK

把 `E:\agent\workforce\quiz-app\` 的网页版刷题应用，用 WebView 壳打包成独立 Android 应用。

## 交付物

| 文件 | 大小 | 说明 |
| --- | --- | --- |
| `quiz-app-release.apk` | 2,241,353 B | 推荐安装。无 debuggable 标记，资源已优化 |
| `quiz-app-debug.apk` | 2,844,389 B | 调试版，保留调试符号，可连 adb 调试 |
| `*.apk.sha256` | — | 对应 APK 的 SHA256 校验值 |

两个包都已完成 `apksigner` V2 签名校验和 `zipalign -c 4` 对齐校验，可直接侧载安装。

## 安装

1. 把 `quiz-app-release.apk` 传到手机（微信文件传输 / USB / 网盘均可）。
2. 手机上点开 APK，允许「安装未知来源应用」。
3. 安装后桌面图标名称为 **刷题**。

要求：Android 8.0（API 26）及以上。

## 应用信息

- 包名：`com.zyyjxy.quiz`
- 版本：2.4（versionCode 15）
- 最低系统：Android 8.0（API 26）
- 目标系统：Android 16（API 37）
- 签名：Android Debug 证书（CN=Android Debug，RSA 2048）
- 权限：无。应用不联网、不申请任何运行时权限；导入题库走系统文件选择器（SAF），由用户逐个授权文件，不需要存储权限

> 因为用的是 debug 证书，后续若要上架应用商店或用正式证书覆盖安装，需要重新签名并卸载旧版。

### 版本号规则

`versionCode` 每发一版必须递增，否则部分手机安装器会把它当成「同版本重复安装」而拒绝覆盖，或提示装了两个应用。

改版本号只需动 `app/build.gradle`：

```gradle
versionCode 15       // 整数，只能增不能减
versionName '2.4'    // 给人看的字符串
```

装好之后可以在**设置页底部**看到「版本 2.4 (15)」—— 这行由 `MainActivity` 通过 `addJavascriptInterface` 注入的 `window.QuizApp.version()` 提供，网页版（浏览器直开）没有这个对象，所以不显示。

## 数据存放

练习记录、错题本、练习历史、题库设置全部存在 WebView 的 `localStorage` 里，origin 为 `https://quiz.local`。

- 卸载应用会清空全部数据。
- 系统「清除数据」也会清空。
- 升级安装（同签名）会保留数据。

APK 内的 WebView 与网页版是同一套代码，但 **localStorage 不同源，两边数据不互通**：
- 网页版（`http://127.0.0.1:8848` 或 `file://`）的数据留在浏览器里；
- APK 里的数据留在应用沙箱里。

题库本身不落 localStorage，每次启动从 APK 内的 `assets/index.html`（内联的题库数据）读进内存，所以换题库只需重新打包。

## 内置题库

| id | 名称 | 题量 | 题型分布 | 案例 |
| --- | --- | --- | --- | --- |
| `builtin` | 2026.10-11业务练兵 | 1000 | 单选 500 · 多选 250 · 判断 250 | 无 |
| `builtin-zjsft` | 行政执法资格题库 | 3689 | 单选 1321 · 多选 858 · 判断 1510 | 439 个案例 / 1752 小题 |

两个都是内置题库，不可删除。默认只勾选第一个；在设置页「题库」区勾上第二个后，练习范围变成两者合并（共 4689 题），首页四张卡片的进度数字会同步变成合并后的总数。

`bank.js` 通过 `window.BUILTIN_BANKS` 暴露题库数组，同时保留 `window.QUESTION_BANK` 指向第一个题库，兼容旧调用。生成脚本是 `E:\agent\workforce\_work\build-banks.py`。

全部 5441 道题（1000 + 3689 + 1752）都带解析，无空解析。

## 案例题与套题模考

### 案例题

`builtin-zjsft` 额外带 439 个案例，每个案例 3–4 道小题（共 1752 道）。案例小题**不混进**普通抽题池，由 `Store.activeCases()` 单独返回。

首页「案例题」卡片按**案例个数**抽题（1–20 个），答题页在题干上方渲染可折叠的「案例材料」块，标注当前是该案例的第几小题。一个案例下所有小题都答对过，才算这个案例「已掌握」，抽题时优先级最低。

### 套题模考

首页「套题模考」卡片进入独立的选择页，两种方式：

- **内置套卷**「行政执法资格模拟卷」：判断 28 + 单选 28 + 多选 24 + 案例 5（展开成 20 小题）= 100 题，**限时 60 分钟**。
- **自定义套卷**：选题库、配判断/单选/多选/案例数量、设限时（0 = 不限时，默认 60 分钟）。

题目按「判断 → 单选 → 多选 → 案例」顺序拼接，题号连续。交卷后结果页除正确率外，还按题型分段给成绩（`判断 x/28 · 单选 x/28 · 多选 x/24 · 案例 x/20　总分 N 分`）。

### 倒计时

模考模式是**倒计时**：计时器从 `limit` 往 0 走，剩余不足 5 分钟转橙色，归零变红并**自动交卷**（不弹确认）。普通练习与不限时套卷仍是从 0 往上累计。

断点续做会连 `paper` 信息（含限时）一起存下，首页提示条显示「剩余 mm:ss」而不是「用时」。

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
        ├── assets/                    单个 index.html（CSS/JS/题库全部内联且混淆）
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

APK 里的 `assets/index.html` 是由 `_dist/build-dist.js` 生成的**单文件**：CSS 内联、JS 混淆后内联、题库 base64 后内联。改了源文件后：

```
cd E:\agent\workforce\quiz-app\_dist
node build-dist.js --out=dist/刷题.html
copy E:\agent\workforce\quiz-app\dist\刷题.html E:\agent\workforce\quiz-app\android\app\src\main\assets\index.html
cd E:\agent\workforce\quiz-app\android
build.bat
```

**不要**把 `quiz-app\` 下的 `app.js` / `store.js` / `style.css` / `bank.js` 直接拷进 assets —— 那样打进 APK 的是未混淆的明文源码，解压 APK 就能看到全部逻辑。

### 源码保护

`_dist/build-dist.js` 做三件事：

1. **压缩**：terser 把 `store.js` + `app.js` 合成一份并压缩（48 KB → 26 KB）。
2. **混淆**：javascript-obfuscator 把变量名换成十六进制、字符串拆开塞进数组再 base64 编码、数组轮转打乱（26 KB → 70 KB）。
3. **内联**：CSS 压掉注释空白（24.6 KB → 18.5 KB），题库 base64 编码，全部塞进一个 HTML。

产物里 `function renderQuiz` / `function pickQuestions` / `quiz.banks.v2` 这类关键字符串的命中数都是 0。

**没开更强的混淆**是权衡：`controlFlowFlattening` 会让代码慢 3–5 倍，手机上答题会卡；`deadCodeInjection` 会让体积翻倍。当前配置在保护和性能之间取平衡。

前端代码没法真正保密——浏览器必须能执行它。混淆只是把「右键看源码 5 分钟读懂」抬到「挂反混淆工具几小时还不一定理清」。要真正守住逻辑，只能把题库和判题放服务端。

## 本轮改动（2.4：收藏全量 / 题型自适应 / 套卷可保存 / 题库更正）

| 项 | 说明 |
| --- | --- |
| 我的收藏全量 | 与错题本一致，默认一次做完，不再受首页「题目数量」限制；进入收藏模式时题量滑块自动换成「一次做完 N 题」提示 |
| 错题本 / 收藏只算勾选题库 | 首页两张卡片的计数只统计当前勾选的题库，未勾选题库的错题与收藏不计入，卡片文案会注明「其他题库 N 道未计入」 |
| 空题型自动隐藏 | 练习模式卡片按当前勾选题库的真实题型渲染，没有该题型就隐藏（例如只勾「2026.10-11业务练兵」时不会出现案例题）；当前选中的题型变空时自动回退到可用题型 |
| 自定义套卷可保存 | 套题页新增「我的套卷」区。配好题型题量与限时后点「保存这套」，起名后存入 `localStorage['quiz.papers.v2']`（最多 40 套），点卡片即可按原配比再考，右上角 ✕ 删除 |
| 题库更正 | 单选 s163（失业保险费，选项改 1.5%/1.2%/0.8%/0.5%，答案 D）、单选 s057（党费比例，选项改 0.5%/1%/1.5%/2%，答案 B）、判断 j215（国有企业必须设总会计师，答案改「正确」）；三题解析同步重写，s447、j116 复核与新答案一致 |

## 更早的改动（案例题 + 套题模考 + 限时）

| 项 | 说明 |
| --- | --- |
| 案例题模块 | 439 个案例 / 1752 小题，答题页顶部可折叠的「案例材料」块，卡片按案例个数抽题 |
| 套题模考模块 | 独立选择页，内置「行政执法资格模拟卷」100 题；也可自选题库与各题型题量 |
| 限时倒计时 | 内置卷默认 60 分钟；自定义可设任意分钟（0 = 不限时）。剩余 5 分钟转橙，归零自动交卷 |
| 案例解析 | 1752 条全部补写，长度 53–136 字，中位 93 字 |
| 结果页分段 | 套题交卷后按题型给分段成绩与总分，并注明「限时 N 分钟 · 用时」或「时间到自动交卷」 |

## 上一轮改动（真机反馈修复）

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
