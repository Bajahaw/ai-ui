package com.bajahaw.aichat;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Insets;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Message;
import android.provider.MediaStore;
import android.text.InputType;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.util.Locale;

public class MainActivity extends Activity {

    private static final String PREFS = "ai-ui";
    private static final String KEY_BASE_URL = "base_url";
    private static final int FILE_CHOOSER_REQUEST = 1001;

    private SharedPreferences prefs;
    private String baseUrl;

    private FrameLayout root;
    private WebView webView;
    private View setupView;
    private ValueCallback<Uri[]> filePathCallback;

    private float lastImeCss = 0f;
    private float reportedImeCss = -1f;

    @SuppressLint({"SetJavaScriptEnabled"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= 30) {
            // Let the content view receive the IME inset instead of the decor
            // consuming it; padding is applied in the insets listener below.
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }

        getWindow().setStatusBarColor(Color.parseColor("#19191a"));
        getWindow().setNavigationBarColor(Color.parseColor("#19191a"));

        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        baseUrl = prefs.getString(KEY_BASE_URL, null);

        requestMaxRefresh();

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#19191a"));

        webView = new RichWebView(this);
        ((RichWebView) webView).setOnImageCommitListener(this::handleImageCommit);
        webView.setBackgroundColor(Color.parseColor("#19191a"));
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);
        configureWebView();

