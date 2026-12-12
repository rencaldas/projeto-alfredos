package dev.rencaldas.alfredos;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Gráfico de contribuições do GitHub, lido da página pública do perfil (sem token).
 * Só usa o que qualquer visitante vê em github.com/{usuário}.
 */
final class GitHubContributions {
    static final Pattern USERNAME = Pattern.compile("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$");
    private static final int MAX_BYTES = 3 * 1024 * 1024;
    private static final Pattern TD = Pattern.compile("<td\\b([^>]*)>");
    private static final Pattern ATTR = Pattern.compile("([\\w-]+)=\"([^\"]*)\"");
    private static final Pattern TOOLTIP = Pattern.compile("<tool-tip\\b[^>]*\\bfor=\"([^\"]+)\"[^>]*>([^<]*)</tool-tip>");
    private static final Pattern LEADING_NUMBER = Pattern.compile("^\\s*([\\d,.]+)\\s+contribution");
    private static final Pattern TOTAL = Pattern.compile("([\\d,.]+)\\s+contributions?\\s+in\\s+the\\s+last\\s+year");

    private static final int[] LIGHT = { 0xFFEBEDF0, 0xFF9BE9A8, 0xFF40C463, 0xFF30A14E, 0xFF216E39 };
    private static final int[] DARK = { 0xFF2C4058, 0xFF0E4429, 0xFF006D32, 0xFF26A641, 0xFF39D353 };

    private GitHubContributions() {}

    static final class Day {
        final String date;
        final int level;
        final int count;

        Day(String date, int level, int count) {
            this.date = date;
            this.level = level;
            this.count = count;
        }

        boolean active() {
            return count > 0 || level > 0;
        }
    }

    static final class Data {
        final String user;
        final List<Day> days;
        final int total;
        final long fetchedAt;

        Data(String user, List<Day> days, int total, long fetchedAt) {
            this.user = user;
            this.days = days;
            this.total = total;
            this.fetchedAt = fetchedAt;
        }

        JSONObject toJson() throws JSONException {
            JSONArray list = new JSONArray();
            for (Day day : days) list.put(new JSONArray().put(day.date).put(day.level).put(day.count));
            return new JSONObject().put("user", user).put("total", total).put("fetchedAt", fetchedAt).put("days", list);
        }

        static Data fromJson(JSONObject json) throws JSONException {
            JSONArray list = json.getJSONArray("days");
            List<Day> days = new ArrayList<>(list.length());
            for (int i = 0; i < list.length(); i++) {
                JSONArray day = list.getJSONArray(i);
                days.add(new Day(day.getString(0), day.getInt(1), day.getInt(2)));
            }
            return new Data(json.getString("user"), days, json.getInt("total"), json.getLong("fetchedAt"));
        }

        /** Dias seguidos com contribuição; hoje sem nada ainda não quebra a sequência. */
        int streak() {
            int end = days.size() - 1;
            if (end >= 0 && !days.get(end).active()) end--;
            int streak = 0;
            for (int i = end; i >= 0 && days.get(i).active(); i--) streak++;
            return streak;
        }
    }

    static Data fetch(String user) throws IOException {
        if (!USERNAME.matcher(user).matches()) throw new IOException("Usuário inválido");
        HttpURLConnection connection = (HttpURLConnection) new URL("https://github.com/users/" + user + "/contributions").openConnection();
        connection.setConnectTimeout(8000);
        connection.setReadTimeout(8000);
        connection.setRequestProperty("Accept", "text/html");
        connection.setRequestProperty("User-Agent", "AlfredosWidget/1.0 (Android)");
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("GitHub respondeu " + status);
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[16 * 1024];
                int read;
                while ((read = in.read(chunk)) != -1) {
                    buffer.write(chunk, 0, read);
                    if (buffer.size() > MAX_BYTES) throw new IOException("Resposta grande demais");
                }
                Data data = parse(user, buffer.toString(StandardCharsets.UTF_8.name()), System.currentTimeMillis());
                if (data.days.isEmpty()) throw new IOException("Gráfico não encontrado");
                return data;
            }
        } finally {
            connection.disconnect();
        }
    }

    static Data parse(String user, String html, long fetchedAt) {
        Map<String, Integer> counts = new HashMap<>();
        Matcher tip = TOOLTIP.matcher(html);
        while (tip.find()) counts.put(tip.group(1), leadingNumber(tip.group(2)));

        List<Day> days = new ArrayList<>();
        Matcher td = TD.matcher(html);
        while (td.find()) {
            Map<String, String> attrs = new HashMap<>();
            Matcher attr = ATTR.matcher(td.group(1));
            while (attr.find()) attrs.put(attr.group(1), attr.group(2));
            String date = attrs.get("data-date");
            if (date == null || !date.matches("\\d{4}-\\d{2}-\\d{2}")) continue;
            int level = parseInt(attrs.get("data-level"));
            Integer count = attrs.containsKey("data-count") ? Integer.valueOf(parseInt(attrs.get("data-count"))) : counts.get(attrs.get("id"));
            days.add(new Day(date, Math.max(0, Math.min(4, level)), count != null ? count : 0));
        }
        Collections.sort(days, (a, b) -> a.date.compareTo(b.date));

        int total = -1;
        Matcher totalMatch = TOTAL.matcher(html.replaceAll("\\s+", " "));
        if (totalMatch.find()) total = parseInt(totalMatch.group(1).replaceAll("[,.]", ""));
        if (total < 0) {
            total = 0;
            for (Day day : days) total += day.count;
        }
        return new Data(user, days, total, fetchedAt);
    }

    private static int leadingNumber(String text) {
        Matcher match = LEADING_NUMBER.matcher(text);
        return match.find() ? parseInt(match.group(1).replaceAll("[,.]", "")) : 0;
    }

    private static int parseInt(String value) {
        if (value == null) return 0;
        try {
            return Integer.parseInt(value.trim());
        } catch (NumberFormatException error) {
            return 0;
        }
    }

    /** Desenha as últimas {@code weeks} semanas, colunas de domingo a sábado, como no GitHub. */
    static Bitmap render(Data data, int weeks, boolean dark) {
        final int cell = 22;
        final int gap = 5;
        final float radius = 5f;
        int[] palette = dark ? DARK : LIGHT;

        int firstDow = 0;
        if (!data.days.isEmpty()) {
            try {
                firstDow = LocalDate.parse(data.days.get(0).date).getDayOfWeek().getValue() % 7;
            } catch (Exception ignored) {
                firstDow = 0;
            }
        }
        int columns = (firstDow + data.days.size() + 6) / 7;
        int shown = Math.max(1, Math.min(weeks, Math.max(columns, 1)));
        int firstColumn = Math.max(0, columns - shown);

        int width = shown * (cell + gap) - gap;
        int height = 7 * (cell + gap) - gap;
        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        RectF rect = new RectF();
        for (int i = 0; i < data.days.size(); i++) {
            int offset = firstDow + i;
            int column = offset / 7 - firstColumn;
            if (column < 0) continue;
            int row = offset % 7;
            float left = column * (cell + gap);
            float top = row * (cell + gap);
            rect.set(left, top, left + cell, top + cell);
            paint.setColor(palette[data.days.get(i).level]);
            canvas.drawRoundRect(rect, radius, radius, paint);
        }
        return bitmap;
    }
}
