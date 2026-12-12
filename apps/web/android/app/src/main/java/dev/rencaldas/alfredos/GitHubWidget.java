package dev.rencaldas.alfredos;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;
import android.text.format.DateFormat;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.util.Date;
import java.util.Locale;

/** Contribuições do GitHub, na tela inicial e (onde o Android permite) na tela de bloqueio. */
public class GitHubWidget extends AppWidgetProvider {
    static final long STALE_MS = 30 * 60_000L;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context, manager.getAppWidgetOptions(id)));
        GitHubRefresh.schedule(context);
        GitHubContributions.Data cache = WidgetStore.githubCache(context);
        if (cache == null || System.currentTimeMillis() - cache.fetchedAt > STALE_MS) {
            PendingResult pending = goAsync();
            new Thread(() -> {
                try {
                    GitHubRefresh.refreshNow(context);
                } finally {
                    pending.finish();
                }
            }, "alfredos-github").start();
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, build(context, options));
    }

    @Override
    public void onDisabled(Context context) {
        GitHubRefresh.schedule(context);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : Widgets.ids(context, GitHubWidget.class)) {
            manager.updateAppWidget(id, build(context, manager.getAppWidgetOptions(id)));
        }
    }

    /** Quantas semanas cabem, mantendo os quadradinhos do tamanho que a altura permite. */
    private static int weeksFor(Bundle options) {
        int width = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250) : 250;
        int height = options != null ? options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110) : 110;
        float graphHeight = Math.max(40, height - 24 - 44);
        float graphWidth = Math.max(80, width - 24);
        int weeks = (int) Math.floor(graphWidth / (graphHeight / 7f));
        return Math.max(8, Math.min(53, weeks));
    }

    static String totalText(int total) {
        String number = NumberFormat.getIntegerInstance(new Locale("pt", "BR")).format(total);
        return number + (total == 1 ? " contribuição no ano" : " contribuições no ano");
    }

    static String streakText(int streak) {
        if (streak <= 0) return "Sem sequência ativa";
        return "Sequência de " + streak + (streak == 1 ? " dia" : " dias");
    }

    static RemoteViews build(Context context, Bundle options) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_github);
        String user = WidgetStore.githubUser(context);
        if (user.isEmpty()) {
            views.setTextViewText(R.id.gh_user, "Contribuições no GitHub");
            views.setTextViewText(R.id.gh_total, "");
            views.setTextViewText(R.id.gh_streak, "Toque para escolher o usuário");
            views.setTextViewText(R.id.gh_updated, "");
            views.setImageViewResource(R.id.gh_graph, 0);
            views.setOnClickPendingIntent(android.R.id.background, Widgets.openApp(context, "ajustes"));
            return views;
        }

        views.setTextViewText(R.id.gh_user, "@" + user);
        views.setOnClickPendingIntent(android.R.id.background, Widgets.openUrl(context, "https://github.com/" + user));
        GitHubContributions.Data data = WidgetStore.githubCache(context);
        if (data == null) {
            views.setTextViewText(R.id.gh_total, "Carregando…");
            views.setTextViewText(R.id.gh_streak, "");
            views.setTextViewText(R.id.gh_updated, "");
            views.setImageViewResource(R.id.gh_graph, 0);
            return views;
        }
        views.setTextViewText(R.id.gh_total, totalText(data.total));
        views.setTextViewText(R.id.gh_streak, streakText(data.streak()));
        views.setTextViewText(R.id.gh_updated, "atualizado " + DateFormat.getTimeFormat(context).format(new Date(data.fetchedAt)));
        views.setImageViewBitmap(R.id.gh_graph, GitHubContributions.render(data, weeksFor(options), Widgets.isNight(context)));
        return views;
    }
}
