package dev.rencaldas.alfredos;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class PushPrefsTest {
    @Test
    public void silencioQueAtravessaAMeiaNoite() {
        assertTrue(PushPrefs.inQuietWindow(23, 23, 7));
        assertTrue(PushPrefs.inQuietWindow(2, 23, 7));
        assertTrue(PushPrefs.inQuietWindow(6, 23, 7));
        assertFalse(PushPrefs.inQuietWindow(7, 23, 7));
        assertFalse(PushPrefs.inQuietWindow(14, 23, 7));
        assertFalse(PushPrefs.inQuietWindow(22, 23, 7));
    }

    @Test
    public void silencioNoMesmoDia() {
        assertTrue(PushPrefs.inQuietWindow(13, 13, 15));
        assertFalse(PushPrefs.inQuietWindow(15, 13, 15));
        assertFalse(PushPrefs.inQuietWindow(12, 13, 15));
    }

    @Test
    public void inicioIgualAoFimDesligaOSilencio() {
        assertFalse(PushPrefs.inQuietWindow(3, 5, 5));
        assertFalse(PushPrefs.inQuietWindow(5, 5, 5));
    }
}
