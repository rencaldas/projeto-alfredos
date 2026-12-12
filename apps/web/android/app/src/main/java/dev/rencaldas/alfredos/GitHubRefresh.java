package dev.rencaldas.alfredos;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;

public class GitHubRefresh extends BroadcastReceiver {
    private static final long INTERVAL = 3 * AlarmManager.INTERVAL_HOUR;

    @Override
    public void onReceive(Context context, Intent intent) {
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                refreshNow(context);
            } finally {
                pending.finish();
            }
        }, "alfredos-github").start();
    }

    static void refreshNow(Context context) {
        String user = WidgetStore.githubUser(context);
        if (!user.isEmpty()) {
            try {
                WidgetStore.setGithubCache(context, GitHubContributions.fetch(user));
            } catch (Exception error) {
            }
        }
        GitHubWidget.refresh(context);
        LockScreenCard.update(context);
        LockWallpaper.update(context, false);
    }

    private static PendingIntent alarmIntent(Context context) {
        Intent intent = new Intent(context, GitHubRefresh.class);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static void schedule(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        boolean needed = !WidgetStore.githubUser(context).isEmpty()
            && (WidgetStore.githubLockScreen(context) || LockWallpaper.enabled(context) || Widgets.ids(context, GitHubWidget.class).length > 0);
        PendingIntent intent = alarmIntent(context);
        if (needed) {
            alarms.setInexactRepeating(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + INTERVAL, INTERVAL, intent);
        } else {
            alarms.cancel(intent);
        }
    }
}
