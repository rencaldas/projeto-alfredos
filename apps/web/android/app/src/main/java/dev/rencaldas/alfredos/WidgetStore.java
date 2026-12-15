package dev.rencaldas.alfredos;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import java.util.Set;
import org.json.JSONException;
import org.json.JSONObject;

final class WidgetStore {
    private static final String PREFS = "alfredos_widgets";
    private static final String SNAPSHOT = "snapshot";
    private static final String COVER_URL = "cover_url";
    private static final String BOTS_LOCK = "bots_lock";
    private static final String GITHUB_USER = "github_user";
    private static final String GITHUB_LOCK = "github_lock";
    private static final String GITHUB_CACHE = "github_cache";

    private WidgetStore() {}

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static JSONObject snapshot(Context context) {
        String raw = prefs(context).getString(SNAPSHOT, null);
        if (raw == null) return null;
        try {
            return new JSONObject(raw);
        } catch (JSONException error) {
            return null;
        }
    }

    static synchronized void saveSnapshot(Context context, String json) {
        prefs(context).edit().putString(SNAPSHOT, json).apply();
    }

    private interface Change {
        boolean apply(JSONObject snapshot) throws JSONException;
    }

    private static synchronized boolean change(Context context, Change change) {
        JSONObject snapshot = snapshot(context);
        try {
            if (snapshot == null || !change.apply(snapshot)) return false;
        } catch (JSONException error) {
            return false;
        }
        saveSnapshot(context, snapshot.toString());
        return true;
    }

    /** Soma ao resumo uma mensagem que chegou por push. Sem resumo (conta desconectada), não faz nada. */
    static void addNews(Context context, String bot, String id, String title, long at) {
        if (change(context, snapshot -> BotNews.add(snapshot, bot, id, title, at))) Widgets.refreshInbox(context);
    }

    /** Tira do resumo as mensagens lidas; com ids nulo, todas. */
    static void removeNews(Context context, Set<String> ids) {
        if (change(context, snapshot -> BotNews.remove(snapshot, ids))) Widgets.refreshInbox(context);
    }

    static boolean botsLockScreen(Context context) {
        return prefs(context).getBoolean(BOTS_LOCK, false);
    }

    static void setBotsLockScreen(Context context, boolean on) {
        prefs(context).edit().putBoolean(BOTS_LOCK, on).apply();
    }

    static synchronized void clearSnapshot(Context context) {
        prefs(context).edit().remove(SNAPSHOT).remove(COVER_URL).apply();
        coverFile(context).delete();
    }

    static File coverFile(Context context) {
        return new File(context.getNoBackupFilesDir(), "widget_game_cover.jpg");
    }

    static String coverUrl(Context context) {
        return prefs(context).getString(COVER_URL, null);
    }

    static void setCoverUrl(Context context, String url) {
        prefs(context).edit().putString(COVER_URL, url).apply();
    }

    static String githubUser(Context context) {
        return prefs(context).getString(GITHUB_USER, "");
    }

    static boolean githubLockScreen(Context context) {
        return prefs(context).getBoolean(GITHUB_LOCK, false);
    }

    static void setGithub(Context context, String user, boolean lockScreen) {
        SharedPreferences.Editor edit = prefs(context).edit();
        if (!user.equalsIgnoreCase(githubUser(context))) edit.remove(GITHUB_CACHE);
        edit.putString(GITHUB_USER, user).putBoolean(GITHUB_LOCK, lockScreen).apply();
    }

    static GitHubContributions.Data githubCache(Context context) {
        String raw = prefs(context).getString(GITHUB_CACHE, null);
        if (raw == null) return null;
        try {
            GitHubContributions.Data data = GitHubContributions.Data.fromJson(new JSONObject(raw));
            return data.user.equalsIgnoreCase(githubUser(context)) ? data : null;
        } catch (JSONException error) {
            return null;
        }
    }

    static void setGithubCache(Context context, GitHubContributions.Data data) {
        try {
            prefs(context).edit().putString(GITHUB_CACHE, data.toJson().toString()).apply();
        } catch (JSONException ignored) {
        }
    }
}
