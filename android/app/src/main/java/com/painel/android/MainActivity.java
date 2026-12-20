package com.painel.android;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognizerIntent;
import android.text.InputFilter;
import android.text.InputType;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.widget.ArrayAdapter;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewClientCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.security.GeneralSecurityException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class MainActivity extends Activity {
    private static final String ASSET_URL =
            "https://appassets.androidplatform.net/assets/index.html";
    private static final int REQUEST_INSTALL_APK_PERMISSION = 2;
    private static final int REQUEST_VOICE_RECOGNITION = 3;
    private static final int IMMERSIVE_FLAGS =
            View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION;

    private WebView webView;
    private NotificationRelayServer notificationServer;
    private WifiCredentialStore wifiCredentialStore;
    private ScheduledExecutorService notificationPoller;
    private final ArrayDeque<String[]> pendingNotifications = new ArrayDeque<>();
    private volatile boolean activityResumed;
    private volatile int pollGeneration;
    private boolean pageReady;
    private boolean reloadPending;
    private String pendingYoutubeLink;
    private File pendingApkInstall;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        hideSystemUi();
        wifiCredentialStore = new WifiCredentialStore(this);

        notificationServer = new NotificationRelayServer(this,
                new NotificationRelayServer.StateListener() {
                    @Override
                    public void onStateChanged(boolean running) {
                        onServerStateChanged(running);
                    }

                    @Override
                    public void onWebAssetsUpdated() {
                        runOnUiThread(() -> MainActivity.this.onWebAssetsUpdated());
                    }

                    @Override
                    public void onApkReceived(File apkFile) {
                        runOnUiThread(() -> MainActivity.this.onApkReceived(apkFile));
                    }

                    @Override
                    public void onYoutubeLinkReceived(String link) {
                        runOnUiThread(() -> MainActivity.this.onYoutubeLinkReceived(link));
                    }
                });
        try {
            notificationServer.start();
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
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            Set<String> allowedOrigins = Collections.singleton(
                    "https://appassets.androidplatform.net");
            WebViewCompat.addWebMessageListener(webView, "PainelNative", allowedOrigins,
                    (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
                        if (isMainFrame && isPanelAssetOrigin(sourceOrigin)) {
                            runOnUiThread(() -> handleNativeMessage(message.getData()));
                        }
                    });
        } else {
            Log.w("PainelVoice", "WebView message listener is unavailable; using browser voice APIs");
        }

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
                    updateServerIndicator(notificationServer.isRunning());
                    flushPendingNotifications();
                    flushPendingYoutubeLink();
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
        startNotificationPolling();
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
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_VOICE_RECOGNITION) {
            if (resultCode == RESULT_OK && data != null) {
                ArrayList<String> resultados = data.getStringArrayListExtra(
                        RecognizerIntent.EXTRA_RESULTS);
                if (resultados != null && !resultados.isEmpty()) {
                    reportVoiceResult(resultados.get(0), "");
                    return;
                }
            }
            reportVoiceResult("", "Reconhecimento de voz cancelado ou sem resultado.");
            return;
        }
        if (requestCode != REQUEST_INSTALL_APK_PERMISSION) {
            return;
        }
        File apkFile = pendingApkInstall;
        pendingApkInstall = null;
        if (apkFile == null) {
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && getPackageManager().canRequestPackageInstalls()) {
            installApk(apkFile);
        } else {
            deleteApkFile(apkFile);
            Toast.makeText(this, "Permissão para instalar APK não concedida.",
                    Toast.LENGTH_LONG).show();
        }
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
        stopNotificationPolling();
        pendingNotifications.clear();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        stopNotificationPolling();
        if (notificationServer != null) {
            notificationServer.stop();
        }
        super.onDestroy();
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

    private void reportVoiceResult(String transcript, String error) {
        if (webView == null || !isPanelPageReady()) {
            return;
        }
        String script = "window.receberComandoVoz("
                + JSONObject.quote(transcript) + ","
                + JSONObject.quote(error) + ");";
        webView.evaluateJavascript(script, null);
    }

    private void handleNativeMessage(String payload) {
        if (!isPanelPageReady()) {
            return;
        }
        try {
            JSONObject message = new JSONObject(payload);
            String action = message.optString("acao");
            if ("reconhecerVoz".equals(action)) {
                startVoiceRecognition();
            } else if ("buscarMusica".equals(action)) {
                openMusicSearch(message.optString("consulta"));
            } else if ("abrirGoogleAiStudio".equals(action)) {
                openGoogleAiStudio();
            } else {
                Log.w("PainelVoice", "Ignoring unknown web message action");
            }
        } catch (JSONException error) {
            Log.e("PainelVoice", "Could not parse a web message", error);
        }
    }

    private void startVoiceRecognition() {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "pt-BR");
        intent.putExtra(RecognizerIntent.EXTRA_PROMPT, "Fale seu comando");
        try {
            startActivityForResult(intent, REQUEST_VOICE_RECOGNITION);
        } catch (ActivityNotFoundException error) {
            Log.w("PainelVoice", "No Android speech recognition activity is available", error);
            reportVoiceResult("", "Instale ou ative um serviço de reconhecimento de voz.");
        }
    }

    private void openMusicSearch(String consulta) {
        String busca = consulta.trim();
        if (busca.isEmpty()) {
            return;
        }
        if (busca.length() > 200) {
            busca = busca.substring(0, 200);
        }
        Uri uri = Uri.parse("https://music.youtube.com/search?q=" + Uri.encode(busca));
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException error) {
            Log.e("PainelVoice", "Could not open YouTube Music search", error);
            reportVoiceResult("", "Não foi possível abrir a busca de músicas.");
        }
    }

    private void openGoogleAiStudio() {
        Intent intent = new Intent(Intent.ACTION_VIEW,
                Uri.parse("https://aistudio.google.com/app/apikey"));
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException error) {
            Log.e("PainelVoice", "Could not open Google AI Studio", error);
            reportVoiceResult("", "Não foi possível abrir o Google AI Studio.");
        }
    }

    private boolean isPanelAssetOrigin(Uri origin) {
        return "https".equals(origin.getScheme())
                && "appassets.androidplatform.net".equals(origin.getHost());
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

    private void onApkReceived(File apkFile) {
        if (!activityResumed) {
            deleteApkFile(apkFile);
            Toast.makeText(this, "Abra o Painel antes de enviar o APK.",
                    Toast.LENGTH_LONG).show();
            return;
        }

        String validationError = validateApkForUpdate(apkFile);
        if (validationError != null) {
            deleteApkFile(apkFile);
            Toast.makeText(this, validationError, Toast.LENGTH_LONG).show();
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getPackageManager().canRequestPackageInstalls()) {
            pendingApkInstall = apkFile;
            new AlertDialog.Builder(this)
                    .setTitle("Permitir atualização do Painel")
                    .setMessage("Ative a permissão para instalar APKs enviados pelo atualizador. "
                            + "O Android pedirá confirmação antes de substituir o app.")
                    .setPositiveButton("Abrir configurações", (dialog, which) -> {
                        Intent settingsIntent = new Intent(
                                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName()));
                        startActivityForResult(settingsIntent, REQUEST_INSTALL_APK_PERMISSION);
                    })
                    .setNegativeButton("Cancelar", (dialog, which) -> {
                        pendingApkInstall = null;
                        deleteApkFile(apkFile);
                    })
                    .show();
            return;
        }
        installApk(apkFile);
    }

    private String validateApkForUpdate(File apkFile) {
        if (!apkFile.isFile() || apkFile.length() < 4) {
            return "O arquivo recebido não é um APK válido.";
        }
        int packageInfoFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? PackageManager.GET_SIGNING_CERTIFICATES
                : PackageManager.GET_SIGNATURES;
        PackageManager packageManager = getPackageManager();
        PackageInfo candidate = packageManager.getPackageArchiveInfo(
                apkFile.getAbsolutePath(),
                packageInfoFlags);
        if (candidate == null || !getPackageName().equals(candidate.packageName)) {
            return "O APK enviado não pertence ao Painel.";
        }

        PackageInfo installed;
        try {
            installed = packageManager.getPackageInfo(getPackageName(), packageInfoFlags);
        } catch (PackageManager.NameNotFoundException error) {
            Log.e("PainelWebView", "Could not read the installed app package", error);
            return "Não foi possível verificar o app instalado.";
        }
        long candidateVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? candidate.getLongVersionCode()
                : candidate.versionCode;
        long installedVersion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                ? installed.getLongVersionCode()
                : installed.versionCode;
        if (candidateVersion < installedVersion) {
            return "O APK enviado é mais antigo que o app instalado.";
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (candidate.signingInfo == null || installed.signingInfo == null) {
                return "Não foi possível verificar a assinatura do APK.";
            }
            Signature[] candidateSigners = candidate.signingInfo.getApkContentsSigners();
            if (candidateSigners == null || candidateSigners.length == 0) {
                return "O APK enviado não tem uma assinatura válida.";
            }
            for (Signature signer : candidateSigners) {
                if (!packageManager.hasSigningCertificate(
                        getPackageName(),
                        signer.toByteArray(),
                        PackageManager.CERT_INPUT_RAW_X509)) {
                    return "A assinatura do APK é diferente. Não desinstale o app; "
                            + "gere o APK com a mesma chave de assinatura.";
                }
            }
            return null;
        }

        if (candidate.signatures == null || installed.signatures == null
                || !Arrays.equals(candidate.signatures, installed.signatures)) {
            return "A assinatura do APK é diferente. Não desinstale o app; "
                    + "gere o APK com a mesma chave de assinatura.";
        }
        return null;
    }

    private void installApk(File apkFile) {
        PackageInstaller installer = getPackageManager().getPackageInstaller();
        int sessionId = -1;
        try {
            PackageInstaller.SessionParams parameters =
                    new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            parameters.setAppPackageName(getPackageName());
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                parameters.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
            }
            sessionId = installer.createSession(parameters);

            try (PackageInstaller.Session session = installer.openSession(sessionId);
                    FileInputStream input = new FileInputStream(apkFile);
                    OutputStream output = session.openWrite("base.apk", 0, apkFile.length())) {
                byte[] buffer = new byte[64 * 1024];
                int bytesRead;
                while ((bytesRead = input.read(buffer)) != -1) {
                    output.write(buffer, 0, bytesRead);
                }
                session.fsync(output);

                Intent statusIntent = new Intent(this, ApkInstallStatusReceiver.class);
                statusIntent.setAction(getPackageName() + ".APK_INSTALL_STATUS." + sessionId);
                int pendingIntentFlags = PendingIntent.FLAG_UPDATE_CURRENT;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    pendingIntentFlags |= PendingIntent.FLAG_MUTABLE;
                }
                PendingIntent statusPendingIntent = PendingIntent.getBroadcast(
                        this,
                        sessionId,
                        statusIntent,
                        pendingIntentFlags);
                session.commit(statusPendingIntent.getIntentSender());
            }
            deleteApkFile(apkFile);
        } catch (IOException | IllegalArgumentException | IllegalStateException
                | SecurityException error) {
            if (sessionId >= 0) {
                try {
                    installer.abandonSession(sessionId);
                } catch (SecurityException abandonError) {
                    Log.w("PainelWebView", "Could not abandon failed APK install session", abandonError);
                }
            }
            deleteApkFile(apkFile);
            Log.e("PainelWebView", "Could not start APK installation", error);
            Toast.makeText(this, "Não foi possível iniciar a instalação do APK.",
                    Toast.LENGTH_LONG).show();
        }
    }

    private void deleteApkFile(File apkFile) {
        if (apkFile.exists() && !apkFile.delete()) {
            Log.w("PainelWebView", "Could not remove temporary APK file");
        }
    }

    private boolean isOverridableAsset(String path) {
        return "index.html".equals(path)
                || "script.js".equals(path)
                || "style.css".equals(path);
    }

    private String getAssetMimeType(String path) {
        if ("index.html".equals(path)) {
            return "text/html";
        }
        if ("script.js".equals(path)) {
            return "application/javascript";
        }
        return "text/css";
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

    private void startNotificationPolling() {
        if (notificationPoller != null || notificationServer == null) {
            return;
        }

        long[] lastNotificationId = {notificationServer.getLatestId()};
        int generation = ++pollGeneration;
        notificationPoller = Executors.newSingleThreadScheduledExecutor();
        notificationPoller.scheduleWithFixedDelay(() -> {
            if (generation != pollGeneration || !activityResumed) {
                return;
            }
            for (NotificationRelayServer.RelayNotification notification
                    : notificationServer.getNotificationsAfter(lastNotificationId[0])) {
                lastNotificationId[0] = notification.id;
                dispatchNotification(
                        generation,
                        notification.sender,
                        notification.message);
            }
        }, 0, 500, TimeUnit.MILLISECONDS);
    }

    private void stopNotificationPolling() {
        if (notificationPoller != null) {
            pollGeneration++;
            notificationPoller.shutdownNow();
            notificationPoller = null;
        }
    }

    private void dispatchNotification(int generation, String sender, String message) {
        runOnUiThread(() -> {
            if (activityResumed && generation == pollGeneration) {
                showWhatsAppNotification(sender, message);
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
        if (isFinishing() || notificationServer == null) {
            return;
        }
        String endpoint = notificationServer.getEndpointText();
        String token = notificationServer.getToken();
        String details = "No MacroDroid, configure uma solicitação HTTP POST para:\n\n"
                + endpoint
                + "\n\nCabeçalho Authorization:\nBearer " + token
                + "\n\nCabeçalho Content-Type:\napplication/json"
                + "\n\nCorpo JSON:\n{\"de\":\"Nome\",\"texto\":\"Mensagem\"}"
                + "\n\nPara atualizar os arquivos do painel pelo PC, use este mesmo endereço "
                + "no atualizador e ele trocará /api/whatsapp por /api/update. Use o mesmo "
                + "Authorization."
                + "\n\nPara enviar um link do YouTube pelo PC, use EnviarLinkYoutube.bat "
                + "com este endereço e Authorization. O destino será /api/youtube."
                + "\n\nPara atualizar o APK sem desinstalar, execute EnviarApk.bat no PC "
                + "e confirme a instalação solicitada pelo Android. O APK precisa usar a "
                + "mesma assinatura do app instalado."
                + "\n\nMantenha o Painel aberto para receber alertas e atualizações.";

        new AlertDialog.Builder(this)
                .setTitle(notificationServer.isRunning()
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
