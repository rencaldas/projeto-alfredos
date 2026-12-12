package dev.rencaldas.alfredos;

import android.app.WallpaperManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RadialGradient;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.hardware.display.DisplayManager;
import android.util.DisplayMetrics;
import android.view.Display;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

/**
 * Papel de parede só da tela de bloqueio com o gráfico do GitHub desenhado. É o jeito que aparece
 * em qualquer Android (Samsung incluído) sem depender de widget de bloqueio nem de ajuste de notificação.
 * O fundo é um degradê do app ou uma foto escolhida pelo usuário; só troca quando o gráfico muda.
 */
final class LockWallpaper {
    static final String TOP = "top";
    static final String MIDDLE = "middle";
    static final String BOTTOM = "bottom";

    private static final String ENABLED = "lock_wallpaper";
    private static final String POSITION = "lock_wallpaper_position";
    private static final String SIGNATURE = "lock_wallpaper_sig";
    private static final String WEEKS = "lock_wallpaper_weeks";
    /** Quantas semanas o gráfico mostra: menos semanas, quadradinhos maiores. */
    static final int[] WEEK_OPTIONS = { 53, 26, 17 };
    private static final int DEFAULT_WEEKS = 17;
    private static final int MAX_PHOTO_BYTES = 8 * 1024 * 1024;

    private LockWallpaper() {}

    private static SharedPreferences prefs(Context context) {
        return WidgetStore.prefs(context);
    }

    static boolean enabled(Context context) {
        return prefs(context).getBoolean(ENABLED, false);
    }

    static String position(Context context) {
        return normalizePosition(prefs(context).getString(POSITION, BOTTOM));
    }

    static int weeks(Context context) {
        return normalizeWeeks(prefs(context).getInt(WEEKS, DEFAULT_WEEKS));
    }

    static int normalizeWeeks(int value) {
        for (int option : WEEK_OPTIONS) if (option == value) return value;
        return DEFAULT_WEEKS;
    }

    static String normalizePosition(String value) {
        return TOP.equals(value) || MIDDLE.equals(value) ? value : BOTTOM;
    }

    static File photoFile(Context context) {
        return new File(context.getNoBackupFilesDir(), "lock_wallpaper_bg.jpg");
    }

    static boolean hasPhoto(Context context) {
        return photoFile(context).isFile();
    }

    static void configure(Context context, boolean on, String where, int weeks) {
        prefs(context).edit().putBoolean(ENABLED, on).putString(POSITION, normalizePosition(where))
            .putInt(WEEKS, normalizeWeeks(weeks)).remove(SIGNATURE).apply();
    }

    /** Guarda a foto de fundo (JPEG/PNG já reduzido pelo app) ou apaga com {@code null}. */
    static void setPhoto(Context context, byte[] bytes) throws IOException {
        File file = photoFile(context);
        if (bytes == null) {
            //noinspection ResultOfMethodCallIgnored
            file.delete();
        } else {
            if (bytes.length > MAX_PHOTO_BYTES) throw new IOException("Foto grande demais");
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("Não é uma imagem");
            try (FileOutputStream out = new FileOutputStream(file)) {
                out.write(bytes);
            }
        }
        prefs(context).edit().remove(SIGNATURE).apply();
    }

    /** Ao desligar: o Android tira o papel de parede próprio da tela de bloqueio. */
    static void remove(Context context) {
        try {
            WallpaperManager.getInstance(context).clear(WallpaperManager.FLAG_LOCK);
        } catch (Exception ignored) {
            // Sem permissão ou aparelho que não separa as telas: nada a desfazer.
        }
        prefs(context).edit().remove(SIGNATURE).apply();
    }

    /**
     * Redesenha e aplica se estiver ligado e algo mudou (ou sempre, com {@code force}).
     * Bloqueia: chamar fora da thread principal. Devolve ok, off, no_data, not_allowed ou error.
     */
    static synchronized String update(Context context, boolean force) {
        if (!enabled(context)) return "off";
        GitHubContributions.Data data = WidgetStore.githubCache(context);
        if (data == null || data.days.isEmpty()) return "no_data";
        WallpaperManager manager = WallpaperManager.getInstance(context);
        if (!manager.isWallpaperSupported() || !manager.isSetWallpaperAllowed()) return "not_allowed";

        int[] size = screenSize(context);
        String position = position(context);
        int weeks = weeks(context);
        File photo = photoFile(context);
        String signature = signature(data, position, weeks, photo, size);
        if (!force && signature.equals(prefs(context).getString(SIGNATURE, ""))) return "ok";

        Bitmap bitmap = null;
        try {
            bitmap = render(data, size[0], size[1], position, weeks, photo.isFile() ? photo : null);
            manager.setBitmap(bitmap, null, true, WallpaperManager.FLAG_LOCK);
            prefs(context).edit().putString(SIGNATURE, signature).apply();
            return "ok";
        } catch (Exception | OutOfMemoryError error) {
            return "error";
        } finally {
            if (bitmap != null) bitmap.recycle();
        }
    }

    private static String signature(GitHubContributions.Data data, String position, int weeks, File photo, int[] size) {
        int levels = 17;
        int from = Math.max(0, data.days.size() - weeks * 7 - 7);
        for (int i = from; i < data.days.size(); i++) levels = levels * 31 + data.days.get(i).level;
        return data.user + "|" + data.total + "|" + data.streak() + "|" + levels + "|" + position + "|" + weeks
            + "|" + (photo.isFile() ? photo.lastModified() : 0) + "|" + size[0] + "x" + size[1];
    }

