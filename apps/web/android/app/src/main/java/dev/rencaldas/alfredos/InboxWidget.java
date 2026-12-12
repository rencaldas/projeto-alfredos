package dev.rencaldas.alfredos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONObject;

/** Caixa de entrada: as últimas mensagens não lidas, um toque abre a mensagem no app. */
public class InboxWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(context, id));
        manager.notifyAppWidgetViewDataChanged(ids, R.id.inbox_list);
    }

    static void refresh(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = Widgets.ids(context, InboxWidget.class);
        if (ids.length == 0) return;
        for (int id : ids) manager.updateAppWidget(id, build(context, id));
        manager.notifyAppWidgetViewDataChanged(ids, R.id.inbox_list);
    }

    @SuppressWarnings("deprecation") // RemoteCollectionItems só existe a partir do Android 12.
    static RemoteViews build(Context context, int widgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_inbox);

        Intent service = new Intent(context, InboxWidgetService.class);
        service.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        service.setData(Uri.parse(service.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.inbox_list, service);
        views.setEmptyView(R.id.inbox_list, R.id.inbox_empty);

        // Cada linha completa o link com alfredos://m/{id}; por isso a intenção precisa ser mutável.
        Intent template = new Intent(Intent.ACTION_VIEW, null, context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        views.setPendingIntentTemplate(R.id.inbox_list,
            PendingIntent.getActivity(context, widgetId, template, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE));

        JSONObject snapshot = WidgetStore.snapshot(context);
        int total = snapshot != null ? snapshot.optInt("total", 0) : 0;
        views.setViewVisibility(R.id.inbox_count, total > 0 ? View.VISIBLE : View.GONE);
        views.setTextViewText(R.id.inbox_count, total == 1 ? "1 nova" : total + " novas");
        views.setOnClickPendingIntent(R.id.inbox_header, Widgets.openApp(context, "caixa?filtro=nao-lidas"));
        return views;
    }
}
