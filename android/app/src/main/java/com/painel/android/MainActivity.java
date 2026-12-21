package com.painel.android;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputFilter;
import android.text.InputType;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String ASSET_URL =
            "https://appassets.androidplatform.net/assets/index.html";
    private static final int IMMERSIVE_FLAGS =
            View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;

    private WebView webView;
    private PanelHttpServer panelServer;
    private WifiCredentialStore wifiCredentialStore;
    private boolean activityResumed;
    private boolean pageReady;
    private boolean reloadPending;
    private String pendingYoutubeLink;
    private String pendingMessage;
    private String pendingMessageTitle;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        hideSystemUi();
        wifiCredentialStore = new WifiCredentialStore(this);

        panelServer = new PanelHttpServer(this,
                new PanelHttpServer.StateListener() {
                    @Override
                    public void onStateChanged(boolean running) {
                        onServerStateChanged(running);
                    }

                    @Override
                    public void onWebAssetsUpdated() {
                        runOnUiThread(() -> MainActivity.this.onWebAssetsUpdated());
                    }

                    @Override
                    public void onYoutubeLinkReceived(String link) {
                        runOnUiThread(() -> MainActivity.this.onYoutubeLinkReceived(link));
                    }

                    @Override
                    public void onMessageReceived(String message, String title) {
                        runOnUiThread(() -> MainActivity.this.onMessageReceived(message, title));
                    }
                });
        try {
            panelServer.start();
        } catch (IOException error) {
            Toast.makeText(this, "Não foi possível iniciar o servidor na porta 8765.",
                    Toast.LENGTH_LONG).show();
        }

        WebViewAssetLoader.AssetsPathHandler bundledAssets =
                new WebViewAssetLoader.AssetsPathHandler(this);
        File updatedAssetsDirectory = new File(getFilesDir(), "web-assets");
        WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", path -> {
                    if (isOverridableAsset(path)) {
                        File updatedAsset = new File(updatedAssetsDirectory, path);
                        if (updatedAsset.isFile()) {
                            try {
                                WebResourceResponse response = new WebResourceResponse(
                                        getAssetMimeType(path),
                                        "UTF-8",
                                        new FileInputStream(updatedAsset));
                                Map<String, String> headers = new HashMap<>();
                                headers.put("Cache-Control", "no-store");
                                response.setResponseHeaders(headers);
                                return response;
                            } catch (IOException error) {
                                Log.e("PainelWebView", "Could not read updated web asset", error);
                                return null;
                            }
                        }
                    }
                    return bundledAssets.handle(path);
                })
                .build();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(13, 27, 38));

        WebSettings settings = webView.getSettings();
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        webView.setWebViewClient(new WebViewClientCompat() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!request.isForMainFrame() && "painel".equals(uri.getScheme())) {
                    return true;
                }
                if (request.isForMainFrame()
                        && !"painel".equals(uri.getScheme())
                        && !isPanelAssetUrl(uri)) {
                    pageReady = false;
                }
                return handlePanelUrl(uri);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri uri = Uri.parse(url);
                if (!"painel".equals(uri.getScheme()) && !isPanelAssetUrl(uri)) {
                    pageReady = false;
                }
                return handlePanelUrl(uri);
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(
                    WebView view,
                    WebResourceRequest request
            ) {
                return assetLoader.shouldInterceptRequest(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return assetLoader.shouldInterceptRequest(Uri.parse(url));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (isPanelAssetUrl(Uri.parse(url))) {
                    pageReady = true;
                    updateServerIndicator(panelServer.isRunning());
                    sendCarouselImages();
                    flushPendingYoutubeLink();
                    flushPendingMessage();
                }
            }
        });

        setContentView(webView);
        webView.loadUrl(ASSET_URL);
        handleIncomingYoutubeIntent(getIntent());
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (!getPreferences(MODE_PRIVATE).getBoolean("connection_config_shown", false)) {
                getPreferences(MODE_PRIVATE)
                        .edit()
                        .putBoolean("connection_config_shown", true)
                        .apply();
                showConnectionDialog();
            }
        }, 500);
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
        activityResumed = true;
        if (reloadPending) {
            reloadUpdatedPanel();
        }
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleIncomingYoutubeIntent(intent);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            hideSystemUi();
        }
    }

    @Override
    protected void onPause() {
        activityResumed = false;
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (panelServer != null) {
            panelServer.stop();
        }
        super.onDestroy();
    }

    private void sendCarouselImages() {
        if (!isPanelPageReady()) {
            return;
        }
        File carouselDir = new File(getFilesDir(), "web-assets/img-carrossel");
        List<String> relativePaths = new ArrayList<>();
        collectCarouselImages(carouselDir, "img-carrossel", relativePaths);
        Collections.sort(relativePaths);

        JSONArray jsonArray = new JSONArray();
        for (String path : relativePaths) {
            jsonArray.put(path);
        }
        webView.evaluateJavascript(
                "if (typeof window.receberListaImagens === 'function') {"
                        + "window.receberListaImagens(" + jsonArray.toString() + ");}",
                null);
    }

    private void collectCarouselImages(File dir, String prefix, List<String> out) {
        if (dir == null || !dir.isDirectory()) {
            return;
        }
        File[] files = dir.listFiles();
        if (files == null) {
            return;
        }
        for (File file : files) {
            String path = prefix + "/" + file.getName();
            if (file.isDirectory()) {
                collectCarouselImages(file, path, out);
            } else if (file.isFile() && isImageFile(file.getName())) {
                out.add(path);
            }
        }
    }

    private boolean isImageFile(String name) {
        String lower = name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".jpg") || lower.endsWith(".jpeg")
                || lower.endsWith(".png") || lower.endsWith(".webp")
                || lower.endsWith(".gif") || lower.endsWith(".avif");
    }

    private boolean handlePanelUrl(Uri uri) {
        if (!"painel".equals(uri.getScheme())) {
            return false;
        }
        if (!isPanelPageReady()) {
            return true;
        }
        if ("configuracao".equals(uri.getHost())) {
            showConnectionDialog();
            return true;
        }
        if ("wifi".equals(uri.getHost())) {
            requestWifiCredentials();
            return true;
        }
        if ("wifi-configurar".equals(uri.getHost())) {
            openWifiSetupDialog();
            return true;
        }
        return true;
    }

    private boolean isPanelAssetUrl(Uri uri) {
        return "https".equals(uri.getScheme())
                && "appassets.androidplatform.net".equals(uri.getHost())
                && "/assets/index.html".equals(uri.getPath());
    }

    private boolean isPanelPageReady() {
        return webView != null && pageReady && isPanelAssetUrl(Uri.parse(webView.getUrl()));
    }

    private void requestWifiCredentials() {
        try {
            WifiCredentialStore.Credentials credentials = wifiCredentialStore.load();
            if (credentials == null) {
                showWifiSetupDialog(null);
            } else {
                sendWifiCredentials(credentials, "");
            }
        } catch (GeneralSecurityException | JSONException error) {
            Log.e("PainelWebView", "Could not load encrypted Wi-Fi credentials", error);
            sendWifiCredentials(null, "Não foi possível abrir a configuração criptografada do Wi-Fi.");
        }
    }

    private void openWifiSetupDialog() {
        WifiCredentialStore.Credentials current = null;
        try {
            current = wifiCredentialStore.load();
        } catch (GeneralSecurityException | JSONException error) {
            Log.e("PainelWebView", "Could not load saved Wi-Fi settings for editing", error);
        }
        showWifiSetupDialog(current);
    }

    private void showWifiSetupDialog(WifiCredentialStore.Credentials current) {
        if (isFinishing() || !isPanelPageReady()) {
            return;
        }
        int padding = Math.round(20 * getResources().getDisplayMetrics().density);
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(padding, padding / 2, padding, 0);

        EditText ssidInput = new EditText(this);
        ssidInput.setSingleLine(true);
        ssidInput.setHint("Nome da rede (SSID)");
        ssidInput.setFilters(new InputFilter[]{new InputFilter.LengthFilter(32)});
        ssidInput.setText(current == null ? WifiCredentialStore.DEFAULT_SSID : current.ssid);
        form.addView(ssidInput, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));

        EditText passwordInput = new EditText(this);
        passwordInput.setSingleLine(true);
        passwordInput.setInputType(
                InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        passwordInput.setFilters(new InputFilter[]{new InputFilter.LengthFilter(64)});
        passwordInput.setHint(current == null
                ? "Senha do Wi-Fi"
                : "Nova senha (vazio mantém a atual)");
        form.addView(passwordInput, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));

        Spinner securityInput = new Spinner(this);
        String[] securityLabels = {"WPA / WPA2 / WPA3", "WEP", "Sem senha"};
        String[] securityValues = {"WPA", "WEP", "nopass"};
        ArrayAdapter<String> securityAdapter = new ArrayAdapter<>(
                this,
                android.R.layout.simple_spinner_item,
                securityLabels);
        securityAdapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        securityInput.setAdapter(securityAdapter);
        if (current != null) {
            for (int i = 0; i < securityValues.length; i++) {
                if (securityValues[i].equals(current.security)) {
                    securityInput.setSelection(i);
                    break;
                }
            }
        }
        form.addView(securityInput, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView privacyNote = new TextView(this);
        privacyNote.setText("A senha fica criptografada neste aparelho e não é salva no código.");
        form.addView(privacyNote, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));

        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle("Configurar QR do Wi-Fi")
                .setMessage("Os dados são usados somente para montar o QR Code.")
                .setView(form)
                .setPositiveButton("Salvar", null)
                .setNegativeButton(current == null ? "Cancelar" : "Fechar",
                        (ignored, which) -> onWifiSetupCancelled(current))
                .create();
        dialog.setOnCancelListener(ignored -> onWifiSetupCancelled(current));
        dialog.setOnShowListener(ignored -> dialog.getButton(AlertDialog.BUTTON_POSITIVE)
                .setOnClickListener(view -> {
                    String ssid = ssidInput.getText().toString();
                    String security = securityValues[securityInput.getSelectedItemPosition()];
                    String password = passwordInput.getText().toString();
                    boolean unchangedNetwork = current != null
                            && current.ssid.equals(ssid)
                            && current.security.equals(security);
                    if ("nopass".equals(security)) {
                        password = "";
                    } else if (password.isEmpty() && unchangedNetwork) {
                        password = current.password;
                    }

                    String validationError =
                            WifiCredentialStore.validationError(ssid, password, security);
                    if (validationError != null) {
                        if (validationError.startsWith("Informe o nome")
                                || validationError.startsWith("O nome")) {
                            ssidInput.setError(validationError);
                            ssidInput.requestFocus();
                        } else {
                            passwordInput.setError(validationError);
                            passwordInput.requestFocus();
                        }
                        return;
                    }

                    WifiCredentialStore.Credentials credentials =
                            new WifiCredentialStore.Credentials(ssid, password, security);
                    try {
                        wifiCredentialStore.save(credentials);
                        dialog.dismiss();
                        sendWifiCredentials(credentials, "");
                    } catch (GeneralSecurityException | JSONException error) {
                        Log.e("PainelWebView", "Could not save encrypted Wi-Fi credentials", error);
                        passwordInput.setError("Não foi possível salvar. Tente novamente.");
                    }
                }));
        dialog.show();
    }

    private void onWifiSetupCancelled(WifiCredentialStore.Credentials current) {
        if (current == null) {
            sendWifiCredentials(null, "Configuração cancelada. Toque em Configurar Wi-Fi para tentar novamente.");
        } else {
            sendWifiCredentials(current, "");
        }
    }

    private void sendWifiCredentials(WifiCredentialStore.Credentials credentials, String error) {
        if (!isPanelPageReady()) {
            return;
        }
        String ssid = credentials == null ? "" : credentials.ssid;
        String password = credentials == null ? "" : credentials.password;
        String security = credentials == null ? "" : credentials.security;
        webView.evaluateJavascript(
                "if (window.receberCredenciaisWifi) window.receberCredenciaisWifi("
                        + JSONObject.quote(ssid) + ","
                        + JSONObject.quote(password) + ","
                        + JSONObject.quote(security) + ","
                        + JSONObject.quote(error) + ");",
                null);
    }

    private boolean isOverridableAsset(String path) {
        if ("index.html".equals(path)
                || "script.js".equals(path)
                || "style.css".equals(path)) {
            return true;
        }
        return path != null && path.startsWith("img-carrossel/") && !path.contains("..");
    }

    private String getAssetMimeType(String path) {
        String lower = path == null ? "" : path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) {
            return "text/html";
        }
        if (lower.endsWith(".js")) {
            return "application/javascript";
        }
        if (lower.endsWith(".css")) {
            return "text/css";
        }
        if (lower.endsWith(".png")) {
            return "image/png";
        }
        if (lower.endsWith(".webp")) {
            return "image/webp";
        }
        if (lower.endsWith(".gif")) {
            return "image/gif";
        }
        if (lower.endsWith(".avif")) {
            return "image/avif";
        }
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) {
            return "image/jpeg";
        }
        return "application/octet-stream";
    }

    private void onWebAssetsUpdated() {
        reloadPending = true;
        if (activityResumed) {
            reloadUpdatedPanel();
        }
    }

    private void reloadUpdatedPanel() {
        if (webView == null) {
            return;
        }
        reloadPending = false;
        pageReady = false;
        webView.loadUrl(ASSET_URL);
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(IMMERSIVE_FLAGS);
    }

    private void handleIncomingYoutubeIntent(Intent intent) {
        if (intent == null
                || !Intent.ACTION_SEND.equals(intent.getAction())
                || !"text/plain".equals(intent.getType())) {
            return;
        }
        CharSequence sharedText = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (sharedText != null && sharedText.length() > 0 && sharedText.length() <= 4096) {
            pendingYoutubeLink = sharedText.toString();
            flushPendingYoutubeLink();
        }
    }

    private void onYoutubeLinkReceived(String link) {
        pendingYoutubeLink = link;
        flushPendingYoutubeLink();
    }

    private void flushPendingYoutubeLink() {
        if (webView == null || !pageReady || pendingYoutubeLink == null) {
            return;
        }
        String link = pendingYoutubeLink;
        pendingYoutubeLink = null;
        webView.evaluateJavascript(
                "if (typeof window.receberLinkYoutube === 'function') {"
                        + "window.receberLinkYoutube(" + JSONObject.quote(link) + ");}",
                null);
    }

    private void onMessageReceived(String message, String title) {
        pendingMessage = message;
        pendingMessageTitle = title;
        flushPendingMessage();
    }

    private void flushPendingMessage() {
        if (webView == null || !pageReady || pendingMessage == null) {
            return;
        }
        String message = pendingMessage;
        String title = pendingMessageTitle == null ? "" : pendingMessageTitle;
        pendingMessage = null;
        pendingMessageTitle = null;
        webView.evaluateJavascript(
                "if (typeof window.receberMensagem === 'function') {"
                        + "window.receberMensagem("
                        + JSONObject.quote(message) + ","
                        + JSONObject.quote(title) + ");}",
                null);
    }

    private void onServerStateChanged(boolean running) {
        runOnUiThread(() -> updateServerIndicator(running));
    }

    private void updateServerIndicator(boolean running) {
        if (webView != null && pageReady) {
            webView.evaluateJavascript(
                    "if (window.estadoServidor) window.estadoServidor(" + running + ");",
                    null);
        }
    }

    private void showConnectionDialog() {
        if (isFinishing() || panelServer == null) {
            return;
        }
        String endpoint = panelServer.getEndpointText();
        String token = panelServer.getToken();
        String details = "Este servidor local permite atualizar os arquivos do painel, "
                + "enviar links do YouTube e enviar mensagens pelo PC."
                + "\n\nPara atualizar os arquivos do painel, use EnviarAtualizacao.bat "
                + "com este endereço e Authorization. O destino será /api/update."
                + "\n\nPara enviar um link do YouTube, use EnviarLinkYoutube.bat "
                + "com este endereço e Authorization. O destino será /api/youtube."
                + "\n\nPara enviar uma mensagem ao painel, faça POST em /api/message "
                + "com JSON {\"titulo\":\"...\",\"mensagem\":\"...\"}."
                + "\n\nO Authorization é solicitado em cada execução e não é salvo pelos utilitários."
                + "\n\nPara atualizar o app, baixe e instale manualmente o APK pelo "
                + "artefato da execução mais recente em GitHub Actions."
                + "\n\nMantenha o Painel aberto para envio pelo PC."
                + "\n\nEndereço do servidor:\n"
                + endpoint
                + "\n\nCabeçalho Authorization:\nBearer " + token
                + "\n\nUse a mesma credencial nos utilitários do PC.";

        new AlertDialog.Builder(this)
                .setTitle(panelServer.isRunning()
                        ? "Servidor do painel ativo"
                        : "Servidor do painel indisponível")
                .setMessage(details)
                .setPositiveButton("Copiar Authorization", (dialog, which) -> copyToClipboard(
                        "Authorization",
                        "Bearer " + token))
                .setNeutralButton("Copiar endereço", (dialog, which) -> copyToClipboard(
                        "Endereço do Painel",
                        endpoint))
                .setNegativeButton("Fechar", null)
                .show();
    }

    private void copyToClipboard(String label, String value) {
        ClipboardManager clipboard = (ClipboardManager) getSystemService(
                Context.CLIPBOARD_SERVICE);
        if (clipboard == null) {
            Toast.makeText(this, "Não foi possível copiar.", Toast.LENGTH_SHORT).show();
            return;
        }
        clipboard.setPrimaryClip(ClipData.newPlainText(label, value));
        Toast.makeText(this, "Copiado.", Toast.LENGTH_SHORT).show();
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