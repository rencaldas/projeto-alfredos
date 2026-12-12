package dev.rencaldas.alfredos;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.widget.RemoteViews;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * Cartão fixo e silencioso com as contribuições do GitHub. É o jeito que funciona em qualquer
 * Android de mostrar o gráfico na tela de bloqueio (widgets de bloqueio dependem do aparelho).
 */
final class LockScreenCard {
    static final String CHANNEL = "lockscreen";
    private static final int NOTIFICATION_ID = 4201;
    private static final int WEEKS_SMALL = 53;
    private static final int WEEKS_BIG = 17;

    private LockScreenCard() {}

    static boolean canNotify(Context context) {
        if (Build.VERSION.SDK_INT >= 33
            && ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        return NotificationManagerCompat.from(context).areNotificationsEnabled();
    }

    private static void ensureChannel(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null || manager.getNotificationChannel(CHANNEL) != null) return;
        // Importância padrão (aparece na tela de bloqueio), mas sem som nem vibração.
        NotificationChannel channel = new NotificationChannel(CHANNEL, context.getString(R.string.channel_lockscreen), NotificationManager.IMPORTANCE_DEFAULT);
        channel.setDescription(context.getString(R.string.channel_lockscreen_description));
        channel.setSound(null, null);
        channel.enableVibration(false);
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(NotificationCompat.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    static void update(Context context) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(context);
        String user = WidgetStore.githubUser(context);
        if (!WidgetStore.githubLockScreen(context) || user.isEmpty()) {
            manager.cancel(NOTIFICATION_ID);
            return;
        }
        if (!canNotify(context)) return;
        ensureChannel(context);

        GitHubContributions.Data data = WidgetStore.githubCache(context);
        boolean night = Widgets.isNight(context);
        String total = data != null ? GitHubWidget.totalText(data.total) : "Carregando…";
        String streak = data != null ? GitHubWidget.streakText(data.streak()) : "";
        // Fechado: o ano inteiro numa faixa da altura toda. Aberto: os últimos 4 meses, com quadradinhos grandes.
        RemoteViews small = new RemoteViews(context.getPackageName(), R.layout.notification_github);
        RemoteViews big = new RemoteViews(context.getPackageName(), R.layout.notification_github_big);
        for (RemoteViews view : new RemoteViews[] { small, big }) {
            view.setTextViewText(R.id.nt_user, "@" + user);
            view.setTextViewText(R.id.nt_total, total);
        }
        big.setTextViewText(R.id.nt_streak, streak);
        if (data != null) {
            small.setImageViewBitmap(R.id.gh_graph, GitHubContributions.render(data, WEEKS_SMALL, night));
            big.setImageViewBitmap(R.id.gh_graph, GitHubContributions.render(data, WEEKS_BIG, night));
        }

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_alfredos)
            .setColor(0xFF1F7FE0)
            // Título e texto valem para leitores de tela e para quando o aparelho esconde o layout próprio.
            .setContentTitle("@" + user + " · " + total)
            .setContentText(streak)
            .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
            .setCustomContentView(small)
            .setCustomBigContentView(big)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(false)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(Widgets.openUrl(context, "https://github.com/" + user));
        try {
            manager.notify(NOTIFICATION_ID, builder.build());
        } catch (SecurityException denied) {
            // Permissão retirada entre a checagem e o aviso.
        }
    }
}
