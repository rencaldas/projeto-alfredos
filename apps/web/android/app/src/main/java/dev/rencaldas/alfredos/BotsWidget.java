package dev.rencaldas.alfredos;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** Uma linha por Alfredo: quantas novas no sino e qual é a última. Também pode ficar na tela de bloqueio. */
public class BotsWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, build(context));
    }

    static void refresh(Context context) {
        int[] ids = Widgets.ids(context, BotsWidget.class);
        if (ids.length > 0) AppWidgetManager.getInstance(context).updateAppWidget(ids, build(context));
    }

    private static int titleId(String bot) {
        switch (bot) {
            case "game": return R.id.title_game;
            case "news": return R.id.title_news;
            case "security": return R.id.title_security;
            default: return R.id.title_job;
        }
    }

    private static int timeId(String bot) {
        switch (bot) {
            case "game": return R.id.time_game;
            case "news": return R.id.time_news;
            case "security": return R.id.time_security;
            default: return R.id.time_job;
        }
    }

    static RemoteViews build(Context context) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_bots);
        JSONObject snapshot = WidgetStore.snapshot(context);
        JSONObject bell = BotNews.bell(snapshot);
        for (String bot : Widgets.BOTS) {
            views.setViewVisibility(Widgets.cellId(bot), BotNews.allowed(snapshot, bot) ? View.VISIBLE : View.GONE);
            int count = BotNews.count(bell, bot);
            String headline = snapshot != null ? BotNews.headline(bell, bot) : "Abra o app para ver";
            views.setTextViewText(titleId(bot), headline);
            views.setTextViewText(timeId(bot), Widgets.shortTime(context, BotNews.latestAt(bell, bot)));
            views.setTextViewText(Widgets.countId(bot), Widgets.shortCount(count));
            views.setViewVisibility(Widgets.countId(bot), count > 0 ? View.VISIBLE : View.GONE);
            views.setContentDescription(Widgets.cellId(bot), Widgets.label(bot) + ": " + (count > 0 ? Widgets.news(count) + ". " : "") + headline);
            views.setOnClickPendingIntent(Widgets.cellId(bot), Widgets.openApp(context, BotNews.route(bell, bot)));
        }
        return views;
    }
}
