package com.painel.android;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class WifiCredentialStore {
    static final String DEFAULT_SSID = "SITIO SAO JOSE AP1";

    private static final String PREFERENCES = "wifi_credentials";
    private static final String DATA_KEY = "encrypted_credentials";
    private static final String KEY_ALIAS = "painel_wifi_credentials";
    private static final int GCM_TAG_BITS = 128;
    private static final Pattern WPA_HEX_KEY = Pattern.compile("[a-fA-F0-9]{64}");
    private static final Pattern WEP_HEX_KEY = Pattern.compile("(?:[a-fA-F0-9]{10}|[a-fA-F0-9]{26})");

    static final class Credentials {
        final String ssid;
        final String password;
        final String security;

        Credentials(String ssid, String password, String security) {
            this.ssid = ssid;
            this.password = password;
            this.security = security;
        }
    }

    private final SharedPreferences preferences;

    WifiCredentialStore(Context context) {
        preferences = context.getApplicationContext()
                .getSharedPreferences(PREFERENCES, Context.MODE_PRIVATE);
    }

    Credentials load() throws GeneralSecurityException, JSONException {
        String encoded = preferences.getString(DATA_KEY, null);
        if (encoded == null) {
            return null;
        }
        int separator = encoded.indexOf('.');
        if (separator <= 0 || separator == encoded.length() - 1) {
            throw new GeneralSecurityException("Stored Wi-Fi credentials are malformed.");
        }
        try {
            byte[] iv = Base64.decode(encoded.substring(0, separator), Base64.NO_WRAP);
            byte[] encrypted = Base64.decode(encoded.substring(separator + 1), Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(GCM_TAG_BITS, iv));
            JSONObject data = new JSONObject(new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8));
            return new Credentials(
                    data.getString("ssid"),
                    data.getString("password"),
                    data.getString("security"));
        } catch (IllegalArgumentException error) {
            throw new GeneralSecurityException("Stored Wi-Fi credentials are malformed.", error);
        }
    }

    void save(Credentials credentials) throws GeneralSecurityException, JSONException {
        JSONObject data = new JSONObject()
                .put("ssid", credentials.ssid)
                .put("password", credentials.password)
                .put("security", credentials.security);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
        byte[] encrypted = cipher.doFinal(data.toString().getBytes(StandardCharsets.UTF_8));
        String encoded = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP)
                + "."
                + Base64.encodeToString(encrypted, Base64.NO_WRAP);
        if (!preferences.edit().putString(DATA_KEY, encoded).commit()) {
            throw new GeneralSecurityException("Could not save Wi-Fi credentials.");
        }
    }

    static String validationError(String ssid, String password, String security) {
        if (ssid == null || ssid.isEmpty()) {
            return "Informe o nome da rede Wi-Fi.";
        }
        if (ssid.getBytes(StandardCharsets.UTF_8).length > 32) {
            return "O nome da rede deve ter até 32 bytes.";
        }
        if ("nopass".equals(security)) {
            return null;
        }
        if (password == null || password.isEmpty()) {
            return "Informe a senha do Wi-Fi.";
        }
        int passwordBytes = password.getBytes(StandardCharsets.UTF_8).length;
        if ("WPA".equals(security)) {
            if ((passwordBytes >= 8 && passwordBytes <= 63)
                    || WPA_HEX_KEY.matcher(password).matches()) {
                return null;
            }
            return "A senha WPA deve ter de 8 a 63 bytes ou 64 dígitos hexadecimais.";
        }
        if ("WEP".equals(security)) {
            boolean printableAscii = isPrintableAscii(password);
            if ((printableAscii && (password.length() == 5 || password.length() == 13))
                    || WEP_HEX_KEY.matcher(password).matches()) {
                return null;
            }
            return "A senha WEP deve ter 5 ou 13 caracteres, ou 10 ou 26 dígitos hexadecimais.";
        }
        return "Tipo de segurança Wi-Fi inválido.";
    }

    private static boolean isPrintableAscii(String value) {
        for (int i = 0; i < value.length(); i++) {
            if (value.charAt(i) < 0x20 || value.charAt(i) > 0x7e) {
                return false;
            }
        }
        return true;
    }

    private static SecretKey getOrCreateKey() throws GeneralSecurityException {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        try {
            keyStore.load(null);
        } catch (java.io.IOException error) {
            throw new GeneralSecurityException("Could not access Android Keystore.", error);
        } catch (java.security.cert.CertificateException error) {
            throw new GeneralSecurityException("Could not access Android Keystore.", error);
        }

        java.security.Key existing = keyStore.getKey(KEY_ALIAS, null);
        if (existing instanceof SecretKey) {
            return (SecretKey) existing;
        }

        KeyGenerator generator = KeyGenerator.getInstance(
                KeyProperties.KEY_ALGORITHM_AES,
                "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build());
        return generator.generateKey();
    }
}
