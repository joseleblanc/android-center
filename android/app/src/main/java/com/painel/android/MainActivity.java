package com.painel.android;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.provider.Settings.Secure;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.view.WindowManager;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.util.ArrayDeque;

public class MainActivity extends Activity {
    private static final String ASSET_URL =
            "https://appassets.androidplatform.net/assets/index.html";
    private static volatile WeakReference<MainActivity> activeActivity =
            new WeakReference<>(null);

    private WebView webView;
    private final ArrayDeque<String[]> pendingNotifications = new ArrayDeque<>();
    private boolean pageReady;
    private boolean permissionPromptShown;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(13, 27, 38));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);

        webView.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view,
                    WebResourceRequest request
            ) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("appassets.androidplatform.net".equals(uri.getHost())) {
                    return false;
                }
                // links de notícias abrem no navegador, sem tirar o painel da tela
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException ignored) {
                }
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return assetLoader.shouldInterceptRequest(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url.startsWith(ASSET_URL)) {
                    pageReady = true;
                    flushPendingNotifications();
                }
            }
        });

        setContentView(webView);
        webView.loadUrl(ASSET_URL);
    }

    @Override
    protected void onResume() {
        super.onResume();
        activeActivity = new WeakReference<>(this);

        if (!permissionPromptShown && !hasNotificationAccess()) {
            permissionPromptShown = true;
            new AlertDialog.Builder(this)
                    .setTitle("Ativar alertas do WhatsApp")
                    .setMessage("Permita que o Painel acesse as notificações nas configurações do Android. O app filtra e exibe somente notificações do WhatsApp Web no Chrome.")
                    .setPositiveButton("Abrir configurações", (dialog, which) ->
                            startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)))
                    .setNegativeButton("Agora não", null)
                    .show();
        }
    }

    @Override
    protected void onPause() {
        if (activeActivity.get() == this) {
            activeActivity.clear();
        }
        pendingNotifications.clear();
        super.onPause();
    }

    public static void deliverWhatsAppNotification(String sender, String message) {
        MainActivity activity = activeActivity.get();
        if (activity == null) {
            return;
        }

        activity.runOnUiThread(() -> {
            if (activeActivity.get() == activity) {
                activity.showWhatsAppNotification(sender, message);
            }
        });
    }

    private void showWhatsAppNotification(String sender, String message) {
        if (webView == null) {
            return;
        }
        if (!pageReady) {
            if (pendingNotifications.size() == 20) {
                pendingNotifications.removeFirst();
            }
            pendingNotifications.addLast(new String[]{sender, message});
            return;
        }

        String payload = "{\"de\":" + JSONObject.quote(sender)
                + ",\"texto\":" + JSONObject.quote(message) + "}";
        webView.evaluateJavascript(
                "if (typeof window.receber === 'function') window.receber("
                        + JSONObject.quote(payload) + ");",
                null);
    }

    private void flushPendingNotifications() {
        while (!pendingNotifications.isEmpty()) {
            String[] notification = pendingNotifications.removeFirst();
            showWhatsAppNotification(notification[0], notification[1]);
        }
    }

    private boolean hasNotificationAccess() {
        String enabledListeners = Secure.getString(
                getContentResolver(),
                "enabled_notification_listeners");
        if (enabledListeners == null) {
            return false;
        }

        String listener = new ComponentName(
                this,
                WhatsAppNotificationListener.class).flattenToString();
        for (String enabledListener : enabledListeners.split(":")) {
            if (listener.equalsIgnoreCase(enabledListener)) {
                return true;
            }
        }
        return false;
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }
}
