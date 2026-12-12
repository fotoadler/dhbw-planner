package de.dhbw.capacitor.securestorage;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.Context;
import android.content.Intent;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

@CapacitorPlugin(name = "SecureStorage")
public class SecureStoragePlugin extends Plugin {
    private static final String ANDROID_KEY_STORE = "AndroidKeyStore";
    private static final String KEY_ALIAS = "de.dhbw.raplaplan.secure-storage.v1";
    private static final String PREFS_NAME = "dhbw_secure_storage";
    private static final String IV_SEPARATOR = ".";

    @PluginMethod
    public void set(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || key.trim().isEmpty() || value == null) {
            call.reject("A storage key and value are required");
            return;
        }

        try {
            String encrypted = encrypt(value);
            if (!preferences().edit().putString(key, encrypted).commit()) {
                call.reject("Unable to persist secure value");
                return;
            }
            call.resolve();
        } catch (GeneralSecurityException error) {
            call.reject("Unable to protect secure value", error);
        }
    }

    @PluginMethod
    public void get(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.trim().isEmpty()) {
            call.reject("A storage key is required");
            return;
        }

        String encrypted = preferences().getString(key, null);
        JSObject result = new JSObject();
        try {
            result.put("value", encrypted == null ? null : decrypt(encrypted));
            call.resolve(result);
        } catch (GeneralSecurityException error) {
            call.reject("Unable to read secure value", "SECURE_VALUE_UNREADABLE", error);
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String key = call.getString("key");
        if (key == null || key.trim().isEmpty()) {
            call.reject("A storage key is required");
            return;
        }

        preferences().edit().remove(key).apply();
        call.resolve();
    }

    @PluginMethod
    public void authenticateDevice(PluginCall call) {
        Activity activity = getActivity();
        activity.runOnUiThread(() -> {
            KeyguardManager keyguard = activity.getSystemService(KeyguardManager.class);
            if (keyguard == null || !keyguard.isDeviceSecure()) {
                call.reject("No secure device lock configured", "DEVICE_LOCK_UNAVAILABLE");
                return;
            }

            String purpose = call.getString("purpose", "unlock");
            String title = switch (purpose) {
                case "enable" -> "Dualis schützen";
                case "disable" -> "Dualis-Schutz deaktivieren";
                default -> "Dualis entsperren";
            };
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                BiometricPrompt prompt = new BiometricPrompt.Builder(activity)
                    .setTitle(title)
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG
                        | BiometricManager.Authenticators.DEVICE_CREDENTIAL)
                    .build();
                prompt.authenticate(new CancellationSignal(), activity.getMainExecutor(),
                    new BiometricPrompt.AuthenticationCallback() {
                        @Override
                        public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                            resolveAuthentication(call, true);
                        }

                        @Override
                        public void onAuthenticationError(int errorCode, CharSequence error) {
                            resolveAuthentication(call, false);
                        }
                    });
                return;
            }

            Intent intent = keyguard.createConfirmDeviceCredentialIntent(title, "Bestätige deine Gerätesperre");
            if (intent == null) {
                call.reject("No secure device lock configured", "DEVICE_LOCK_UNAVAILABLE");
                return;
            }
            startActivityForResult(call, intent, "deviceAuthenticationResult");
        });
    }

    @ActivityCallback
    private void deviceAuthenticationResult(PluginCall call, ActivityResult result) {
        if (call != null) resolveAuthentication(call, result.getResultCode() == Activity.RESULT_OK);
    }

    private void resolveAuthentication(PluginCall call, boolean authenticated) {
        JSObject result = new JSObject();
        result.put("authenticated", authenticated);
        call.resolve(result);
    }

    private SharedPreferences preferences() {
        return getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    private String encrypt(String value) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        // Android Keystore requires a provider-generated IV for randomized keys.
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey());
        byte[] iv = cipher.getIV();
        byte[] ciphertext = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));

        return Base64.encodeToString(iv, Base64.NO_WRAP)
            + IV_SEPARATOR
            + Base64.encodeToString(ciphertext, Base64.NO_WRAP);
    }

    private String decrypt(String encrypted) throws GeneralSecurityException {
        String[] parts = encrypted.split("\\.", 2);
        if (parts.length != 2) {
            throw new GeneralSecurityException("Invalid secure value");
        }

        byte[] iv = Base64.decode(parts[0], Base64.DEFAULT);
        byte[] ciphertext = Base64.decode(parts[1], Base64.DEFAULT);
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), new GCMParameterSpec(128, iv));
        return new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8);
    }

    private SecretKey getOrCreateKey() throws GeneralSecurityException {
        KeyStore keyStore = KeyStore.getInstance(ANDROID_KEY_STORE);
        try {
            keyStore.load(null);
        } catch (Exception error) {
            throw new GeneralSecurityException("Unable to load Android Keystore", error);
        }

        if (keyStore.containsAlias(KEY_ALIAS)) {
            try {
                KeyStore.Entry entry = keyStore.getEntry(KEY_ALIAS, null);
                if (entry instanceof KeyStore.SecretKeyEntry) {
                    return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
                }
            } catch (Exception ignored) {
                try {
                    keyStore.deleteEntry(KEY_ALIAS);
                } catch (Exception e) {
                    // Ignore deletion error
                }
            }
        }

        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEY_STORE);
        generator.init(new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build());
        return generator.generateKey();
    }
}
