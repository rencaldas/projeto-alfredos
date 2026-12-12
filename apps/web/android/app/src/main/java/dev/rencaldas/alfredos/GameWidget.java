package dev.rencaldas.alfredos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Locale;
import org.json.JSONObject;

/** Jogo grátis da vez: capa, prazo e botão para resgatar na loja. */
public class GameWidget extends AppWidgetProvider {
    private static final int COVER_MAX_WIDTH = 720;
    private static final int COVER_MAX_BYTES = 6 * 1024 * 1024;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews views = build(context);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    static void refresh(Context context) {
        int[] ids = Widgets.ids(context, GameWidget.class);
        if (ids.length > 0) AppWidgetManager.getInstance(context).updateAppWidget(ids, build(context));
    }

    static RemoteViews build(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_game);
        JSONObject snapshot = WidgetStore.snapshot(context);
        JSONObject game = snapshot != null ? snapshot.optJSONObject("game") : null;

        if (game == null) {
            views.setViewVisibility(R.id.game_cover, View.GONE);
            views.setViewVisibility(R.id.game_body, View.GONE);
            views.setViewVisibility(R.id.game_empty, View.VISIBLE);
            views.setOnClickPendingIntent(android.R.id.background, Widgets.openApp(context, "caixa/gamer"));
            return views;
        }

        views.setViewVisibility(R.id.game_empty, View.GONE);
        views.setViewVisibility(R.id.game_body, View.VISIBLE);
        String store = game.optString("store", "");
        views.setTextViewText(R.id.game_kicker, store.isEmpty() ? "JOGO GRÁTIS" : "JOGO GRÁTIS · " + store.toUpperCase(Locale.ROOT));
        views.setTextViewText(R.id.game_title, game.optString("title", "Jogo grátis"));
        views.setTextViewText(R.id.game_ends, endsText(game.isNull("endsAt") ? null : game.optString("endsAt", null)));

        Bitmap cover = loadCover(context);
        if (cover != null) {
            views.setImageViewBitmap(R.id.game_cover, cover);
            views.setViewVisibility(R.id.game_cover, View.VISIBLE);
        } else {
            views.setViewVisibility(R.id.game_cover, View.GONE);
        }

        PendingIntent open = Widgets.openApp(context, "m/" + Uri.encode(game.optString("id")));
        views.setOnClickPendingIntent(android.R.id.background, open);
        PendingIntent claim = Widgets.openUrl(context, game.isNull("url") ? null : game.optString("url", null));
        views.setOnClickPendingIntent(R.id.game_claim, claim != null ? claim : open);
        return views;
    }

    static String endsText(String endsAt) {
        if (endsAt == null || endsAt.isEmpty()) return "Grátis por tempo limitado";
        Instant end;
        try {
            end = OffsetDateTime.parse(endsAt).toInstant();
        } catch (Exception notOffset) {
            try {
                end = Instant.parse(endsAt);
            } catch (Exception invalid) {
                return "Grátis por tempo limitado";
            }
        }
        long hours = Duration.between(Instant.now(), end).toHours();
        if (hours < 0) return "Promoção encerrada";
        if (hours < 1) return "Termina em menos de 1 hora";
        if (hours < 24) return "Termina em " + hours + (hours == 1 ? " hora" : " horas");
        long days = hours / 24;
        return days == 1 ? "Termina amanhã" : "Termina em " + days + " dias";
    }

    private static Bitmap loadCover(Context context) {
        File file = WidgetStore.coverFile(context);
        if (file.length() == 0) return null;
        return BitmapFactory.decodeFile(file.getAbsolutePath());
    }

    /** Baixa a capa quando o jogo muda. Roda fora da thread principal. */
    static synchronized void syncCover(Context context, String url) {
        if (url == null || !url.startsWith("https://")) {
            //noinspection ResultOfMethodCallIgnored
            WidgetStore.coverFile(context).delete();
            WidgetStore.setCoverUrl(context, null);
            return;
        }
        File target = WidgetStore.coverFile(context);
        if (url.equals(WidgetStore.coverUrl(context)) && target.length() > 0) return;
        try {
            byte[] bytes = download(url);
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            BitmapFactory.Options decode = new BitmapFactory.Options();
            decode.inSampleSize = 1;
            while (bounds.outWidth / (decode.inSampleSize * 2) >= COVER_MAX_WIDTH) decode.inSampleSize *= 2;
            Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, decode);
            if (bitmap == null) return;
            if (bitmap.getWidth() > COVER_MAX_WIDTH) {
                int height = Math.round(bitmap.getHeight() * (COVER_MAX_WIDTH / (float) bitmap.getWidth()));
                bitmap = Bitmap.createScaledBitmap(bitmap, COVER_MAX_WIDTH, height, true);
            }
            // Grava ao lado e troca de uma vez: se o app morrer no meio, não sobra capa pela metade.
            File partial = new File(target.getParentFile(), target.getName() + ".part");
            boolean written;
            try (FileOutputStream out = new FileOutputStream(partial)) {
                written = bitmap.compress(Bitmap.CompressFormat.JPEG, 85, out);
            }
            if (!written || partial.length() == 0 || !partial.renameTo(target)) {
                //noinspection ResultOfMethodCallIgnored
                partial.delete();
                return;
            }
            WidgetStore.setCoverUrl(context, url);
        } catch (Exception error) {
            // Sem capa: o widget mostra o fundo do tema.
        }
    }

    private static byte[] download(String address) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(8000);
        connection.setInstanceFollowRedirects(true);
        try {
            if (connection.getResponseCode() != 200) throw new IllegalStateException("HTTP " + connection.getResponseCode());
            try (InputStream in = connection.getInputStream()) {
                java.io.ByteArrayOutputStream buffer = new java.io.ByteArrayOutputStream();
                byte[] chunk = new byte[16 * 1024];
                int read;
                while ((read = in.read(chunk)) != -1) {
                    buffer.write(chunk, 0, read);
                    if (buffer.size() > COVER_MAX_BYTES) throw new IllegalStateException("Capa grande demais");
                }
                return buffer.toByteArray();
            }
        } finally {
            connection.disconnect();
        }
    }
}
