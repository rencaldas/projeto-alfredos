package dev.rencaldas.alfredos;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ImagesTest {
    @Test
    public void imagemPequenaFicaComoEsta() {
        assertEquals(1, Images.sampleSize(460, 215, 720));
        assertEquals(1, Images.sampleSize(1439, 600, 720));
    }

    @Test
    public void reduzPeloMaiorLado() {
        assertEquals(4, Images.sampleSize(3840, 2160, 720));
        assertEquals(4, Images.sampleSize(2160, 3840, 720));
        int sample = Images.sampleSize(100, 60_000, 720);
        assertTrue(60_000 / sample < 1440);
    }
}
