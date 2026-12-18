package dev.rencaldas.alfredos;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;

/** Abre imagens baixadas da internet sem deixar uma foto gigante (ou uma tira muito comprida) tomar a memória. */
final class Images {
    private Images() {}

    /** Quanto reduzir para o maior lado ficar com menos de duas vezes `target`. */
    static int sampleSize(int width, int height, int target) {
        int longest = Math.max(width, height);
        int sample = 1;
        while (longest / (sample * 2) >= target) sample *= 2;
        return sample;
    }

    static Bitmap decode(byte[] bytes, int target) {
        try {
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeByteArray(bytes, 0, bytes.length, bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null;
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, target);
            return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
        } catch (OutOfMemoryError error) {
            return null;
        }
    }
}
