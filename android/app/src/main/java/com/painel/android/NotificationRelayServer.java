package com.painel.android;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Base64;
import android.util.Log;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

final class NotificationRelayServer {
    private static final String TAG = "PainelServer";
    private static final int PORT = 8765;
    private static final int MAX_REQUEST_BYTES = 8192;
    private static final int MAX_UPDATE_BYTES = 2 * 1024 * 1024;
    private static final int MAX_APK_BYTES = 30 * 1024 * 1024;
    private static final int APK_UPLOAD_READ_TIMEOUT_MS = 60_000;
    private static final int MAX_UPDATE_FILE_BYTES = 1024 * 1024;
    private static final int MAX_HEADER_BYTES = 16384;
    private static final int MAX_NOTIFICATIONS = 200;
    private static final int MAX_YOUTUBE_URL_LENGTH = 2048;
    private static final String PATH = "/api/whatsapp";
    private static final String UPDATE_PATH = "/api/update";
    private static final String APK_PATH = "/api/apk";
    private static final String YOUTUBE_PATH = "/api/youtube";
    private static final String PREFS_NAME = "notification_relay";
    private static final String TOKEN_KEY = "api_token";

    interface StateListener {
        void onStateChanged(boolean running);
        void onWebAssetsUpdated();
        void onApkReceived(File apkFile);
        void onYoutubeLinkReceived(String link);
    }

    static final class RelayNotification {
        final long id;
        final String sender;
        final String message;

        RelayNotification(long id, String sender, String message) {
            this.id = id;
            this.sender = sender;
            this.message = message;
        }
    }

    private final Context appContext;
    private final StateListener stateListener;
    private final String token;
    private final ArrayDeque<RelayNotification> notifications = new ArrayDeque<>();
    private final Object notificationsLock = new Object();
    private final Object updateLock = new Object();
    private long nextNotificationId = 1;
    private volatile boolean running;
    private ServerSocket serverSocket;
    private ThreadPoolExecutor requestExecutor;
    private Thread acceptThread;

    NotificationRelayServer(Context context, StateListener stateListener) {
        appContext = context.getApplicationContext();
        this.stateListener = stateListener;
        token = loadOrCreateToken();
    }

    synchronized void start() throws IOException {
        if (running) {
            return;
        }

        ServerSocket socket = new ServerSocket();
        socket.setReuseAddress(true);
        socket.bind(new InetSocketAddress("0.0.0.0", PORT), 32);
        serverSocket = socket;
        requestExecutor = new ThreadPoolExecutor(
                2,
                4,
                30,
                TimeUnit.SECONDS,
                new ArrayBlockingQueue<>(32),
                runnable -> {
                    Thread thread = new Thread(runnable, "PainelHttpRequest");
                    thread.setDaemon(true);
                    return thread;
                },
                new ThreadPoolExecutor.AbortPolicy());
        running = true;
        ThreadPoolExecutor executor = requestExecutor;
        acceptThread = new Thread(
                () -> acceptConnections(socket, executor),
                "PainelHttpServer");
        acceptThread.setDaemon(true);
        acceptThread.start();
        stateListener.onStateChanged(true);
    }