        if (baseUrl != null && !baseUrl.isEmpty()) {
            webView.setVisibility(View.VISIBLE);
            loadBase();
        } else {
            webView.setVisibility(View.GONE);
            showSetup();
        }
    }

    // ----------------------------- setup -----------------------------

    private void showSetup() {
        if (setupView != null) return;

        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setPadding(dp(28), dp(28), dp(28), dp(28));
        box.setBackgroundColor(Color.parseColor("#19191a"));

        TextView title = new TextView(this);
        title.setText("AI UI");
        title.setTextColor(Color.WHITE);
        title.setTextSize(30f);
        title.setTypeface(null, android.graphics.Typeface.BOLD);
        title.setGravity(Gravity.CENTER);
        box.addView(title, wrap());

        TextView subtitle = new TextView(this);
        subtitle.setText("Enter your instance address");
        subtitle.setTextColor(Color.parseColor("#9AA0A6"));
        subtitle.setTextSize(15f);
        subtitle.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams subLp = wrap();
        subLp.topMargin = dp(8);
        box.addView(subtitle, subLp);

        final EditText input = new EditText(this);
        input.setSingleLine(true);
        input.setHint("https://aichat.example.com");
        input.setHintTextColor(Color.parseColor("#5F6368"));
        input.setTextColor(Color.WHITE);
        input.setInputType(InputType.TYPE_CLASS_TEXT
                | InputType.TYPE_TEXT_VARIATION_URI
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setImeOptions(EditorInfo.IME_ACTION_GO);
        LinearLayout.LayoutParams inputLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        inputLp.topMargin = dp(24);
        box.addView(input, inputLp);

        final TextView error = new TextView(this);
        error.setTextColor(Color.parseColor("#FF6B6B"));
        error.setTextSize(13f);
        error.setVisibility(View.GONE);
        LinearLayout.LayoutParams errorLp = wrap();
        errorLp.topMargin = dp(8);
        box.addView(error, errorLp);

        final Button connect = new Button(this);
        connect.setText("Connect");
        connect.setAllCaps(false);
        connect.setTextColor(Color.WHITE);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor("#4F8CFF"));
        bg.setCornerRadius(dp(8));
        connect.setBackground(bg);
        LinearLayout.LayoutParams btnLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(48));
        btnLp.topMargin = dp(20);
        box.addView(connect, btnLp);

        final Runnable submit = () -> {
            String normalized = normalizeBaseUrl(input.getText().toString());
            if (normalized == null) {
                error.setText("Enter a valid http(s) address.");
                error.setVisibility(View.VISIBLE);
                return;
            }
            baseUrl = normalized;
            prefs.edit().putString(KEY_BASE_URL, normalized).apply();

            root.removeView(setupView);
            setupView = null;
            webView.setVisibility(View.VISIBLE);
            loadBase();
        };

        connect.setOnClickListener(v -> submit.run());
        input.setOnEditorActionListener((v, actionId, event) -> {
            if (actionId == EditorInfo.IME_ACTION_GO) {
                submit.run();
                return true;
            }
            return false;
        });

        setupView = box;
        root.addView(setupView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        input.requestFocus();
        getWindow().setSoftInputMode(
                WindowManager.LayoutParams.SOFT_INPUT_STATE_VISIBLE
                        | WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }

    private String normalizeBaseUrl(String raw) {
        if (raw == null) return null;
        String s = raw.trim();
        if (s.isEmpty()) return null;
        if (!s.matches("^[a-zA-Z][a-zA-Z0-9+.-]*://.*")) {
            s = "https://" + s;
        }
        Uri uri = Uri.parse(s);
        String scheme = uri.getScheme();
        if (scheme == null) return null;
        scheme = scheme.toLowerCase(Locale.US);
        if (!scheme.equals("http") && !scheme.equals("https")) return null;
        String host = uri.getHost();
        if (host == null || host.isEmpty()) return null;

        StringBuilder out = new StringBuilder(scheme).append("://").append(host);
        if (uri.getPort() > 0) out.append(':').append(uri.getPort());
        return out.toString();
    }

    private void loadBase() {
        if (baseUrl == null || baseUrl.isEmpty()) return;
        webView.loadUrl(baseUrl.endsWith("/") ? baseUrl : baseUrl + "/");
    }

    // ------------------------- refresh rate -------------------------

    private void requestMaxRefresh() {
        WindowManager wm = getWindowManager();
        WindowManager.LayoutParams lp = getWindow().getAttributes();

        Display display = wm.getDefaultDisplay();
        Display.Mode current = display.getMode();
        Display.Mode best = current;

        for (Display.Mode mode : display.getSupportedModes()) {
            boolean sameResolution =
                    mode.getPhysicalWidth() == current.getPhysicalWidth()
                            && mode.getPhysicalHeight() == current.getPhysicalHeight();
            if (sameResolution && mode.getRefreshRate() > best.getRefreshRate()) {
                best = mode;
            }
        }
        if (best == current) {
            for (Display.Mode mode : display.getSupportedModes()) {
                if (mode.getRefreshRate() > best.getRefreshRate()) best = mode;
            }
        }

        lp.preferredRefreshRate = best.getRefreshRate();
        lp.preferredDisplayModeId = best.getModeId();
        getWindow().setAttributes(lp);
    }

    // --------------------------- webview ----------------------------

    @SuppressLint({"SetJavaScriptEnabled"})
    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            s.setSafeBrowsingEnabled(true);
        }

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, true);

        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        // The page reads the IME height from here and animates its own inset;
        // the window itself never resizes (adjustNothing).
        webView.addJavascriptInterface(new KeyboardBridge(), "AndroidKeyboard");
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            int left;
            int top;
            int right;
            int bottom;
            int imePx;
            if (Build.VERSION.SDK_INT >= 30) {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars());
                left = bars.left;
                top = bars.top;
                right = bars.right;
                bottom = bars.bottom;
                imePx = insets.getInsets(WindowInsets.Type.ime()).bottom;
            } else {
                left = insets.getSystemWindowInsetLeft();
                top = insets.getSystemWindowInsetTop();
                right = insets.getSystemWindowInsetRight();
                bottom = insets.getSystemWindowInsetBottom();
                imePx = Math.max(0, bottom - navBarHeightPx());
            }
            // The keyboard covers the nav-bar strip, so only pad it when closed.
            v.setPadding(left, top, right, imePx > 0 ? 0 : bottom);
            reportKeyboardInset(imePx / getResources().getDisplayMetrics().density);
            return insets;
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if ("http".equals(scheme) || "https".equals(scheme)) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) filePathCallback.onReceiveValue(null);
                filePathCallback = callback;
                try {
                    startActivityForResult(
                            buildChooserIntent(params), FILE_CHOOSER_REQUEST);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                request.grant(request.getResources());
            }

            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog,
                                          boolean isUserGesture, Message resultMsg) {
                return openPopupInMain(view, resultMsg);
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition,
                                        String mimetype, long contentLength) {
                download(url, contentDisposition, mimetype);
            }
        });
    }

    /**
     * Image/video inputs get the system Photo Picker (the same one Chrome
     * opens). Everything else keeps the document picker. The backported picker
     * is only reachable through the platform on Android 13+.
     */
    private Intent buildChooserIntent(WebChromeClient.FileChooserParams params) {
        String[] accept = params.getAcceptTypes();
        boolean multiple = params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;
        boolean save = params.getMode() == WebChromeClient.FileChooserParams.MODE_SAVE;

        if (!save && Build.VERSION.SDK_INT >= 33 && accept != null && accept.length > 0) {
            boolean images = false;
            boolean videos = false;
            for (String raw : accept) {
                if (raw == null) continue;
                String type = raw.toLowerCase(Locale.US).trim();
                if (type.startsWith("image/")
                        || type.equals(".jpg") || type.equals(".jpeg")
                        || type.equals(".png") || type.equals(".webp")
                        || type.equals(".gif") || type.equals(".heic")) {
                    images = true;
                } else if (type.startsWith("video/")
                        || type.equals(".mp4") || type.equals(".mov")
                        || type.equals(".webm")) {
                    videos = true;
                }
            }
            if (images != videos) {
                Intent picker = new Intent(MediaStore.ACTION_PICK_IMAGES);
                picker.setType(images ? "image/*" : "video/*");
                if (multiple) {
                    picker.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, 100);
                }
                return picker;
            }
        }

        return Intent.createChooser(params.createIntent(), "Choose file");
    }

    private boolean openPopupInMain(WebView view, Message resultMsg) {
        final WebView popup = new WebView(this);
        final boolean[] transferred = {false};

        popup.setWebViewClient(new WebViewClient() {
            private void handOff(String url) {
                if (transferred[0] || url == null || url.startsWith("about:")) return;
                transferred[0] = true;
                webView.loadUrl(url);
                root.post(() -> {
                    try {
                        root.removeView(popup);
                    } catch (Exception ignored) {
                    }
                    popup.destroy();
                });
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest request) {
                handOff(request.getUrl().toString());
                return true;
            }

            @Override
            public void onPageStarted(WebView v, String url, android.graphics.Bitmap favicon) {
                handOff(url);
            }
        });

        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(1, 1);
        lp.leftMargin = -1;
        lp.topMargin = -1;
        root.addView(popup, lp);

        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
        transport.setWebView(popup);
        resultMsg.sendToTarget();
        return true;
    }

    private void download(String url, String contentDisposition, String mimetype) {
        try {
            DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
            req.setMimeType(mimetype);
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) req.addRequestHeader("Cookie", cookie);
            req.setNotificationVisibility(
                    DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            req.setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    URLUtil.guessFileName(url, contentDisposition, mimetype));
            DownloadManager dm = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            dm.enqueue(req);
            Toast.makeText(this, "Downloading…", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void reportKeyboardInset(float css) {
        lastImeCss = css;
        if (Math.abs(css - reportedImeCss) < 0.5f) return;
        reportedImeCss = css;
        if (webView != null) {
            webView.evaluateJavascript(
                    "window.__aiuiKeyboardInset&&window.__aiuiKeyboardInset(" + css + ")",
                    null);
        }
    }

    private void handleImageCommit(android.view.inputmethod.InputContentInfo info,
                                   boolean permissionGranted) {
        final android.net.Uri uri = info.getContentUri();
        String mime = "image/png";
        if (info.getDescription() != null && info.getDescription().getMimeTypeCount() > 0) {
            String described = info.getDescription().getMimeType(0);
            if (described != null && !described.isEmpty() && !"*/*".equals(described)) {
                mime = described;
            }
        }
        final String mimeType = mime;

        new Thread(() -> {
            try {
                byte[] bytes;
                try (java.io.InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in == null) return;
                    java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                    byte[] buffer = new byte[8192];
                    int read;
                    while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
                    bytes = out.toByteArray();
                }
                if (bytes.length == 0) return;

                String type = mimeType;
                if (type == null || type.isEmpty() || "*/*".equals(type)) {
                    type = getContentResolver().getType(uri);
                }
                if (type == null || type.isEmpty()) type = "image/png";

                String dataUrl = "data:" + type + ";base64,"
                        + android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP);
                String script = "window.dispatchEvent(new CustomEvent('aiui:paste-image',"
                        + "{detail:{dataUrl:" + org.json.JSONObject.quote(dataUrl) + "}}))";
                runOnUiThread(() -> {
                    if (webView != null) webView.evaluateJavascript(script, null);
                });
            } catch (Exception ignored) {
            } finally {
                if (permissionGranted) {
                    try {
                        info.releasePermission();
                    } catch (Exception ignored) {
                    }
                }
            }
        }).start();
    }

    private int navBarHeightPx() {
        int id = getResources().getIdentifier("navigation_bar_height", "dimen", "android");
        return id > 0 ? getResources().getDimensionPixelSize(id) : 0;
    }

    public class KeyboardBridge {
        @JavascriptInterface
        public boolean available() {
            return true;
        }

        @JavascriptInterface
        public float currentInset() {
            return lastImeCss;
        }
    }

    // --------------------------- helpers ----------------------------

    private int dp(int value) {
        return (int) (getResources().getDisplayMetrics().density * value + 0.5f);
    }

    private LinearLayout.LayoutParams wrap() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == FILE_CHOOSER_REQUEST) {
            if (filePathCallback != null) {
                Uri[] results = null;
                if (resultCode == RESULT_OK && data != null) {
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onBackPressed() {
        if (setupView != null) {
            super.onBackPressed();
            return;
        }
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
            // A WebView can come back from the background with no page loaded.
            // Reload the instance so the user doesn't land on a blank screen.
            if (baseUrl != null && !baseUrl.isEmpty() && webView.getUrl() == null) {
                loadBase();
            }
        }
        if (root != null) root.requestApplyInsets();
        requestMaxRefresh();
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
            flushCookies();
        }
        super.onPause();
    }

    @Override
    protected void onStop() {
        flushCookies();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        flushCookies();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    /**
     * WebView keeps cookies in memory and writes them to disk lazily. Without
     * an explicit flush the auth cookie can be lost when Android kills the
     * backgrounded process, which shows up as a surprise login next launch.
     */
    private void flushCookies() {
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
    }
}
