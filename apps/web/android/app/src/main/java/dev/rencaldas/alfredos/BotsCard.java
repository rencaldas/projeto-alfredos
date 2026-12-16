package dev.rencaldas.alfredos;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONObject;

/** Cartão fixo com as novas do sino de cada Alfredo, para a tela de bloqueio dos celulares que não aceitam widgets nela. */
final class BotsCard {
    private static final String CHANNEL = "lockscreen_bots";
    private static final int NOTIFICATION_ID = 4202;

    private BotsCard() {}

    private static void ensureChannel(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, context.getString(R.string.channel_lockscreen_bots), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(context.getString(R.string.channel_lockscreen_bots_description));
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    static void update(Context context) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        JSONObject snapshot = BotNews.bell(WidgetStore.snapshot(context));
        int total = BotNews.total(snapshot);
        if (!WidgetStore.botsLockScreen(context) || total == 0) {
            manager.cancel(NOTIFICATION_ID);
            return;
        }
        if (!LockScreenCard.canNotify(context)) return;
        ensureChannel(context);

        RemoteViews small = new RemoteViews(context.getPackageName(), R.layout.notification_bots);
        RemoteViews big = new RemoteViews(context.getPackageName(), R.layout.notification_bots_big);
        for (String bot : Widgets.BOTS) {
            int count = BotNews.count(snapshot, bot);
            small.setViewVisibility(Widgets.cellId(bot), count > 0 ? View.VISIBLE : View.GONE);
            if (count == 0) continue;
            small.setTextViewText(Widgets.countId(bot), Widgets.shortCount(count));
            small.setContentDescription(Widgets.cellId(bot), Widgets.label(bot) + ": " + Widgets.news(count));

            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.notification_bots_row);
            String time = Widgets.shortTime(context, BotNews.latestAt(snapshot, bot));
            row.setInt(R.id.nb_badge, "setBackgroundResource", Widgets.badge(bot));
            row.setImageViewResource(R.id.nb_badge, Widgets.icon(bot));
            row.setTextViewText(R.id.nb_name, Widgets.label(bot) + " · " + Widgets.news(count) + (time.isEmpty() ? "" : " · " + time));
            row.setTextViewText(R.id.nb_title, BotNews.headline(snapshot, bot));
            row.setOnClickPendingIntent(R.id.nb_row, Widgets.openApp(context, BotNews.route(snapshot, bot)));
            big.addView(R.id.nb_rows, row);
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_alfredos)
            .setColor(0xFF1F7FE0)
            .setContentTitle(Widgets.news(total) + " dos Alfredos")
            .setContentText(snapshot.optString("line"))
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(small)
            .setCustomBigContentView(big)
            .setGroup("alfredos_novidades")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(Widgets.openApp(context, "caixa?filtro=nao-lidas"));
        try {
            manager.notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException denied) {
        }
    }
}
