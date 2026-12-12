package dev.rencaldas.alfredos;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;

/**
 * Preferências dos avisos guardadas no aparelho: horário silencioso, chave do aparelho para as ações
 * da notificação e as manchetes do resumo do Jornalista.
 */
final class PushPrefs {
    private static final String QUIET = "quiet_enabled";
    private static final String QUIET_START = "quiet_start";
    private static final String QUIET_END = "quiet_end";
    private static final String QUIET_SENTINEL = "quiet_sentinel";
    private static final String DEVICE_KEY = "device_key";
    private static final String API_URL = "device_api_url";
    private static final String DEVICE_TOKEN = "device_token";
    private static final String NEWS_LINES = "news_lines";
    private static final String NEWS_COUNT = "news_count";
    private static final int MAX_NEWS_LINES = 6;

    private PushPrefs() {}

    private static SharedPreferences prefs(Context context) {
        return WidgetStore.prefs(context);
    }

    // ---- Horário silencioso (padrão 23h–7h; o alerta alto do Sentinela fura) ----

    static boolean quietEnabled(Context context) { return prefs(context).getBoolean(QUIET, true); }
    static int quietStart(Context context) { return clampHour(prefs(context).getInt(QUIET_START, 23)); }
    static int quietEnd(Context context) { return clampHour(prefs(context).getInt(QUIET_END, 7)); }
    static boolean sentinelBreaksQuiet(Context context) { return prefs(context).getBoolean(QUIET_SENTINEL, true); }

    static void setQuiet(Context context, boolean enabled, int start, int end, boolean sentinel) {
        prefs(context).edit().putBoolean(QUIET, enabled).putInt(QUIET_START, clampHour(start))
            .putInt(QUIET_END, clampHour(end)).putBoolean(QUIET_SENTINEL, sentinel).apply();
    }

    private static int clampHour(int hour) {
        return Math.max(0, Math.min(23, hour));
    }

    /** Se a hora cai no silêncio. Início e fim iguais desligam; o intervalo pode virar a meia-noite. */
    static boolean inQuietWindow(int hour, int start, int end) {
        if (start == end) return false;
        return start < end ? hour >= start && hour < end : hour >= start || hour < end;
    }

    static boolean quietNow(Context context) {
        if (!quietEnabled(context)) return false;
        return inQuietWindow(Calendar.getInstance().get(Calendar.HOUR_OF_DAY), quietStart(context), quietEnd(context));
    }

    // ---- Chave do aparelho (ações da notificação e texto completo de vagas e alertas) ----

    static void setDevice(Context context, String key, String url, String token) {
        prefs(context).edit().putString(DEVICE_KEY, key).putString(API_URL, url).putString(DEVICE_TOKEN, token).apply();
    }

    /** Token novo do Firebase: a chave antiga continua presa ao token antigo até o app registrar de novo. */
    static void setToken(Context context, String token) {
        prefs(context).edit().putString(DEVICE_TOKEN, token).apply();
    }

    static String deviceToken(Context context) { return prefs(context).getString(DEVICE_TOKEN, ""); }

    static void clearDevice(Context context) {
        prefs(context).edit().remove(DEVICE_KEY).remove(API_URL).remove(DEVICE_TOKEN).apply();
    }

    static String deviceKey(Context context) { return prefs(context).getString(DEVICE_KEY, ""); }
    static String apiUrl(Context context) { return prefs(context).getString(API_URL, ""); }

    // ---- Resumo do Jornalista: manchetes chegadas desde a última vez que o app abriu ----

    static synchronized List<String> addNewsLine(Context context, String title) {
        List<String> lines = newsLines(context);
        lines.add(0, title);
        while (lines.size() > MAX_NEWS_LINES) lines.remove(lines.size() - 1);
        int count = prefs(context).getInt(NEWS_COUNT, 0) + 1;
        prefs(context).edit().putString(NEWS_LINES, new JSONArray(lines).toString()).putInt(NEWS_COUNT, count).apply();
        return lines;
    }

    static int newsCount(Context context) { return prefs(context).getInt(NEWS_COUNT, 0); }

    static List<String> newsLines(Context context) {
        List<String> lines = new ArrayList<>();
        try {
            JSONArray array = new JSONArray(prefs(context).getString(NEWS_LINES, "[]"));
            for (int i = 0; i < array.length(); i++) lines.add(array.getString(i));
        } catch (JSONException ignored) {
            // Lista corrompida: recomeça vazia.
        }
        return lines;
    }

    static void clearNews(Context context) {
        prefs(context).edit().remove(NEWS_LINES).remove(NEWS_COUNT).apply();
    }
}