    synchronized void stop() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (IOException error) {
                Log.w(TAG, "Could not close the notification server socket", error);
            }
            serverSocket = null;
        }
        if (requestExecutor != null) {
            requestExecutor.shutdownNow();
            requestExecutor = null;
        }
        stateListener.onStateChanged(false);
    }

    boolean isRunning() {
        return running;
    }

    String getToken() {
        return token;
    }

    long getLatestId() {
        synchronized (notificationsLock) {
            return nextNotificationId - 1;
        }
    }

    List<RelayNotification> getNotificationsAfter(long id) {
        List<RelayNotification> result = new ArrayList<>();
        synchronized (notificationsLock) {
            for (RelayNotification notification : notifications) {
                if (notification.id > id) {
                    result.add(notification);
                }
            }
        }
        return result;
    }

    String getEndpointText() {
        List<String> addresses = new ArrayList<>();
        List<String> wifiAddresses = new ArrayList<>();
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface networkInterface = interfaces.nextElement();
                if (!networkInterface.isUp() || networkInterface.isLoopback()) {
                    continue;
                }
                Enumeration<InetAddress> interfaceAddresses =
                        networkInterface.getInetAddresses();
                while (interfaceAddresses.hasMoreElements()) {
                    InetAddress address = interfaceAddresses.nextElement();
                    if (address instanceof Inet4Address
                            && address.isSiteLocalAddress()
                            && !address.isLoopbackAddress()
                            && !address.getHostAddress().startsWith("169.254.")) {
                        String endpoint = "http://" + address.getHostAddress()
                                + ":" + PORT + PATH;
                        if (networkInterface.getName().toLowerCase(Locale.ROOT)
                                .startsWith("wlan")) {
                            wifiAddresses.add(endpoint);
                        } else {
                            addresses.add(endpoint);
                        }
                    }
                }
            }
        } catch (SocketException error) {
            Log.w(TAG, "Could not list local network addresses", error);
        }

        Collections.sort(wifiAddresses);
        Collections.sort(addresses);
        wifiAddresses.addAll(addresses);
        addresses = wifiAddresses;
        if (addresses.isEmpty()) {
            return "http://IP_DO_SERVIDOR:" + PORT + PATH
                    + "\nConecte este celular ao Wi-Fi para ver o endereço.";
        }
        StringBuilder result = new StringBuilder();
        for (String address : addresses) {
            if (result.length() > 0) {
                result.append('\n');
            }
            result.append(address);
        }
        return result.toString();
    }

    private String loadOrCreateToken() {
        SharedPreferences preferences = appContext.getSharedPreferences(
                PREFS_NAME,
                Context.MODE_PRIVATE);
        String storedToken = preferences.getString(TOKEN_KEY, null);
        if (storedToken != null && storedToken.length() >= 40) {
            return storedToken;
        }

        byte[] secret = new byte[32];
        new SecureRandom().nextBytes(secret);
        String generatedToken = Base64.encodeToString(
                secret,
                Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
        preferences.edit().putString(TOKEN_KEY, generatedToken).apply();
        return generatedToken;
    }

    private void acceptConnections(ServerSocket socket, ThreadPoolExecutor executor) {
        while (running) {
            try {
                Socket client = socket.accept();
                client.setSoTimeout(5000);
                try {
                    executor.execute(() -> handleConnection(client));
                } catch (RejectedExecutionException error) {
                    try {
                        client.close();
                    } catch (IOException closeError) {
                        Log.w(TAG, "Could not close a rejected connection", closeError);
                    }
                }
            } catch (IOException error) {
                if (running) {
                    Log.e(TAG, "Could not accept a notification request", error);
                }
            }
        }
    }

    private void handleConnection(Socket client) {
        try (Socket socket = client;
                BufferedInputStream input = new BufferedInputStream(socket.getInputStream());
                BufferedOutputStream output = new BufferedOutputStream(socket.getOutputStream())) {
            String requestLine = readLine(input, 4096);
            if (requestLine == null || requestLine.isEmpty()) {
                sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid request\"}");
                return;
            }

            String[] requestParts = requestLine.split(" ", 3);
            if (requestParts.length != 3
                    || !("HTTP/1.0".equals(requestParts[2])
                    || "HTTP/1.1".equals(requestParts[2]))) {
                sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid request\"}");
                return;
            }

            Map<String, String> headers = readHeaders(input);
            if (headers == null) {
                sendResponse(output, 431, "Request Header Fields Too Large",
                        "{\"error\":\"headers too large\"}");
                return;
            }
            boolean updateRequest = UPDATE_PATH.equals(requestParts[1]);
            boolean apkRequest = APK_PATH.equals(requestParts[1]);
            boolean youtubeRequest = YOUTUBE_PATH.equals(requestParts[1]);
            if (!"POST".equals(requestParts[0])
                    || (!PATH.equals(requestParts[1])
                    && !updateRequest
                    && !apkRequest
                    && !youtubeRequest)) {
                sendResponse(output, 404, "Not Found", "{\"error\":\"not found\"}");
                return;
            }

            String authorization = headers.get("authorization");
            String expectedAuthorization = "Bearer " + token;
            if (authorization == null
                    || !MessageDigest.isEqual(
                    authorization.getBytes(StandardCharsets.UTF_8),
                    expectedAuthorization.getBytes(StandardCharsets.UTF_8))) {
                sendResponse(output, 401, "Unauthorized", "{\"error\":\"unauthorized\"}");
                return;
            }

            String transferEncoding = headers.get("transfer-encoding");
            if (transferEncoding != null) {
                sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid body\"}");
                return;
            }
            String contentType = headers.get("content-type");
            if (updateRequest
                    && (contentType == null
                    || !contentType.toLowerCase(Locale.ROOT).startsWith("application/zip"))) {
                sendResponse(output, 415, "Unsupported Media Type",
                        "{\"error\":\"expected application/zip\"}");
                return;
            }
            if (apkRequest
                    && (contentType == null
                    || !(contentType.toLowerCase(Locale.ROOT)
                    .startsWith("application/vnd.android.package-archive")
                    || contentType.toLowerCase(Locale.ROOT)
                    .startsWith("application/octet-stream")))) {
                sendResponse(output, 415, "Unsupported Media Type",
                        "{\"error\":\"expected Android APK\"}");
                return;
            }
            if (youtubeRequest
                    && (contentType == null
                    || !contentType.toLowerCase(Locale.ROOT)
                    .startsWith("application/json"))) {
                sendResponse(output, 415, "Unsupported Media Type",
                        "{\"error\":\"expected application/json\"}");
                return;
            }

            int contentLength;
            try {
                contentLength = Integer.parseInt(headers.get("content-length"));
            } catch (NumberFormatException | NullPointerException error) {
                sendResponse(output, 411, "Length Required", "{\"error\":\"length required\"}");
                return;
            }
            int maxRequestBytes = apkRequest
                    ? MAX_APK_BYTES
                    : updateRequest ? MAX_UPDATE_BYTES : MAX_REQUEST_BYTES;
            if (contentLength <= 0 || contentLength > maxRequestBytes) {
                sendResponse(output, 413, "Payload Too Large", "{\"error\":\"invalid size\"}");
                return;
            }
            if (apkRequest) {
                socket.setSoTimeout(APK_UPLOAD_READ_TIMEOUT_MS);
            }
            if ("100-continue".equalsIgnoreCase(headers.get("expect"))) {
                output.write("HTTP/1.1 100 Continue\r\n\r\n".getBytes(StandardCharsets.US_ASCII));
                output.flush();
            }

            if (apkRequest) {
                handleApkUpdate(input, output, contentLength);
                return;
            }

            byte[] body = readBody(input, contentLength);
            if (body == null) {
                sendResponse(output, 400, "Bad Request", "{\"error\":\"incomplete body\"}");
                return;
            }

            if (updateRequest) {
                handleWebUpdate(body, output);
                return;
            }
            if (youtubeRequest) {
                handleYoutubeLink(body, output);
                return;
            }

            String bodyText = new String(body, StandardCharsets.UTF_8);
            String sender;
            String message;
            if (contentType != null
                    && contentType.toLowerCase(Locale.ROOT).startsWith("text/plain")) {
                int separator = bodyText.indexOf('|');
                sender = separator < 0 ? "WhatsApp" : bodyText.substring(0, separator).trim();
                message = (separator < 0 ? bodyText : bodyText.substring(separator + 1)).trim();
            } else {
                JSONObject payload;
                try {
                    payload = new JSONObject(bodyText);
                } catch (JSONException error) {
                    sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid JSON\"}");
                    return;
                }

                Object senderValue = payload.opt("de");
                Object messageValue = payload.opt("texto");
                if ((senderValue != null && !(senderValue instanceof String))
                        || !(messageValue instanceof String)) {
                    sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid fields\"}");
                    return;
                }
                sender = senderValue instanceof String
                        ? ((String) senderValue).trim()
                        : "WhatsApp";
                message = ((String) messageValue).trim();
            }
            if (message.isEmpty()) {
                sendResponse(output, 400, "Bad Request", "{\"error\":\"empty message\"}");
                return;
            }
            sender = sender.isEmpty() ? "WhatsApp" : sender.substring(0, Math.min(60, sender.length()));
            message = message.substring(0, Math.min(200, message.length()));

            long notificationId = addNotification(sender, message);
            sendResponse(output, 202, "Accepted", "{\"id\":" + notificationId + "}");
        } catch (IOException error) {
            Log.w(TAG, "Could not process notification request", error);
        }
    }

    private void handleYoutubeLink(byte[] body, BufferedOutputStream output) throws IOException {
        JSONObject payload;
        try {
            payload = new JSONObject(new String(body, StandardCharsets.UTF_8));
        } catch (JSONException error) {
            sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid JSON\"}");
            return;
        }

        Object urlValue = payload.opt("url");
        if (!(urlValue instanceof String)) {
            sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid url\"}");
            return;
        }
        String link = ((String) urlValue).trim();
        if (link.isEmpty() || link.length() > MAX_YOUTUBE_URL_LENGTH) {
            sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid url size\"}");
            return;
        }

        Uri uri = Uri.parse(link);
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if (scheme == null || host == null
                || !("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))
                || !isYoutubeHost(host)) {
            sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid YouTube URL\"}");
            return;
        }

        stateListener.onYoutubeLinkReceived(link);
        sendResponse(output, 202, "Accepted", "{\"received\":true}");
    }

    private boolean isYoutubeHost(String host) {
        String normalized = host.toLowerCase(Locale.ROOT);
        return "youtube.com".equals(normalized)
                || "www.youtube.com".equals(normalized)
                || "m.youtube.com".equals(normalized)
                || "music.youtube.com".equals(normalized)
                || "youtu.be".equals(normalized)
                || "youtube-nocookie.com".equals(normalized)
                || "www.youtube-nocookie.com".equals(normalized);
    }

    private void handleWebUpdate(byte[] archive, BufferedOutputStream output) throws IOException {
        synchronized (updateLock) {
            File filesDirectory = appContext.getFilesDir();
            File stagingDirectory = new File(filesDirectory, "web-assets-staging");
            File liveDirectory = new File(filesDirectory, "web-assets");
            File backupDirectory = new File(filesDirectory, "web-assets-backup");
            if (!deleteDirectory(stagingDirectory)) {
                sendResponse(output, 500, "Internal Server Error",
                        "{\"error\":\"could not prepare update\"}");
                return;
            }

            if (!stagingDirectory.mkdir()) {
                sendResponse(output, 500, "Internal Server Error",
                        "{\"error\":\"could not prepare update\"}");
                return;
            }

            Set<String> receivedFiles = new HashSet<>();
            long totalBytes = 0;
            try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(archive))) {
                ZipEntry entry;
                byte[] buffer = new byte[8192];
                while ((entry = zip.getNextEntry()) != null) {
                    String fileName = entry.getName();
                    if (entry.isDirectory()
                            || !isAllowedWebAsset(fileName)
                            || !receivedFiles.add(fileName)) {
                        throw new IOException("Unexpected file in update archive");
                    }

                    File outputFile = new File(stagingDirectory, fileName);
                    long fileBytes = 0;
                    try (FileOutputStream fileOutput = new FileOutputStream(outputFile)) {
                        int bytesRead;
                        while ((bytesRead = zip.read(buffer)) != -1) {
                            fileBytes += bytesRead;
                            totalBytes += bytesRead;
                            if (fileBytes > MAX_UPDATE_FILE_BYTES
                                    || totalBytes > MAX_UPDATE_BYTES) {
                                throw new IOException("Update archive is too large");
                            }
                            fileOutput.write(buffer, 0, bytesRead);
                        }
                    }
                    if (fileBytes == 0) {
                        throw new IOException("Empty web asset");
                    }
                    zip.closeEntry();
                }
                if (receivedFiles.size() != 3
                        || !receivedFiles.contains("index.html")
                        || !receivedFiles.contains("script.js")
                        || !receivedFiles.contains("style.css")) {
                    throw new IOException("Update archive is missing web assets");
                }
            } catch (IOException | SecurityException error) {
                Log.w(TAG, "Rejected web asset update", error);
                deleteDirectory(stagingDirectory);
                sendResponse(output, 400, "Bad Request",
                        "{\"error\":\"invalid update archive\"}");
                return;
            }

            if (!deleteDirectory(backupDirectory)) {
                deleteDirectory(stagingDirectory);
                sendResponse(output, 500, "Internal Server Error",
                        "{\"error\":\"could not prepare update\"}");
                return;
            }
            boolean hadPreviousAssets = liveDirectory.exists();
            if (hadPreviousAssets && !liveDirectory.renameTo(backupDirectory)) {
                deleteDirectory(stagingDirectory);
                sendResponse(output, 500, "Internal Server Error",
                        "{\"error\":\"could not save previous assets\"}");
                return;
            }
            if (!stagingDirectory.renameTo(liveDirectory)) {
                if (hadPreviousAssets && !backupDirectory.renameTo(liveDirectory)) {
                    Log.e(TAG, "Could not restore previous web assets after failed update");
                }
                deleteDirectory(stagingDirectory);
                sendResponse(output, 500, "Internal Server Error",
                        "{\"error\":\"could not activate update\"}");
                return;
            }
            if (hadPreviousAssets && !deleteDirectory(backupDirectory)) {
                Log.w(TAG, "Could not remove previous web assets");
            }

            sendResponse(output, 200, "OK", "{\"updated\":true}");
            stateListener.onWebAssetsUpdated();
        }
    }

    private void handleApkUpdate(
            InputStream input,
            BufferedOutputStream output,
            int contentLength
    ) throws IOException {
        if (contentLength < 4) {
            sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid APK\"}");
            return;
        }

        File apkDirectory = new File(appContext.getCacheDir(), "apk-updates");
        if (apkDirectory.exists() && !apkDirectory.isDirectory()) {
            sendResponse(output, 500, "Internal Server Error",
                    "{\"error\":\"could not prepare APK update\"}");
            return;
        }
        if (!apkDirectory.exists() && !apkDirectory.mkdirs()) {
            sendResponse(output, 500, "Internal Server Error",
                    "{\"error\":\"could not prepare APK update\"}");
            return;
        }

        File apkFile;
        try {
            apkFile = File.createTempFile("pending-update-", ".apk", apkDirectory);
        } catch (IOException | SecurityException error) {
            Log.e(TAG, "Could not create temporary APK file", error);
            sendResponse(output, 500, "Internal Server Error",
                    "{\"error\":\"could not prepare APK update\"}");
            return;
        }
        byte[] buffer = new byte[8192];
        byte[] signature = new byte[2];
        int signatureLength = 0;
        int remaining = contentLength;
        try (FileOutputStream fileOutput = new FileOutputStream(apkFile)) {
            while (remaining > 0) {
                int bytesRead = input.read(buffer, 0, Math.min(buffer.length, remaining));
                if (bytesRead == -1) {
                    deleteFile(apkFile);
                    sendResponse(output, 400, "Bad Request", "{\"error\":\"incomplete APK\"}");
                    return;
                }
                if (signatureLength < signature.length) {
                    int signatureBytes = Math.min(signature.length - signatureLength, bytesRead);
                    System.arraycopy(buffer, 0, signature, signatureLength, signatureBytes);
                    signatureLength += signatureBytes;
                }
                fileOutput.write(buffer, 0, bytesRead);
                remaining -= bytesRead;
            }
        } catch (IOException error) {
            deleteFile(apkFile);
            Log.e(TAG, "Could not save uploaded APK", error);
            sendResponse(output, 500, "Internal Server Error",
                    "{\"error\":\"could not save APK update\"}");
            return;
        }

        if (signature[0] != 'P' || signature[1] != 'K') {
            deleteFile(apkFile);
            sendResponse(output, 400, "Bad Request", "{\"error\":\"invalid APK\"}");
            return;
        }

        sendResponse(output, 202, "Accepted", "{\"received\":true}");
        stateListener.onApkReceived(apkFile);
    }

    private void deleteFile(File file) {
        if (file.exists() && !file.delete()) {
            Log.w(TAG, "Could not remove temporary file: " + file.getName());
        }
    }

    private boolean isAllowedWebAsset(String fileName) {
        return "index.html".equals(fileName)
                || "script.js".equals(fileName)
                || "style.css".equals(fileName);
    }

    private boolean deleteDirectory(File directory) {
        if (!directory.exists()) {
            return true;
        }
        File[] children = directory.listFiles();
        if (children == null && directory.isDirectory()) {
            return false;
        }
        if (children != null) {
            for (File child : children) {
                if (!deleteDirectory(child)) {
                    return false;
                }
            }
        }
        return directory.delete();
    }

    private Map<String, String> readHeaders(InputStream input) throws IOException {
        Map<String, String> headers = new HashMap<>();
        int totalBytes = 0;
        while (true) {
            String line = readLine(input, MAX_HEADER_BYTES);
            if (line == null) {
                return null;
            }
            totalBytes += line.length() + 2;
            if (totalBytes > MAX_HEADER_BYTES) {
                return null;
            }
            if (line.isEmpty()) {
                return headers;
            }

            int separator = line.indexOf(':');
            if (separator <= 0) {
                throw new IOException("Malformed HTTP header");
            }
            String name = line.substring(0, separator).trim().toLowerCase(Locale.ROOT);
            String value = line.substring(separator + 1).trim();
            headers.put(name, value);
        }
    }

    private String readLine(InputStream input, int maxBytes) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int value;
        while ((value = input.read()) != -1) {
            if (value == '\n') {
                byte[] bytes = line.toByteArray();
                int length = bytes.length > 0 && bytes[bytes.length - 1] == '\r'
                        ? bytes.length - 1
                        : bytes.length;
                return new String(bytes, 0, length, StandardCharsets.US_ASCII);
            }
            if (line.size() >= maxBytes) {
                return null;
            }
            line.write(value);
        }
        return line.size() == 0 ? null : line.toString(StandardCharsets.US_ASCII.name());
    }

    private byte[] readBody(InputStream input, int contentLength) throws IOException {
        byte[] body = new byte[contentLength];
        int offset = 0;
        while (offset < contentLength) {
            int bytesRead = input.read(body, offset, contentLength - offset);
            if (bytesRead == -1) {
                return null;
            }
            offset += bytesRead;
        }
        return body;
    }

    private long addNotification(String sender, String message) {
        synchronized (notificationsLock) {
            long id = nextNotificationId++;
            if (notifications.size() == MAX_NOTIFICATIONS) {
                notifications.removeFirst();
            }
            notifications.addLast(new RelayNotification(id, sender, message));
            return id;
        }
    }

    private void sendResponse(
            BufferedOutputStream output,
            int status,
            String reason,
            String body
    ) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        String headers = "HTTP/1.1 " + status + " " + reason + "\r\n"
                + "Content-Type: application/json; charset=utf-8\r\n"
                + "Cache-Control: no-store\r\n"
                + "Connection: close\r\n"
                + "Content-Length: " + bytes.length + "\r\n\r\n";
        output.write(headers.getBytes(StandardCharsets.US_ASCII));
        output.write(bytes);
        output.flush();
    }
}
