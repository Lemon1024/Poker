package org.rivernotes.poker;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebChromeClient;
import android.webkit.ValueCallback;
import android.webkit.JavascriptInterface;
import android.widget.FrameLayout;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final String FULL = "https://" + HOST + "/full-backup.html";
    private static final String EQUITY = "https://" + HOST + "/equity.html";
    private static final String PREFLOP = "https://" + HOST + "/preflop/index.html";
    private static final String TRAINING = "https://" + HOST + "/training/index.html";
    private static final String SCENARIOS = "https://" + HOST + "/training/scenario.html";
    private static final String BATTLE = "https://" + HOST + "/battle/index.html";
    private static final String STRATEGY = "https://" + HOST + "/strategy/index.html";
    private static final String RIVER_LEARN = "https://" + HOST + "/strategy/learn.html";
    private static final String PROFILE = "https://" + HOST + "/profile/index.html";
    private static final int BACKGROUND = 0xff101b19;
    private WebView browser;
    private HistoryStore history;
    private ValueCallback<Uri[]> importFile;
    private String importPage;
    private int nextImportRequest = 100;
    private int importRequest;
    private String exportText, exportPage;

    private static String pageUrl(String url) {
        return url == null ? null : Uri.parse(url).buildUpon().fragment(null).build().toString();
    }

    private static boolean experiment(String url) {
        return (HOME + "?aiQuality=v22").equals(url) || (BATTLE + "?aiQuality=v22").equals(url);
    }

    private void finishImport(Uri uri) {
        ValueCallback<Uri[]> callback = importFile;
        importFile = null;
        importPage = null;
        if (callback != null) callback.onReceiveValue(uri == null ? null : new Uri[]{uri});
    }

    public final class BackupFiles {
        @JavascriptInterface public void exportJson(String value) {
            save(value, "gto-camp-backup.json", EQUITY);
        }
        @JavascriptInterface public void exportFull(String value, String name) {
            if (name == null || !name.matches("poker-full-[0-9]{13}[.]json")) return;
            save(value, name, FULL);
        }
        private void save(String value, String name, String page) {
            runOnUiThread(() -> {
                if (browser == null || !page.equals(pageUrl(browser.getUrl())) || exportText != null || value == null) return;
                exportPage = page;
                exportText = value;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                try { startActivityForResult(intent, 2); }
                catch (RuntimeException e) { exportText = null; reportExport(false); }
            });
        }
    }

    private void reportExport(boolean success) {
        if (browser != null && pageUrl(browser.getUrl()) != null && pageUrl(browser.getUrl()).equals(exportPage)) browser.evaluateJavascript("window.onPokerExport?.(" + success + ")", null);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (uri != null && !"content".equals(uri.getScheme())) uri = null;
        if (request == importRequest && importFile != null) {
            finishImport(browser != null && importPage.equals(pageUrl(browser.getUrl())) ? uri : null);
        } else if (request == 2 && exportText != null) {
            String payload = exportText;
            exportText = null;
            if (uri == null) { reportExport(false); return; }
            final Uri chosen = uri;
            new Thread(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(chosen, "wt")) {
                    if (out == null) throw new IOException();
                    out.write(payload.getBytes(StandardCharsets.UTF_8));
                } catch (IOException | RuntimeException e) { runOnUiThread(() -> reportExport(false)); return; }
                runOnUiThread(() -> reportExport(true));
            }).start();
        }
    }

    @Override
    protected void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debug);
        browser = new WebView(this);
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setBlockNetworkLoads(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        browser.setWebViewClient(new OfflineClient(getAssets()));
        browser.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                String page = pageUrl(view.getUrl());
                if (!(EQUITY.equals(page) || PREFLOP.equals(page) || FULL.equals(page)) || importFile != null) {
                    callback.onReceiveValue(null);
                    return true;
                }
                importFile = callback;
                importPage = page;
                importRequest = nextImportRequest++;
                try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain","application/octet-stream"}), importRequest); }
                catch (RuntimeException e) { finishImport(null); }
                return true;
            }
        });
        browser.addJavascriptInterface(new BackupFiles(), "PokerFiles");
        history = new HistoryStore(getApplicationContext());
        browser.addJavascriptInterface(history, "RiverHistory");

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        browser.setBackgroundColor(BACKGROUND);
        root.addView(browser);
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets edges = insets.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        } else {
            getWindow().setStatusBarColor(BACKGROUND);
            getWindow().setNavigationBarColor(BACKGROUND);
        }
        setContentView(root);
        browser.loadUrl(HOME);
    }

    private final class OfflineClient extends WebViewClient {
        private final AssetManager assets;
        private final boolean hasStrategy;

        OfflineClient(AssetManager assets) {
            this.assets = assets;
            boolean installed = false;
            try {
                String[] files = assets.list("strategy");
                installed = files != null && Arrays.asList(files).contains("index.html");
            } catch (IOException unavailable) {
                // The equity edition has no strategy assets.
            }
            hasStrategy = installed;
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().buildUpon().fragment(null).build().toString();
            return !request.isForMainFrame() || !(experiment(url) || HOME.equals(url) || EQUITY.equals(url) || FULL.equals(url)
                    || PREFLOP.equals(url) || TRAINING.equals(url) || SCENARIOS.equals(url) || BATTLE.equals(url) || PROFILE.equals(url)
                    || (hasStrategy && (STRATEGY.equals(url) || RIVER_LEARN.equals(url))));
        }

        @Override
        public void onPageStarted(WebView view, String url, Bitmap icon) {
            history.allowRestore(FULL.equals(pageUrl(url)));
            if (importFile != null && !importPage.equals(pageUrl(url))) finishImport(null);
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            String page = pageUrl(url);
            if (!hasStrategy && BATTLE.equals(page)) {
                view.evaluateJavascript("document.documentElement.dataset.strategyAvailable='false'", null);
            }
            if (!hasStrategy && (PREFLOP.equals(page) || TRAINING.equals(page))) {
                view.evaluateJavascript("document.querySelectorAll('[data-local-river-link]').forEach(function(node){node.hidden=true;});", null);
            }
            if (!hasStrategy && HOME.equals(page)) {
                view.evaluateJavascript("var link=document.getElementById('open-strategy');"
                        + "if(link){link.removeAttribute('href');link.setAttribute('aria-disabled','true');"
                        + "link.querySelector('span').textContent='此精简版不含河牌研究';}", null);
            }
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!"GET".equals(request.getMethod()) || !"https".equals(uri.getScheme())
                    || !HOST.equals(uri.getEncodedAuthority())
                    || (uri.getQuery() != null && !experiment(pageUrl(uri.toString())))) {
                return emptyResponse(403, "Forbidden");
            }
            String path = uri.getEncodedPath();
            if (path == null) return emptyResponse(404, "Not Found");
            String mime;
            switch (path) {
                case "/index.html":
                case "/equity.html":
                case "/full-backup.html":
                case "/preflop/index.html":
                case "/training/index.html":
                case "/training/scenario.html":
                case "/battle/index.html":
                case "/profile/index.html":
                case "/strategy/index.html":
                case "/strategy/learn.html": mime = "text/html"; break;
                case "/web/full-backup.css":
                case "/web/style.css":
                case "/web/camp.css":
                case "/web/product.css":
                case "/web/range-editor.css":
                case "/preflop/style.css":
                case "/training/style.css":
                case "/training/scenario.css":
                case "/battle/style.css":
                case "/battle/chips.css":
                case "/strategy/decision.css":
                case "/strategy/style.css":
                case "/strategy/learn.css": mime = "text/css"; break;
                case "/preflop/ranges.js":
                case "/battle/config.js":
                case "/battle/engine.js":
                case "/battle/board-texture.js":
                case "/battle/bluff-policy.js":
                case "/battle/opponent-model.js":
                case "/battle/river-policy.js":
                case "/battle/response-model.js":
                case "/battle/bots.js":
                case "/battle/stable-bots.js":
                case "/battle/value-bots.js":
                case "/battle/value-release.js":
                case "/battle/postflop-policy.js":
                case "/battle/strategy-evaluator.js":
                case "/battle/preflop-policy.js":
                case "/battle/showdown-policy.js":
                case "/battle/session.js":
                case "/battle/store.js":
                case "/battle/review.js":
                case "/battle/replay.js":
                case "/battle/river.js":
                case "/battle/table-layout.js":
                case "/battle/table-view.js":
                case "/battle/action-panel.js":
                case "/battle/motion.js":
                case "/battle/audio.js":
                case "/battle/chips.js":
                case "/battle/appearance.js":
                case "/battle/ui.js":
                case "/preflop/advice.js":
                case "/preflop/nine-handed-teaching.js":
                case "/preflop/library.js":
                case "/preflop/strategy-data.js":
                case "/preflop/public-examples.js":
                case "/preflop/ui.js":
                case "/training/session.js":
                case "/training/scenarios.js":
                case "/training/strategy-provider.js":
                case "/training/scenario-state.js":
                case "/training/analytics.js":
                case "/training/grading.js":
                case "/training/scenario-ui.js":
                case "/data/training/index.js":
                case "/training/map.js":
                case "/training/ui.js":
                case "/profile/ui.js":
                case "/web/home.js":
                case "/web/navigation.js":
                case "/web/player-profile.js":
                case "/strategy/evaluate.js":
                case "/strategy/insights.js":
                case "/strategy/runner.js":
                case "/strategy/solver.js":
                case "/strategy/decision.js":
                case "/strategy/ui.js":
                case "/strategy/learn.js":
                case "/strategy/local-model.js":
                case "/strategy/local-results.js":
                case "/strategy/local-store.js":
                case "/web/equity.js":
                case "/data/strategy/catalog.js":
                case "/strategy-data/schema.js":
                case "/strategy-data/registry.js":
                case "/web/full-ledger.js":
                case "/web/full-backup.js":
                case "/web/full-storage.js":
                case "/web/full-ui.js":
                case "/web/backup.js":
                case "/web/checkpoint-store.js":
                case "/web/numeric-range.js":
                case "/web/range-editor.js":
                case "/web/runner.js":
                case "/web/app.js": mime = "application/javascript"; break;
                case "/battle/assets/avatars/avatar-01.webp":
                case "/battle/assets/avatars/avatar-02.webp":
                case "/battle/assets/avatars/avatar-03.webp":
                case "/battle/assets/avatars/avatar-04.webp":
                case "/battle/assets/avatars/avatar-05.webp":
                case "/battle/assets/avatars/avatar-06.webp":
                case "/battle/assets/avatars/avatar-07.webp":
                case "/battle/assets/avatars/avatar-08.webp":
                case "/battle/assets/avatars/avatar-09.webp":
                case "/battle/assets/avatars/avatar-10.webp":
                case "/battle/assets/avatars/avatar-11.webp":
                case "/battle/assets/avatars/avatar-12.webp":
                case "/assets/profile/avatars/ace.webp":
                case "/assets/profile/avatars/heart.webp":
                case "/assets/profile/avatars/spade.webp":
                case "/assets/profile/avatars/club.webp":
                case "/assets/profile/avatars/diamond.webp":
                case "/assets/profile/avatars/star.webp":
                case "/assets/profile/avatars/crown.webp":
                case "/assets/profile/avatars/moon.webp":
                case "/battle/assets/avatars/hero.webp": mime = "image/webp"; break;
                case "/assets/brand/favicon.svg": mime = "image/svg+xml"; break;
                case "/favicon.ico": return emptyResponse(204, "No Content");
                default:
                    if (!path.matches("/data/training/[0-9a-f]{64}[.]js")) return emptyResponse(404, "Not Found");
                    mime = "application/javascript";
            }
            try {
                InputStream stream = assets.open(path.substring(1));
                Map<String, String> headers = new HashMap<>();
                headers.put("Cache-Control", "no-store");
                headers.put("X-Content-Type-Options", "nosniff");
                if ("text/html".equals(mime)) {
                    headers.put("Content-Security-Policy", "default-src 'none'; script-src 'self'; "
                            + "style-src 'self' 'unsafe-inline'; worker-src blob:; child-src blob:; "
                            + "frame-src 'none'; img-src 'self' data:; base-uri 'none'; form-action 'none'");
                }
                return new WebResourceResponse(mime, "image/webp".equals(mime) ? null : "UTF-8", 200, "OK", headers, stream);
            } catch (IOException unavailable) {
                return emptyResponse(404, "Not Found");
            }
        }

        private WebResourceResponse emptyResponse(int status, String reason) {
            return new WebResourceResponse("text/plain", "UTF-8", status, reason, null, null);
        }
    }

    @Override
    public void onBackPressed() {
        // Both the card picker and the saved-hand list use a native HTML dialog.
        WebView current = browser;
        current.evaluateJavascript("(function(){var d=document.querySelector('dialog[open]');"
                + "if(d){d.close();return true;}return false;})()", handled -> {
            if (browser != current || isFinishing() || "true".equals(handled)) return;
            if (current.canGoBack()) current.goBack();
            else finish();
        });
    }

    @Override
    protected void onPause() {
        browser.evaluateJavascript("(function(){var b=document.getElementById('gto-pause')"
                + "||document.getElementById('river-cancel')"
                + "||document.getElementById('cancel');if(b&&!b.hidden&&!b.disabled)b.click();})()", null);
        browser.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        browser.onResume();
    }

    @Override
    protected void onDestroy() {
        finishImport(null);
        browser.stopLoading();
        ((ViewGroup) browser.getParent()).removeView(browser);
        browser.destroy();
        history.close();
        browser = null;
        super.onDestroy();
    }
}
