package dev.rencaldas.alfredos;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.graphics.Bitmap;
import android.service.notification.StatusBarNotification;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONObject;

public class PushService extends FirebaseMessagingService {
    private static final Pattern MESSAGE_ID = Pattern.compile("^[0-9a-fA-F-]{36}$");
    private static final int MAX_IMAGE_BYTES = 4 * 1024 * 1024;
    private static final String NEWS_SUMMARY_TAG = "jornalista_resumo";

    private static final String[][] CHANNELS = {
        { "push_sentinela", "Alertas de segurança", "Vulnerabilidades e atualizações dos seus repositórios", String.valueOf(NotificationManager.IMPORTANCE_HIGH) },
        { "push_secretario", "Vagas", "Vagas novas selecionadas pelo Secretário", String.valueOf(NotificationManager.IMPORTANCE_DEFAULT) },
        { "push_gamer", "Jogos grátis", "Jogos que ficaram grátis para resgatar", String.valueOf(NotificationManager.IMPORTANCE_DEFAULT) },
        { "push_jornalista", "Notícias", "Notícias de tecnologia, sem som", String.valueOf(NotificationManager.IMPORTANCE_LOW) },
        { "push_saude", "Saúde dos bots", "Quando a execução de um Alfredo falha", String.valueOf(NotificationManager.IMPORTANCE_LOW) }
    };

    @Override
    public void onNewToken(@NonNull String token) {
        WidgetStore.prefs(this).edit().putBoolean("push_token_changed", true).apply();
        PushPrefs.setToken(this, token);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remote) {
        // Sem a chave do aparelho, ninguém está conectado: o aviso era da conta que saiu.
        if (PushPrefs.deviceKey(this).isEmpty()) return;
        Map<String, String> data = remote.getData();
        if ("dismiss".equals(data.get("kind"))) {
            dismiss(this, data);
            return;
        }
        String bot = data.get("bot");
        boolean failure = "bot_failure".equals(data.get("kind"));
        String channel = failure ? "push_saude" : channelFor(bot);
        if (bot == null || channel == null) return;

        String id = data.get("message_id");
        boolean hasId = !failure && id != null && MESSAGE_ID.matcher(id).matches();
        String route = failure ? "" : hasId ? "m/" + id : "caixa";
        String tag = failure ? "falha_" + bot : hasId ? "m/" + id : "caixa_" + bot;
        String title = orDefault(data.get("title"), "Nova mensagem do Alfredo");
        String body = orDefault(data.get("body"), "Toque para abrir.");
        boolean isPublic = !failure && ("jornalista".equals(bot) || "gamer".equals(bot));
        // O texto completo de vagas e alertas só aparece, até com a tela desbloqueada, para quem ligou os detalhes nos Ajustes.
        boolean details = BotNews.details(WidgetStore.snapshot(this));
        JSONObject preview = !isPublic && hasId && details ? DeviceApi.preview(this, id) : null;
        String fullTitle = preview != null ? preview.optString("title") : "";
        String fullBody = preview != null ? preview.optString("body") : "";

        if (hasId) {
            long sentAt = remote.getSentTime() > 0 ? remote.getSentTime() : System.currentTimeMillis();
            WidgetStore.addNews(this, Widgets.key(bot), id, fullTitle.isEmpty() ? title : fullTitle, sentAt);
        }
        if (!LockScreenCard.canNotify(this)) return;
        ensureChannels(this);

        boolean urgentSentinel = "sentinela".equals(bot) && "high".equals(data.get("priority"));
        boolean silent = PushPrefs.quietNow(this) && !(urgentSentinel && PushPrefs.sentinelBreaksQuiet(this));

        NotificationCompat.Builder builder = base(channel, bot, silent, route).setContentTitle(title).setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setGroup("alfredos_" + bot)
            .setCategory(urgentSentinel ? NotificationCompat.CATEGORY_ALARM : failure ? NotificationCompat.CATEGORY_ERROR : NotificationCompat.CATEGORY_MESSAGE)
            .setVisibility(isPublic ? NotificationCompat.VISIBILITY_PUBLIC : NotificationCompat.VISIBILITY_PRIVATE);

        if (!isPublic && hasId) {
            builder.setPublicVersion(base(channel, bot, silent, route).setContentTitle(title).setContentText(body).build());
            if (!fullTitle.isEmpty()) {
                builder.setContentTitle(fullTitle).setContentText(fullBody).setStyle(new NotificationCompat.BigTextStyle().bigText(fullBody));
            }
        }

        if (isPublic) {
            Bitmap image = download(data.get("image"));
            if (image != null) {
                builder.setLargeIcon(image).setStyle(new NotificationCompat.BigPictureStyle().bigPicture(image).bigLargeIcon((Bitmap) null).setSummaryText(body));
            }
        }

        if (hasId) addActions(builder, bot, id, tag, data.get("url"), "discount".equals(data.get("offer")));
        if ("jornalista".equals(bot)) builder.setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY);

