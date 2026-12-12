package dev.rencaldas.alfredos;

import android.Manifest;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.provider.Settings;
import android.os.PowerManager;
import android.net.Uri;
import android.util.Base64;
import android.os.Build;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;
import javax.crypto.Cipher;

/** Ponte nativa do app: biometria, cofre da sessão, widgets e permissão de avisos. */
@CapacitorPlugin(
    name = "Alfredos",
    permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class AlfredosPlugin extends Plugin {
    private static final int STRONG = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    private SecureVault vault;

    @Override
    public void load() {
        vault = new SecureVault(getContext());
        // Rearma a atualização do GitHub (alarmes somem quando o aparelho reinicia).
        GitHubRefresh.schedule(getContext());
        // Os canais de cada Alfredo já aparecem nos ajustes do Android antes do primeiro aviso.
        PushService.ensureChannels(getContext());
        PushService.clearNewsSummary(getContext());
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        // Abriu o app: o resumo "N notícias novas" recomeça a contar.
        PushService.clearNewsSummary(getContext());
    }

    /** Chave deste aparelho (vinda de register_device): ações da notificação e texto completo de vagas e alertas. */
    @PluginMethod
    public void pushKey(PluginCall call) {
        String key = call.getString("key", "");
        String url = call.getString("url", "");
        String token = call.getString("token", "");
        if (key.isEmpty()) {
            PushPrefs.clearDevice(getContext());
            call.resolve();
            return;
        }
        if (!key.matches("^[0-9a-f]{64}$") || !url.startsWith("https://") || token.length() < 20) {
            call.reject("Chave do aparelho inválida", "invalid");
            return;
        }
        PushPrefs.setDevice(getContext(), key, url, token);
        call.resolve();
    }

    private JSObject quietStatus() {
        Context context = getContext();
        JSObject out = new JSObject();
        out.put("enabled", PushPrefs.quietEnabled(context));
        out.put("start", PushPrefs.quietStart(context));
        out.put("end", PushPrefs.quietEnd(context));
        out.put("sentinel", PushPrefs.sentinelBreaksQuiet(context));
        return out;
    }

    @PluginMethod
    public void quietHours(PluginCall call) {
        call.resolve(quietStatus());
    }

    /** Horário silencioso: liga/desliga, horas de início e fim e se o alerta alto do Sentinela fura. */
    @PluginMethod
    public void setQuietHours(PluginCall call) {
        Context context = getContext();
        PushPrefs.setQuiet(context,
            Boolean.TRUE.equals(call.getBoolean("enabled", PushPrefs.quietEnabled(context))),
            call.getInt("start", PushPrefs.quietStart(context)),
            call.getInt("end", PushPrefs.quietEnd(context)),
            Boolean.TRUE.equals(call.getBoolean("sentinel", PushPrefs.sentinelBreaksQuiet(context))));
        call.resolve(quietStatus());
    }

    /** Se o Android pode atrasar os avisos para economizar bateria (Samsung costuma fazer isso). */
    @PluginMethod
    public void batteryStatus(PluginCall call) {
        PowerManager power = getContext().getSystemService(PowerManager.class);
        JSObject out = new JSObject();
        out.put("unrestricted", power != null && power.isIgnoringBatteryOptimizations(getContext().getPackageName()));
        call.resolve(out);
    }

    /** Abre a pergunta do Android para tirar o Alfredos da economia de bateria. */
    @PluginMethod
    public void batteryRequest(PluginCall call) {
        Context context = getContext();
        // Abre a tela do app nas Configurações (lá fica "Bateria"). O pedido direto exigiria uma permissão
        // que o Play Protect bloqueia em APK instalado fora da loja.
        Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + context.getPackageName()));
        try {
            getActivity().startActivity(intent);
        } catch (Exception error) {
            // Aparelho sem essa tela: abre a lista geral de otimização de bateria.
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception ignored) {
                call.reject("Abra Configurações › Apps › Alfredos › Bateria", "unavailable");
                return;
            }
        }
        call.resolve();
    }

    // ---- Push ----

    /** Token deste aparelho no Firebase, para o app registrar no Supabase. */
    @PluginMethod
    public void pushToken(PluginCall call) {
        Context context = getContext();
        if (FirebaseApp.getApps(context).isEmpty()) {
            call.reject("Firebase não configurado neste build", "unavailable");
            return;
        }
        FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
            String token = task.isSuccessful() ? task.getResult() : null;
            if (token == null || token.isEmpty()) {
                call.reject("Sem token do Firebase", "unavailable");
                return;
            }
            WidgetStore.prefs(context).edit().putBoolean("push_token_changed", false).apply();
            JSObject out = new JSObject();
            out.put("token", token);
            call.resolve(out);
        });
    }

    /** Abre os ajustes de notificação do app, onde cada Alfredo tem o seu canal. */
    @PluginMethod
    public void notificationSettings(PluginCall call) {
        Context context = getContext();
        PushService.ensureChannels(context);
        Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.getPackageName())
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        call.resolve();
    }

    // ---- Widgets ----

    /** Recebe o resumo da caixa (ver src/lib/widgets.ts) e redesenha os widgets. */
    @PluginMethod
    public void widgetsUpdate(PluginCall call) {
        JSObject snapshot = call.getObject("snapshot");
        if (snapshot == null) {
            call.reject("Resumo ausente", "invalid");
            return;
        }
        Context context = getContext();
        WidgetStore.saveSnapshot(context, snapshot.toString());
        Widgets.refreshInbox(context);
        JSObject game = snapshot.getJSObject("game");
        String image = game != null && !game.isNull("image") ? game.optString("image", null) : null;
        new Thread(() -> {
            GameWidget.syncCover(context, image);
            GameWidget.refresh(context);
        }, "alfredos-cover").start();
        call.resolve();
    }

    @PluginMethod
    public void widgetsClear(PluginCall call) {
        WidgetStore.clearSnapshot(getContext());
        Widgets.refreshInbox(getContext());
        call.resolve();
    }

    private static Class<?> widgetClass(String kind) {
        if (kind == null) return null;
        switch (kind) {
            case "summary": return SummaryWidget.class;
            case "game": return GameWidget.class;
            case "inbox": return InboxWidget.class;
            case "github": return GitHubWidget.class;
            default: return null;
        }
    }

    @PluginMethod
    public void widgetsStatus(PluginCall call) {
        Context context = getContext();
        JSObject placed = new JSObject();
        for (String kind : new String[] { "summary", "game", "inbox", "github" }) {
            placed.put(kind, Widgets.ids(context, widgetClass(kind)).length);
        }
        JSObject out = new JSObject();
        out.put("pinSupported", AppWidgetManager.getInstance(context).isRequestPinAppWidgetSupported());
        out.put("placed", placed);
        call.resolve(out);
    }

    /** Pede ao launcher para colocar o widget na tela inicial (o Android mostra a confirmação). */
    @PluginMethod
    public void widgetsPin(PluginCall call) {
        Class<?> provider = widgetClass(call.getString("kind"));
        if (provider == null) {
            call.reject("Widget desconhecido", "invalid");
            return;
        }
        AppWidgetManager manager = AppWidgetManager.getInstance(getContext());
        JSObject out = new JSObject();
        out.put("requested", manager.isRequestPinAppWidgetSupported()
            && manager.requestPinAppWidget(new ComponentName(getContext(), provider), null, null));
        call.resolve(out);
    }

    /** Usuário do GitHub para o widget e se o gráfico também fica na tela de bloqueio. */
    @PluginMethod
    public void githubConfig(PluginCall call) {
        String user = call.getString("username", "").trim();
        if (!user.isEmpty() && !GitHubContributions.USERNAME.matcher(user).matches()) {
            call.reject("Usuário do GitHub inválido", "invalid");
            return;
        }
        Context context = getContext();
        boolean lockScreen = Boolean.TRUE.equals(call.getBoolean("lockScreen", false));
        boolean changed = !user.equalsIgnoreCase(WidgetStore.githubUser(context)) || lockScreen != WidgetStore.githubLockScreen(context);
        WidgetStore.setGithub(context, user, lockScreen);
        GitHubRefresh.schedule(context);
        GitHubContributions.Data cache = WidgetStore.githubCache(context);
        if (changed || cache == null || System.currentTimeMillis() - cache.fetchedAt > GitHubWidget.STALE_MS) {
            new Thread(() -> GitHubRefresh.refreshNow(context), "alfredos-github").start();
        } else {
            GitHubWidget.refresh(context);
            LockScreenCard.update(context);
        }
        call.resolve();
    }

    // ---- Gráfico do GitHub no papel de parede da tela de bloqueio ----

    private JSObject wallpaperStatus(String result) {
        Context context = getContext();
        JSObject out = new JSObject();
        out.put("enabled", LockWallpaper.enabled(context));
        out.put("position", LockWallpaper.position(context));
        out.put("weeks", LockWallpaper.weeks(context));
        out.put("hasPhoto", LockWallpaper.hasPhoto(context));
        if (result != null) out.put("result", result);
        return out;
    }

    @PluginMethod
    public void lockWallpaperStatus(PluginCall call) {
        call.resolve(wallpaperStatus(null));
    }

    /** Liga ou desliga e escolhe a altura do gráfico (top, middle ou bottom). */
    @PluginMethod
    public void lockWallpaper(PluginCall call) {
        Context context = getContext();
        boolean on = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        String position = LockWallpaper.normalizePosition(call.getString("position", LockWallpaper.position(context)));
        int weeks = LockWallpaper.normalizeWeeks(call.getInt("weeks", LockWallpaper.weeks(context)));
        boolean was = LockWallpaper.enabled(context);
        if (on && WidgetStore.githubUser(context).isEmpty()) {
            call.reject("Salve o usuário do GitHub primeiro", "no_user");
            return;
        }
        LockWallpaper.configure(context, on, position, weeks);
        GitHubRefresh.schedule(context);
        new Thread(() -> {
            String result;
            if (on) {
                if (WidgetStore.githubCache(context) == null) {
                    try {
                        WidgetStore.setGithubCache(context, GitHubContributions.fetch(WidgetStore.githubUser(context)));
                    } catch (Exception error) {
                        // Sem rede: aplica quando a próxima atualização trouxer o gráfico.
                    }
                }
                result = LockWallpaper.update(context, true);
            } else {
                if (was) LockWallpaper.remove(context);
                result = "off";
            }
            call.resolve(wallpaperStatus(result));
        }, "alfredos-wallpaper").start();
    }

    /** Foto de fundo, já reduzida pelo app, em base64; sem {@code data}, volta ao fundo do app. */
    @PluginMethod
    public void lockWallpaperPhoto(PluginCall call) {
        Context context = getContext();
        String data = call.getString("data", null);
        new Thread(() -> {
            try {
                LockWallpaper.setPhoto(context, data == null || data.isEmpty() ? null : Base64.decode(data, Base64.DEFAULT));
            } catch (Exception error) {
                call.reject("Não foi possível usar essa foto", "invalid");
                return;
            }
            call.resolve(wallpaperStatus(LockWallpaper.update(context, true)));
        }, "alfredos-wallpaper").start();
    }

    // ---- Permissão de avisos (Android 13+) ----

    @PluginMethod
    public void notificationsStatus(PluginCall call) {
        resolveNotifications(call);
    }

    @PluginMethod
    public void notificationsRequest(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            resolveNotifications(call);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationsResult");
    }

    @PermissionCallback
    private void notificationsResult(PluginCall call) {
        resolveNotifications(call);
        LockScreenCard.update(getContext());
    }

    private void resolveNotifications(PluginCall call) {
        JSObject out = new JSObject();
        out.put("granted", LockScreenCard.canNotify(getContext()));
        out.put("enabled", NotificationManagerCompat.from(getContext()).areNotificationsEnabled());
        call.resolve(out);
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
