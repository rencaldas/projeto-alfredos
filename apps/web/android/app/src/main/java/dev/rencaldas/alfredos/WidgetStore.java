package dev.rencaldas.alfredos;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import org.json.JSONException;
import org.json.JSONObject;

/** O que os widgets mostram: o resumo que o app manda e a configuração do GitHub. */
final class WidgetStore {
    private static final String PREFS = "alfredos_widgets";
    private static final String SNAPSHOT = "snapshot";
    private static final String COVER_URL = "cover_url";
    private static final String GITHUB_USER = "github_user";
    private static final String GITHUB_LOCK = "github_lock";
    private static final String GITHUB_CACHE = "github_cache";

    private WidgetStore() {}

    private static SharedPreferences prefs(Context context) {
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

    static void saveSnapshot(Context context, String json) {
        prefs(context).edit().putString(SNAPSHOT, json).apply();
    }

    /** Ao sair da conta: nada de mensagens antigas no widget. */
    static void clearSnapshot(Context context) {
        prefs(context).edit().remove(SNAPSHOT).remove(COVER_URL).apply();
        //noinspection ResultOfMethodCallIgnored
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
            // Sem cache: o widget tenta de novo na próxima atualização.
        }
    }
}
