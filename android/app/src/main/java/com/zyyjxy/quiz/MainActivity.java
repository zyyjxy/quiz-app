package com.zyyjxy.quiz;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;

public class MainActivity extends Activity {

    private static final String HOST = "quiz.local";
    private static final String BASE_URL = "https://" + HOST + "/";

    /**
     * 返回键交给页面自己处理：先关答题卡，再退回上一级界面；返回 "exit" 时由原生退出。
     * 注意 app.js 里答题卡抽屉的开合类是 "show"（openSheet 加、closeSheet 去）。
     */
    private static final String BACK_JS =
            "(function(){" +
            "  var sheet=document.querySelector('#sheet');" +
            "  if(sheet&&sheet.classList.contains('show')){var c=document.querySelector('#btn-sheet-close');if(c){c.click();return 'handled';}}" +
            "  var a=document.querySelector('.screen.active');" +
            "  if(!a) return 'exit';" +
            "  if(a.id==='screen-home') return 'exit';" +
            "  if(a.id==='screen-quiz'){var q=document.querySelector('#btn-quit');if(q){q.click();return 'handled';}return 'exit';}" +
            "  if(a.id==='screen-result'){var h=document.querySelector('#btn-result-back');if(h){h.click();return 'handled';}return 'exit';}" +
            "  if(a.id==='screen-settings'){var b=document.querySelector('#btn-settings-back');if(b){b.click();return 'handled';}return 'exit';}" +
            "  if(a.id==='screen-paper'){var p=document.querySelector('#btn-paper-back');if(p){p.click();return 'handled';}return 'exit';}" +
            "  return 'exit';" +
            "})()";

    private static final int REQ_FILE = 1001;

