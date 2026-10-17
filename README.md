# 刷题

一个参考「粉笔」交互设计的轻量刷题应用。纯前端实现（HTML + CSS + 原生 JS，无框架、无构建步骤），可直接用浏览器打开，也可以打包成 Android APK 安装到手机。

内置 20 道示例题（单选 8 / 多选 6 / 判断 6），支持导入自己的题库。

## 功能

**练习模式**

- 单选、多选、判断、随机四种模式
- 题量 1–100 自定义，滑块 + 数字输入 + 快捷按钮
- 抽题优先级：没做过的题 → 做过但没答对过的题 → 已答对过的题；全部答对后回归随机
- 模式卡片右上角实时显示「已答对 / 总数」

**答题**

- 选中答案自动跳下一题（可关闭），多选需点「确定」
- 左右滑动切题（左滑下一题、右滑上一题），也可用底部按钮或键盘 ← →
- 答题卡抽屉：九宫格定位、已答/未答统计、一键交卷
- 计时器，记录本次用时

**结果与解析**

- 逐题显示对错、正确答案、你的答案、完整解析
- 错选项红色高亮、正确项绿色高亮
- 交卷后错题自动收录进错题本

**错题本**

- 单独模式专项重练，答对后自动移出
- 题目按「题库 + 题号」去重

**题库管理**

- 支持多题库，勾选参与练习的范围
- 导入 JSON / CSV，字段兼容中英文键名
- 内置题库常驻内存不占 localStorage，可删除自建题库

**数据与统计**

- 总正确率 + 各题型正确率（按题目累计）
- 累计做题用时
- 练习历史：可点进任意一次记录，回看当轮全部题目与解析，支持单条删除/清空

**其他**

- 断点续做：中途退出会提示恢复上次进度
- 横屏自适应
- 全部数据存本地 `localStorage`，不联网、不上传

## 快速开始

### 网页版

直接双击 `index.html` 即可，或者起一个本地服务器：

```bash
python -m http.server 8848
# 打开 http://127.0.0.1:8848
```

Windows 下也可以双击 `start.bat`，它会自动起服务器并打开浏览器。

> `file://` 直接打开和 `http://` 打开是不同源，两边的 localStorage 不互通，选一种用就行。

### Android APK

`android/` 下是 WebView 壳工程，已构建好的安装包见 Releases。

- 包名：`com.zyyjxy.quiz`
- 最低系统：Android 8.0（API 26）
- 目标系统：Android 16（API 37）
- 权限：无。不联网、不申请存储权限（导入题库走系统文件选择器）

## 题库格式

`bank.js` 里把题目挂到 `window.QUESTION_BANK`：

```js
window.QUESTION_BANK = [
  {
    id: 's001',
    type: 'single',                 // 'single' | 'multiple' | 'judge'
    stem: '我国现行宪法是哪一年通过的？',
    options: [
      { key: 'A', text: '1954 年' },
      { key: 'B', text: '1978 年' },
      { key: 'C', text: '1982 年' },
      { key: 'D', text: '2018 年' }
    ],
    answer: ['C'],                  // 多选按字母序，如 ['A','B','D']
    analysis: '……',
    tag: '宪法'                     // 可选
  }
];
```

判断题固定 `A` = 正确、`B` = 错误。

### 导入格式

设置页的「导入题库」支持 JSON 和 CSV，字段兼容中文键名：

| 中文字段 | 英文字段 | 说明 |
| --- | --- | --- |
| 题干 / 题目 | `stem` | 必填 |
| 选项 | `options` | 支持 `[{key,text}]`、`["A.xx","B.xx"]`、`{"A":"xx"}` |
| 答案 / 正确答案 | `answer` | 支持 `"B"`、`"A,B"`、`"AB"`、`"正确"`、`"√"` 等写法 |
| 解析 | `analysis` | 选填 |
| 题型 / 类型 | `type` | 选填，不填按答案个数推断 |

JSON 可以是题目数组，也可以是 `{ name, questions }` 形式给题库命名。

## 目录结构

```
quiz-app/
├── index.html          三个界面（首页 / 答题 / 结果）+ 设置页 + 答题卡抽屉
├── style.css           全部样式，含横屏 media query 与老 WebView fallback
├── app.js              状态机、抽题、答题、结果渲染、设置页
├── store.js            数据层：localStorage 封装、题库管理、统计、历史
├── bank.js             内置题库（20 道示例题）
├── start.bat           Windows 一键起本地服务器
├── LICENSE
└── android/            WebView 壳工程
    ├── build.bat       一键构建 debug + release
    ├── sha256.ps1      构建后生成校验文件
    ├── README.md       Android 侧的详细说明
    └── app/src/main/
        ├── assets/     前端 5 个文件的拷贝
        ├── java/       MainActivity（WebView + assets 映射 + 文件选择器）
        └── res/        图标与主题
```

## 构建 Android APK

需要 JDK 17+、Android SDK（platform 37 / build-tools 36+）。环境变量和路径在 `build.bat` 里配置。

```bash
cd android
build.bat
```

产物会复制到 `android/` 根目录：`quiz-app-debug.apk` 和 `quiz-app-release.apk`，同时生成 `.sha256` 校验文件。

改了 `quiz-app/` 里的前端文件后，要先同步到 `android/app/src/main/assets/` 再构建。

## 技术说明

- **无框架**：原生 DOM 操作，没有 React/Vue，也没有打包步骤。`node --check` 就能验语法。
- **localStorage 分层**：所有键带 `.v2` 后缀，方便未来做数据迁移。
- **内置题库不落盘**：1000 题的 JSON 约 800KB，塞进 localStorage 会顶到配额上限。改成每次从 `bank.js` 读进内存，localStorage 只存用户自己导入的题库。
- **孤儿数据清理**：题库更新后，旧的 `seen`/`correct`/`wrong` 记录会指向不存在的题目。`pruneOrphans()` 在每次加载时清一遍，避免「错题本显示 N 条却点不进去」。
- **WebView assets 映射**：`shouldInterceptRequest` 把 `https://quiz.local/*` 映射到 APK 内的 `assets/*`。用自定义 https 域名而不是 `file://`，是为了让 localStorage 有稳定的 origin。
- **导入题库**：`<input type="file">` 在 WebView 里默认不弹选择器，必须宿主实现 `onShowFileChooser`，再通过 `onActivityResult` 把 Uri 回传给 `ValueCallback`。

## License

[MIT](LICENSE)
