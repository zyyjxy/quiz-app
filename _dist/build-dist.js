/*
 * 把 quiz-app 打包成单个可分发的 HTML 文件，并顺带产出可直接托管的 PWA 站点。
 *
 *   node build-dist.js            -> 题库 base64 编码（默认）
 *   node build-dist.js --plain    -> 题库以 JSON 明文内联
 *
 * 产物：
 *   dist/刷题.html              单文件，双击即用
 *   dist/index.html             同上内容，作为静态站点入口（GitHub Pages 等）
 *   dist/manifest.webmanifest   PWA 清单
 *   dist/sw.js                  Service Worker（离线缓存）
 *   dist/icon-{180,192,512}.png 主屏幕图标
 *
 * PWA 资源来自仓库里的 pwa/ 目录，这里只做拷贝，不重新生成。
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { minify } = require('terser');
const JavaScriptObfuscator = require('javascript-obfuscator');

const SRC = path.resolve(__dirname, '..');
const OUT_DIR = path.join(SRC, 'dist');
const outArg = process.argv.find(a => a.startsWith('--out='));
const OUT_FILE = outArg
  ? path.resolve(SRC, outArg.slice('--out='.length))
  : path.join(OUT_DIR, '刷题.html');
const ENCODE_BANK = !process.argv.includes('--plain');

function read(name) {
  return fs.readFileSync(path.join(SRC, name), 'utf8');
}

function kb(n) {
  return (n / 1024).toFixed(1) + ' KB';
}

async function main() {
  /* ---------- 1. 题库 ---------- */
  const bankSrc = read('bank.js');
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(bankSrc, ctx);
  const banks = ctx.window.BUILTIN_BANKS;
  if (!Array.isArray(banks) || !banks.length) throw new Error('BUILTIN_BANKS 读取失败');

  const totalQ = banks.reduce((n, b) => n + b.questions.length, 0);
  const bankJson = JSON.stringify(banks);
  console.log('题库: ' + banks.length + ' 个，共 ' + totalQ + ' 题，JSON ' + kb(bankJson.length));

  let bankCode;
  if (ENCODE_BANK) {
    const b64 = Buffer.from(bankJson, 'utf8').toString('base64');
    bankCode = 'window.BUILTIN_BANKS=JSON.parse(decodeURIComponent(escape(atob("' + b64 + '"))));'
      + 'window.QUESTION_BANK=window.BUILTIN_BANKS[0].questions;';
    console.log('题库编码: base64，长度 ' + kb(b64.length));
  } else {
    bankCode = 'window.BUILTIN_BANKS=' + bankJson + ';'
      + 'window.QUESTION_BANK=window.BUILTIN_BANKS[0].questions;';
  }

  /* ---------- 2. 逻辑代码：压缩 ---------- */
  const logic = read('store.js') + '\n;\n' + read('app.js');
  console.log('逻辑源码: ' + kb(logic.length));

  const min = await minify(logic, {
    compress: { passes: 2, drop_console: false },
    mangle: true,
    format: { comments: false }
  });
  if (!min.code) throw new Error('terser 压缩失败');
  console.log('terser 后: ' + kb(min.code.length));

  /* ---------- 3. 逻辑代码：混淆 ---------- */
  const obf = JavaScriptObfuscator.obfuscate(min.code, {
    compact: true,
    target: 'browser',
    identifierNamesGenerator: 'hexadecimal',
    renameGlobals: false,
    renameProperties: false,
    selfDefending: false,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    stringArray: true,
    stringArrayThreshold: 0.75,
    stringArrayEncoding: ['base64'],
    stringArrayRotate: true,
    stringArrayShuffle: true,
    splitStrings: true,
    splitStringsChunkLength: 8,
    unicodeEscapeSequence: false,
    disableConsoleOutput: false
  });
  const obfCode = obf.getObfuscatedCode();
  console.log('混淆后: ' + kb(obfCode.length));

  /* ---------- 4. CSS ---------- */
  let css = read('style.css');
  const cssBefore = css.length;
  css = css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s*([{}:;,>])\s*/g, '$1')
    .replace(/;}/g, '}')
    .trim();
  console.log('CSS: ' + kb(cssBefore) + ' -> ' + kb(css.length));

  /* ---------- 5. 拼 HTML ---------- */
  let html = read('index.html');

  html = html.replace(/<link\s+rel="stylesheet"\s+href="style\.css"\s*\/?>/i, '<style>' + css + '</style>');

  const scriptBlock =
    '<script>' + bankCode + '</script>\n' +
    '<script>' + obfCode + '</script>';

  const beforeLen = html.length;
  html = html.replace(/<script\s+src="bank\.js"\s*><\/script>/i, scriptBlock);
  html = html.replace(/<script\s+src="store\.js"\s*><\/script>/i, '');
  html = html.replace(/<script\s+src="app\.js"\s*><\/script>/i, '');
  if (html.length === beforeLen) throw new Error('没能替换 <script src> 标签，index.html 结构可能变了');

  if (/<link[^>]+stylesheet/i.test(html)) throw new Error('style.css 没被内联');
  if (/<script[^>]+src=/i.test(html)) throw new Error('还有残留的外链 script');

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(OUT_FILE, html, 'utf8');

  console.log('');
  console.log('输出: ' + OUT_FILE);
  console.log('大小: ' + kb(Buffer.byteLength(html, 'utf8')));

  /* ---------- 5.1 PWA 站点产物 ---------- */
  const siteEntry = path.join(OUT_DIR, 'index.html');
  fs.copyFileSync(OUT_FILE, siteEntry);

  const PWA_SRC = path.join(SRC, 'pwa');
  const pwaFiles = [];
  if (fs.existsSync(PWA_SRC)) {
    for (const name of fs.readdirSync(PWA_SRC)) {
      const from = path.join(PWA_SRC, name);
      if (!fs.statSync(from).isFile()) continue;
      fs.copyFileSync(from, path.join(OUT_DIR, name));
      pwaFiles.push(name);
    }
  }
  console.log('站点入口: ' + siteEntry);
  console.log('PWA 资源: ' + (pwaFiles.length ? pwaFiles.join(', ') : '缺失（pwa/ 目录为空）'));

  /* ---------- 6. 自检 ---------- */
  const checks = [
    ['无外链 css', !/<link[^>]+stylesheet/i.test(html)],
    ['无外链 script', !/<script[^>]+src=/i.test(html)],
    ['含 BUILTIN_BANKS', html.includes('BUILTIN_BANKS')],
    ['无明文 bank.js 注释', !html.includes('生成脚本：_work/build-banks.py')],
    ['无明文函数名 renderQuiz', !html.includes('function renderQuiz')],
    ['无明文函数名 pickQuestions', !html.includes('function pickQuestions')],
    ['无明文 localStorage 键名常量', !html.includes("'quiz.banks.v2'")],
    ['含 PWA manifest 链接', html.includes('rel="manifest"')],
    ['含 apple-touch-icon', html.includes('rel="apple-touch-icon"')],
    ['含主屏幕全屏 meta', html.includes('apple-mobile-web-app-capable')]
  ];
  checks.forEach(([name, ok]) => console.log((ok ? '  OK   ' : '  FAIL ') + name));
  if (checks.some(([, ok]) => !ok)) process.exitCode = 1;
}

main().catch(e => {
  console.error('ERROR: ' + e.message);
  process.exit(1);
});