    private WebView web;
    private ValueCallback<Uri[]> filePathCallback;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window win = getWindow();
        win.setStatusBarColor(Color.parseColor("#3b7ef0"));
        win.setNavigationBarColor(Color.WHITE);

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#f4f5f7"));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        // 导入题库要走系统文件选择器，必须允许读取 content:// 授权文件
        s.setAllowContentAccess(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setTextZoom(100);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setMediaPlaybackRequiresUserGesture(true);

        // 把版本号暴露给网页，设置页底部显示，方便确认手机上装的是哪一版
        web.addJavascriptInterface(new VersionBridge(), "QuizApp");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request == null || request.getUrl() == null) return null;
                if (HOST.equals(request.getUrl().getHost())) {
                    return asset(request.getUrl().getPath());
                }
                return null;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                injectSafeTop(view);
                // 有些机型 onPageFinished 时 DOM 还没完全就绪，稍后再注入一次兜底
                view.postDelayed(new Runnable() {
                    @Override
                    public void run() {
                        injectSafeTop(view);
                    }
                }, 400);
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton("好", (d, w) -> result.confirm())
                        .setOnCancelListener(d -> result.confirm())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton("确定", (d, w) -> result.confirm())
                        .setNegativeButton("取消", (d, w) -> result.cancel())
                        .setOnCancelListener(d -> result.cancel())
                        .show();
                return true;
            }

            /**
             * 网页里点了 <input type="file">：WebView 不会自己弹选择器，必须由宿主接管。
             */
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;

                Intent intent = null;
                try {
                    if (params != null) intent = params.createIntent();
                } catch (Exception ignored) {
                    // 个别 ROM 对 createIntent() 的参数组合会抛异常，退回通用选择器
                }
                if (intent == null) {
                    intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType("*/*");
                }
                try {
                    startActivityForResult(intent, REQ_FILE);
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        setContentView(web);
        web.loadUrl(BASE_URL + "index.html");
    }

    /**
     * WebView 里 env(safe-area-inset-top) 在绝大多数安卓机上是 0，
     * 导致顶部工具条（✕ / 计时 / 答题卡）被系统状态栏压住。
     * 这里把状态栏高度写进 CSS 变量 --safe-top，样式里已有 padding-top: var(--safe-top)。
     */
    private void applySafeTop(int px) {
        if (web == null) return;
        String value = px + "px";
        web.evaluateJavascript(
                "(function(){try{document.documentElement.style.setProperty('--safe-top','" + value + "');}catch(e){}})();",
                null);
    }

    private void injectSafeTop(WebView view) {
        float density = getResources().getDisplayMetrics().density;
        if (density <= 0) density = 1f;

        // 1) 状态栏高度（物理像素）。status_bar_height 是系统自己用的资源，通常准确；
        //    个别 ROM 会给垃圾值，超过 40dp 就按 24dp 兜底。
        int sb = 0;
        try {
            int id = getResources().getIdentifier("status_bar_height", "dimen", "android");
            if (id > 0) sb = getResources().getDimensionPixelSize(id);
        } catch (Exception ignored) {
            sb = 0;
        }
        if (sb <= 0 || sb > Math.round(40 * density)) sb = Math.round(24 * density);

        // 2) 自适应：看 WebView 顶边在屏幕上的真实位置。
        //    - edge-to-edge（顶边贴着屏幕顶，y≈0）：需要补满状态栏高度
        //    - 系统已经让开状态栏（顶边 y≈状态栏高度）：不用再补
        //    只补差额，避免出现双倍空白。
        int webTop = 0;
        try {
            int[] loc = new int[2];
            view.getLocationOnScreen(loc);
            webTop = Math.max(0, loc[1]);
        } catch (Exception ignored) {
            webTop = 0;
        }

        // 3) 关键：WebView 里 CSS 的 1px 是逻辑像素（= dp），不是物理像素。
        //    物理像素必须除以 density 再交给 CSS，否则 24dp 会被放大成 72dp。
        int cssPx = Math.round(Math.max(0, sb - webTop) / density);
        applySafeTop(cssPx);
    }

    /** 把 https://quiz.local/xxx 映射到 APK 内的 assets/xxx。 */
    private WebResourceResponse asset(String path) {
        String name;
        if (path == null || path.isEmpty() || "/".equals(path)) {
            name = "index.html";
        } else {
            name = path.startsWith("/") ? path.substring(1) : path;
        }
        int q = name.indexOf('?');
        if (q >= 0) name = name.substring(0, q);
        try {
            InputStream in = getAssets().open(name);
            return new WebResourceResponse(mime(name), "utf-8", in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8",
                    new ByteArrayInputStream(("not found: " + name).getBytes()));
        }
    }

    private static String mime(String name) {
        String n = name.toLowerCase();
        if (n.endsWith(".html") || n.endsWith(".htm")) return "text/html";
        if (n.endsWith(".css")) return "text/css";
        if (n.endsWith(".js") || n.endsWith(".mjs")) return "application/javascript";
        if (n.endsWith(".json")) return "application/json";
        if (n.endsWith(".png")) return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg")) return "image/jpeg";
        if (n.endsWith(".svg")) return "image/svg+xml";
        if (n.endsWith(".webp")) return "image/webp";
        if (n.endsWith(".woff2")) return "font/woff2";
        if (n.endsWith(".ttf")) return "font/ttf";
        return "application/octet-stream";
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (web == null) {
            finish();
            return;
        }
        web.evaluateJavascript(BACK_JS, value -> {
            if (value == null || value.contains("exit")) {
                finish();
            }
        });
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE) {
            if (filePathCallback == null) {
                super.onActivityResult(requestCode, resultCode, data);
                return;
            }
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int n = data.getClipData().getItemCount();
                    result = new Uri[n];
                    for (int i = 0; i < n; i++) {
                        result[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    result = new Uri[]{data.getData()};
                }
            }
            filePathCallback.onReceiveValue(result);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** 只暴露一个只读的版本号方法，不开放任何文件或系统能力。 */
    public static class VersionBridge {
        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ")";
        }
    }
}
