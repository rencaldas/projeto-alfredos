package dev.rencaldas.alfredos;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** Resumo dos Alfredos: quantas novidades cada um tem. Maior, mostra também a frase do dia. */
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

    private static int countId(String bot) {
        switch (bot) {
            case "game": return R.id.count_game;
            case "news": return R.id.count_news;
            case "security": return R.id.count_security;
            default: return R.id.count_job;
        }
    }

    private static int cellId(String bot) {
        switch (bot) {
            case "game": return R.id.cell_game;
            case "news": return R.id.cell_news;
            case "security": return R.id.cell_security;
            default: return R.id.cell_job;
        }
    }

    static RemoteViews build(Context context, Bundle options) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_summary);
        JSONObject snapshot = WidgetStore.snapshot(context);
        JSONObject counts = snapshot != null ? snapshot.optJSONObject("counts") : null;

        for (String bot : Widgets.BOTS) {
            int count = counts != null ? counts.optInt(bot, 0) : 0;
            views.setTextViewText(countId(bot), String.valueOf(count));
            views.setContentDescription(cellId(bot), Widgets.label(bot) + ": " + count + (count == 1 ? " novidade" : " novidades"));
            views.setOnClickPendingIntent(cellId(bot), Widgets.openApp(context, "caixa/" + Widgets.slug(bot) + "?filtro=nao-lidas"));
        }

        boolean tall = options != null && options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0) >= TALL_DP;
        views.setViewVisibility(R.id.summary_header, tall ? View.VISIBLE : View.GONE);
        String line = snapshot != null ? snapshot.optString("line", "") : "";
        views.setTextViewText(R.id.summary_line, line.isEmpty() ? "Abra o app para ver as novidades." : line);
        views.setOnClickPendingIntent(R.id.summary_header, Widgets.openApp(context, null));
        return views;
    }
}
