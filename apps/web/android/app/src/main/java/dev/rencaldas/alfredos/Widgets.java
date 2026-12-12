package dev.rencaldas.alfredos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;

/** Atalhos comuns aos widgets: abrir o app numa tela, abrir um link, atualizar todos. */
final class Widgets {
    static final String[] BOTS = { "game", "news", "security", "job" };

    private Widgets() {}

    static String slug(String bot) {
        switch (bot) {
            case "game": return "gamer";
            case "news": return "jornalista";
            case "security": return "sentinela";
            case "job": return "secretario";
            default: return "";
        }
    }

    static String label(String bot) {
        switch (bot) {
            case "game": return "Gamer";
            case "news": return "Jornalista";
            case "security": return "Sentinela";
            case "job": return "Secretário";
            default: return "Alfredos";
        }
    }

    static int badge(String bot) {
        switch (bot) {
            case "game": return R.drawable.widget_badge_game;
            case "security": return R.drawable.widget_badge_security;
            case "job": return R.drawable.widget_badge_job;
            default: return R.drawable.widget_badge_news;
        }
    }

    static int icon(String bot) {
        switch (bot) {
            case "game": return R.drawable.widget_icon_game;
            case "security": return R.drawable.widget_icon_security;
            case "job": return R.drawable.widget_icon_job;
            default: return R.drawable.widget_icon_news;
        }
    }

    /** Abre o app numa rota, pelo mesmo link alfredos:// dos avisos. Sem rota, abre o início. */
    static PendingIntent openApp(Context context, String route) {
        Intent intent = new Intent(context, MainActivity.class);
        if (route != null && !route.isEmpty()) {
            intent.setAction(Intent.ACTION_VIEW);
            intent.setData(Uri.parse("alfredos://" + route));
        } else {
            intent.setAction(Intent.ACTION_MAIN);
            intent.addCategory(Intent.CATEGORY_LAUNCHER);
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Abre um endereço https no navegador; outros esquemas são ignorados. */
    static PendingIntent openUrl(Context context, String url) {
        if (url == null || !url.startsWith("https://")) return null;
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static boolean isNight(Context context) {
        int mode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    static int[] ids(Context context, Class<?> provider) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, provider));
    }

    /** Redesenha os widgets que dependem do resumo do app. */
    static void refreshInbox(Context context) {
        SummaryWidget.refresh(context);
        GameWidget.refresh(context);
        InboxWidget.refresh(context);
    }
}
