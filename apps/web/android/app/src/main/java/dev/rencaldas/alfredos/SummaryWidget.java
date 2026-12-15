package dev.rencaldas.alfredos;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

public class SummaryWidget extends AppWidgetProvider {
    private static final int TALL_DP = 100;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context, manager.getAppWidgetOptions(id)));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, build(context, options));
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (int id : Widgets.ids(context, SummaryWidget.class)) {
            manager.updateAppWidget(id, build(context, manager.getAppWidgetOptions(id)));
        }
    }

    static RemoteViews build(Context context, Bundle options) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_summary);
        JSONObject snapshot = WidgetStore.snapshot(context);
        JSONObject counts = snapshot != null ? snapshot.optJSONObject("counts") : null;

        for (String bot : Widgets.BOTS) {
            views.setViewVisibility(Widgets.cellId(bot), BotNews.allowed(snapshot, bot) ? View.VISIBLE : View.GONE);
            int count = counts != null ? counts.optInt(bot, 0) : 0;
            views.setTextViewText(Widgets.countId(bot), String.valueOf(count));
            views.setContentDescription(Widgets.cellId(bot), Widgets.label(bot) + ": " + Widgets.news(count));
            views.setOnClickPendingIntent(Widgets.cellId(bot), Widgets.openApp(context, "caixa/" + Widgets.slug(bot) + "?filtro=nao-lidas"));
        }

        boolean tall = options != null && options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) >= TALL_DP;
        views.setViewVisibility(R.id.summary_header, tall ? View.VISIBLE : View.GONE);
        String line = snapshot != null ? snapshot.optString("line", "") : "";
        views.setTextViewText(R.id.summary_line, line.isEmpty() ? "Abra o app para ver as novidades." : line);
        views.setOnClickPendingIntent(R.id.summary_header, Widgets.openApp(context, null));
        return views;
    }
}