        try {
            NotificationManagerCompat manager = NotificationManagerCompat.from(this);
            manager.notify(tag, 0, builder.build());
            if ("jornalista".equals(bot) && !failure) manager.notify(NEWS_SUMMARY_TAG, 0, newsSummary(title, silent).build());
        } catch (SecurityException denied) {
        }
    }

    private NotificationCompat.Builder base(String channel, String bot, boolean silent, String route) {
        return new NotificationCompat.Builder(this, channel)
            .setSmallIcon(R.drawable.ic_stat_alfredos)
            .setColor(colorFor(bot))
            .setAutoCancel(true)
            .setSilent(silent)
            .setContentIntent(Widgets.openApp(this, route));
    }

    private void addActions(NotificationCompat.Builder builder, String bot, String id, String tag, String url, boolean sale) {
        boolean canWrite = !PushPrefs.deviceKey(this).isEmpty();
        if ("gamer".equals(bot) && url != null && url.startsWith("https://")) {
            builder.addAction(0, sale ? "Ver oferta" : "Resgatar", Widgets.openUrl(this, url));
        }
        if (canWrite && "secretario".equals(bot)) {
            builder.addAction(0, "Mais tarde", NotificationActionReceiver.intent(this, id, "saved", tag));
        }
        if (canWrite) builder.addAction(0, "Marcar como lida", NotificationActionReceiver.intent(this, id, "read", tag));
    }

    private NotificationCompat.Builder newsSummary(String headline, boolean silent) {
        List<String> lines = PushPrefs.addNewsLine(this, headline);
        int count = PushPrefs.newsCount(this);
        String title = count == 1 ? "1 notícia nova" : count + " notícias novas";
        NotificationCompat.InboxStyle style = new NotificationCompat.InboxStyle().setSummaryText("Alfredo Jornalista");
        for (String line : lines) style.addLine(line);
        PendingIntent open = Widgets.openApp(this, "caixa/jornalista");
        return new NotificationCompat.Builder(this, "push_jornalista")
            .setSmallIcon(R.drawable.ic_stat_alfredos)
            .setColor(colorFor("jornalista"))
            .setContentTitle(title)
            .setContentText(lines.isEmpty() ? "" : lines.get(0))
            .setStyle(style)
            .setGroup("alfredos_jornalista")
            .setGroupSummary(true)
            .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_SUMMARY)
            .setOnlyAlertOnce(true)
            .setSilent(silent)
            .setAutoCancel(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(open);
    }

    static void ensureChannels(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        for (String[] spec : CHANNELS) {
            if (manager.getNotificationChannel(spec[0]) != null) continue;
            NotificationChannel channel = new NotificationChannel(spec[0], spec[1], Integer.parseInt(spec[3]));
            channel.setDescription(spec[2]);
            manager.createNotificationChannel(channel);
        }
    }

    static void dismiss(Context context, Map<String, String> data) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        NotificationManager system = context.getSystemService(NotificationManager.class);
        StatusBarNotification[] active = system != null ? system.getActiveNotifications() : new StatusBarNotification[0];
        Set<String> gone = new HashSet<>();
        Set<String> read = new HashSet<>();
        boolean all = "1".equals(data.get("all"));

        if (all) {
            for (StatusBarNotification item : active) {
                String tag = item.getTag();
                if (tag != null && tag.startsWith("m/")) gone.add(tag);
            }
        } else {
            for (String id : orDefault(data.get("ids"), "").split(",")) {
                if (!MESSAGE_ID.matcher(id).matches()) continue;
                gone.add("m/" + id);
                read.add(id);
            }
        }
        for (String tag : gone) manager.cancel(tag, 0);
        WidgetStore.removeNews(context, all ? null : read);

        boolean newsLeft = false;
        for (StatusBarNotification item : active) {
            String tag = item.getTag();
            if (tag == null || gone.contains(tag) || NEWS_SUMMARY_TAG.equals(tag)) continue;
            if ("alfredos_jornalista".equals(item.getNotification().getGroup())) newsLeft = true;
        }
        if (!newsLeft) clearNewsSummary(context);
    }

    /** Ao sair da conta, some tudo o que ela mostrou na barra de avisos. */
    static void clearAll(Context context) {
        NotificationManager system = context.getSystemService(NotificationManager.class);
        if (system != null) {
            for (StatusBarNotification item : system.getActiveNotifications()) {
                if (item.getTag() != null) system.cancel(item.getTag(), item.getId());
            }
        }
        clearNewsSummary(context);
    }

    static void clearNewsSummary(Context context) {
        PushPrefs.clearNews(context);
        NotificationManagerCompat.from(context).cancel(NEWS_SUMMARY_TAG, 0);
    }

    private static String channelFor(String bot) {
        if (bot == null) return null;
        switch (bot) {
            case "sentinela": return "push_sentinela";
            case "secretario": return "push_secretario";
            case "gamer": return "push_gamer";
            case "jornalista": return "push_jornalista";
            default: return null;
        }
    }

    private static int colorFor(String bot) {
        switch (bot) {
            case "sentinela": return 0xFFFF4D5E;
            case "secretario": return 0xFF20C27B;
            case "gamer": return 0xFFFF4FA8;
            default: return 0xFF2F8BFF;
        }
    }

    private static String orDefault(String value, String fallback) {
        return value == null || value.trim().isEmpty() ? fallback : value;
    }

    private static Bitmap download(String url) {
        if (url == null || !url.startsWith("https://")) return null;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            connection.setInstanceFollowRedirects(true);
            if (connection.getResponseCode() != 200 || connection.getContentLength() > MAX_IMAGE_BYTES) return null;
            byte[] bytes;
            try (InputStream in = connection.getInputStream()) {
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                byte[] buffer = new byte[16384];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    if (out.size() > MAX_IMAGE_BYTES) return null;
                }
                bytes = out.toByteArray();
            }
            return Images.decode(bytes, 720);
        } catch (Exception error) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
