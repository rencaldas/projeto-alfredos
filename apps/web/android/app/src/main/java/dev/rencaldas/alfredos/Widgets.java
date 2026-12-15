package dev.rencaldas.alfredos;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.net.Uri;
import android.text.format.DateFormat;
import android.text.format.DateUtils;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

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

    static int countId(String bot) {
        switch (bot) {
            case "game": return R.id.count_game;
            case "news": return R.id.count_news;
            case "security": return R.id.count_security;
            default: return R.id.count_job;
        }
    }

    static int cellId(String bot) {
        switch (bot) {
            case "game": return R.id.cell_game;
            case "news": return R.id.cell_news;
            case "security": return R.id.cell_security;
            default: return R.id.cell_job;
        }
    }

    /** Nome do bot no servidor, como vem no push, para a chave usada nos widgets. */
    static String key(String name) {
        for (String bot : BOTS) if (slug(bot).equals(name)) return bot;
        return null;
    }

    static String news(int count) {
        return count == 1 ? "1 novidade" : count + " novidades";
    }

    static String shortCount(int count) {
        return count > 99 ? "99+" : String.valueOf(count);
    }

    /** Hora para hoje e data para os outros dias: não envelhece na tela como "há 5 min". */
    static String shortTime(Context context, long at) {
        if (at <= 0) return "";
        Date date = new Date(at);
        return DateUtils.isToday(at)
            ? DateFormat.getTimeFormat(context).format(date)
            : new SimpleDateFormat("dd/MM", Locale.ROOT).format(date);
    }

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

    static void refreshInbox(Context context) {
        SummaryWidget.refresh(context);
        GameWidget.refresh(context);
        InboxWidget.refresh(context);
        BotsWidget.refresh(context);
        BotsCard.update(context);
    }
}