    /** Tamanho real da tela em retrato (largura menor que altura). */
    private static int[] screenSize(Context context) {
        DisplayMetrics metrics = new DisplayMetrics();
        DisplayManager displays = context.getSystemService(DisplayManager.class);
        Display display = displays != null ? displays.getDisplay(Display.DEFAULT_DISPLAY) : null;
        if (display != null) {
            display.getRealMetrics(metrics);
        } else {
            metrics = context.getResources().getDisplayMetrics();
        }
        int w = Math.max(720, Math.min(metrics.widthPixels, metrics.heightPixels));
        int h = Math.max(1280, Math.max(metrics.widthPixels, metrics.heightPixels));
        return new int[] { Math.min(w, 1600), Math.min(h, 3600) };
    }

    static Bitmap render(GitHubContributions.Data data, int width, int height, String position, int weeks, File photo) {
        Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
        boolean hasPhoto = drawPhoto(canvas, photo, width, height, paint);
        if (!hasPhoto) drawBackdrop(canvas, width, height, paint);

        // Cartão com o gráfico, na largura quase toda da tela: com menos semanas, um retângulo bem grosso.
        Bitmap graph = GitHubContributions.render(data, weeks, true);
        float panelWidth = width * 0.92f;
        float pad = width * 0.05f;
        float graphWidth = panelWidth - pad * 2;
        float graphHeight = graphWidth * graph.getHeight() / graph.getWidth();
        float title = width * 0.042f;
        float small = width * 0.031f;
        float panelHeight = pad + title + pad * 0.6f + graphHeight + pad * 0.55f + small + pad * 0.8f;
        float center = height * (TOP.equals(position) ? 0.40f : MIDDLE.equals(position) ? 0.56f : 0.72f);
        float top = Math.min(center - panelHeight / 2, height * 0.86f - panelHeight);
        float left = (width - panelWidth) / 2;
        RectF panel = new RectF(left, top, left + panelWidth, top + panelHeight);
        float radius = width * 0.045f;

        paint.setShader(null);
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(hasPhoto ? 0xB3081220 : 0x8C0B1828);
        canvas.drawRoundRect(panel, radius, radius, paint);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(Math.max(1f, width / 540f));
        paint.setColor(0x1FFFFFFF);
        canvas.drawRoundRect(panel, radius, radius, paint);
        paint.setStyle(Paint.Style.FILL);

        float baseline = top + pad + title * 0.8f;
        paint.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        paint.setTextSize(title);
        paint.setColor(0xFFFFFFFF);
        paint.setTextAlign(Paint.Align.LEFT);
        canvas.drawText("@" + data.user, left + pad, baseline, paint);
        paint.setTypeface(Typeface.DEFAULT);
        paint.setTextSize(small);
        paint.setColor(0xFFC9D6E5);
        paint.setTextAlign(Paint.Align.RIGHT);
        canvas.drawText(GitHubWidget.totalText(data.total), left + panelWidth - pad, baseline, paint);

        float graphTop = top + pad + title + pad * 0.6f;
        canvas.drawBitmap(graph, null, new RectF(left + pad, graphTop, left + pad + graphWidth, graphTop + graphHeight), paint);
        graph.recycle();

        paint.setTextAlign(Paint.Align.LEFT);
        paint.setColor(0xFF9FB3C8);
        canvas.drawText(GitHubWidget.streakText(data.streak()), left + pad, graphTop + graphHeight + pad * 0.55f + small * 0.8f, paint);
        return bitmap;
    }

    private static boolean drawPhoto(Canvas canvas, File photo, int width, int height, Paint paint) {
        if (photo == null) return false;
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(photo.getAbsolutePath(), bounds);
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return false;
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 1;
        while (bounds.outWidth / (options.inSampleSize * 2) >= width && bounds.outHeight / (options.inSampleSize * 2) >= height) options.inSampleSize *= 2;
        Bitmap source = BitmapFactory.decodeFile(photo.getAbsolutePath(), options);
        if (source == null) return false;
        // Corta no centro para cobrir a tela inteira sem distorcer.
        float scale = Math.max((float) width / source.getWidth(), (float) height / source.getHeight());
        int cropW = Math.round(width / scale);
        int cropH = Math.round(height / scale);
        int x = (source.getWidth() - cropW) / 2;
        int y = (source.getHeight() - cropH) / 2;
        canvas.drawBitmap(source, new Rect(x, y, x + cropW, y + cropH), new Rect(0, 0, width, height), paint);
        source.recycle();
        return true;
    }

    private static void drawBackdrop(Canvas canvas, int width, int height, Paint paint) {
        paint.setShader(new LinearGradient(0, 0, 0, height, new int[] { 0xFF0A1424, 0xFF0F2238, 0xFF070D16 }, new float[] { 0f, 0.55f, 1f }, Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, width, height, paint);
        paint.setShader(new RadialGradient(width * 0.5f, height * 0.62f, width * 0.9f, 0x2239D353, 0x0039D353, Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, width, height, paint);
        paint.setShader(new RadialGradient(width * 0.15f, height * 0.12f, width * 0.8f, 0x2A1F7FE0, 0x001F7FE0, Shader.TileMode.CLAMP));
        canvas.drawRect(0, 0, width, height, paint);
        paint.setShader(null);
    }
}
