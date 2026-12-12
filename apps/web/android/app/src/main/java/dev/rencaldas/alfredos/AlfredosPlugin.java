package dev.rencaldas.alfredos;

import android.security.keystore.KeyPermanentlyInvalidatedException;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import javax.crypto.Cipher;

/** Ponte nativa do app: biometria e cofre da sessão. */
@CapacitorPlugin(name = "Alfredos")
public class AlfredosPlugin extends Plugin {
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    private SecureVault vault;

    @Override
    public void load() {
        vault = new SecureVault(getContext());
    }

    @PluginMethod
    public void biometricStatus(PluginCall call) {
        int result = BiometricManager.from(getContext()).canAuthenticate(STRONG);
        JSObject out = new JSObject();
        out.put("available", result == BiometricManager.BIOMETRIC_SUCCESS);
        out.put("needsEnrollment", result == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED);
        call.resolve(out);
    }

    @PluginMethod
    public void vaultStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("hasData", vault.hasData());
        call.resolve(out);
    }

    @PluginMethod
    public void vaultWrite(PluginCall call) {
        String value = call.getString("value");
        if (value == null) {
            call.reject("Nada para guardar", "invalid");
            return;
        }
        try {
            vault.write(value);
            call.resolve();
        } catch (Exception error) {
            call.reject("Não foi possível guardar a sessão", "write_failed", error);
        }
    }

    @PluginMethod
    public void vaultClear(PluginCall call) {
        vault.clear();
        call.resolve();
    }

    @PluginMethod
    public void vaultRead(PluginCall call) {
        if (!vault.hasData()) {
            call.reject("Cofre vazio", "empty");
            return;
        }
        Cipher cipher;
        try {
            cipher = vault.decryptCipher();
        } catch (KeyPermanentlyInvalidatedException error) {
            vault.reset();
            call.reject("As digitais do aparelho mudaram", "invalidated");
            return;
        } catch (Exception error) {
            vault.reset();
            call.reject("Não foi possível abrir o cofre", "invalidated", error);
            return;
        }
        prompt(call, new BiometricPrompt.CryptoObject(cipher), result -> {
            try {
                BiometricPrompt.CryptoObject crypto = result.getCryptoObject();
                if (crypto == null || crypto.getCipher() == null) throw new IllegalStateException("Sem cifra autorizada");
                JSObject out = new JSObject();
                out.put("value", vault.read(crypto.getCipher()));
                call.resolve(out);
            } catch (Exception error) {
                call.reject("Não foi possível ler a sessão", "error", error);
            }
        });
    }

    /** Só confirma que é o dono (usado ao voltar para o app depois de um tempo). */
    @PluginMethod
    public void biometricConfirm(PluginCall call) {
        prompt(call, null, result -> call.resolve());
    }

    private interface Success {
        void run(BiometricPrompt.AuthenticationResult result);
    }

    private void prompt(PluginCall call, BiometricPrompt.CryptoObject crypto, Success success) {
        FragmentActivity activity = getActivity();
        if (activity == null) {
            call.reject("App em segundo plano", "error");
            return;
        }
        String title = call.getString("title", "Entrar nos Alfredos");
        String subtitle = call.getString("subtitle", "Use a sua digital");
        String cancel = call.getString("cancel", "Cancelar");
        activity.runOnUiThread(() -> {
            BiometricPrompt prompt = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                    success.run(result);
                }

                @Override
                public void onAuthenticationError(int code, CharSequence message) {
                    boolean cancelled = code == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                        || code == BiometricPrompt.ERROR_USER_CANCELED
                        || code == BiometricPrompt.ERROR_CANCELED;
                    boolean lockout = code == BiometricPrompt.ERROR_LOCKOUT || code == BiometricPrompt.ERROR_LOCKOUT_PERMANENT;
                    call.reject(message.toString(), cancelled ? "cancel" : lockout ? "lockout" : "error");
                }
                // onAuthenticationFailed: uma tentativa errada; a janela continua aberta para tentar de novo.
            });
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle(subtitle)
                .setNegativeButtonText(cancel)
                .setAllowedAuthenticators(STRONG)
                .setConfirmationRequired(false)
                .build();
            if (crypto != null) prompt.authenticate(info, crypto);
            else prompt.authenticate(info);
        });
    }
}
