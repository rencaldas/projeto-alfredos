package dev.rencaldas.alfredos;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Recebe o push (só dados, ver supabase/functions/_shared/push.mjs) e monta a notificação aqui.
 * Cada Alfredo tem o seu canal: dá para silenciar ou desligar um deles nos ajustes do Android.
 */
public class PushService extends FirebaseMessagingService {
    private static final Pattern MESSAGE_ID = Pattern.compile("^[0-9a-fA-F-]{36}$");
    private static final int MAX_IMAGE_BYTES = 4 * 1024 * 1024;

    /** Canal de cada Alfredo: id, nome, descrição e importância. */
    private static final String[][] CHANNELS = {
        { "push_sentinela", "Alertas de segurança", "Vulnerabilidades e atualizações dos seus repositórios", String.valueOf(NotificationManager.IMPORTANCE_HIGH) },
        { "push_secretario", "Vagas", "Vagas novas selecionadas pelo Secretário", String.valueOf(NotificationManager.IMPORTANCE_DEFAULT) },
        { "push_gamer", "Jogos grátis", "Jogos que ficaram grátis para resgatar", String.valueOf(NotificationManager.IMPORTANCE_DEFAULT) },
        { "push_jornalista", "Notícias", "Notícias de tecnologia, sem som", String.valueOf(NotificationManager.IMPORTANCE_LOW) }
    };

    @Override
    public void onNewToken(@NonNull String token) {
        // O token novo é registrado no Supabase pelo app, na próxima vez que abrir com login.
        WidgetStore.prefs(this).edit().putBoolean("push_token_changed", true).apply();
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remote) {
        Map<String, String> data = remote.getData();
        String bot = data.get("bot");
        String channel = channelFor(bot);
        if (channel == null || !LockScreenCard.canNotify(this)) return;
        ensureChannels(this);

        String id = data.get("message_id");
        String route = id != null && MESSAGE_ID.matcher(id).matches() ? "m/" + id : "caixa";
        String title = orDefault(data.get("title"), "Nova mensagem do Alfredo");
        String body = orDefault(data.get("body"), "Toque para abrir.");
        boolean isPublic = "jornalista".equals(bot) || "gamer".equals(bot);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channel)
            .setSmallIcon(R.drawable.ic_stat_alfredos)
            .setColor(colorFor(bot))
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setGroup("alfredos_" + bot)
            .setCategory("sentinela".equals(bot) ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_MESSAGE)
            // Vagas e alertas nunca trazem detalhe, mas mesmo o texto genérico fica oculto com a tela bloqueada.
            .setVisibility(isPublic ? NotificationCompat.VISIBILITY_PUBLIC : NotificationCompat.VISIBILITY_PRIVATE)
            .setContentIntent(Widgets.openApp(this, route));

        Bitmap image = isPublic ? download(data.get("image")) : null;
        if (image != null) {
            builder.setLargeIcon(image).setStyle(new NotificationCompat.BigPictureStyle().bigPicture(image).bigLargeIcon((Bitmap) null).setSummaryText(body));
        }

        try {
            NotificationManagerCompat.from(this).notify(route, 0, builder.build());
        } catch (SecurityException denied) {
            // Permissão retirada entre a checagem e o aviso.
        }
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

    /** Capa do jogo ou imagem da notícia: só https, até 4 MB, reduzida para caber na notificação. */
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
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            int sample = 1;
            while (bounds.outWidth / (sample * 2) >= 720) sample *= 2;
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = sample;
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        } catch (Exception error) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
