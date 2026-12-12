package dev.rencaldas.alfredos;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/**
 * Chama a função `device` do Supabase com o token e a chave deste aparelho (ver register_device).
 * Bloqueia: chamar fora da thread principal. Sem chave ou sem rede, devolve null e quem chamou segue
 * com o texto genérico ou deixa a notificação como está.
 */
final class DeviceApi {
    private static final int TIMEOUT_MS = 6000;
    private static final int MAX_RESPONSE = 32 * 1024;

    private DeviceApi() {}

    static JSONObject preview(Context context, String messageId) {
        String token = PushPrefs.deviceToken(context);
        try {
            return post(context, new JSONObject().put("token", token).put("op", "preview").put("message_id", messageId));
        } catch (Exception error) {
            return null;
        }
    }

    static boolean setState(Context context, String messageId, String field, boolean value) {
        String token = PushPrefs.deviceToken(context);
        try {
            JSONObject result = post(context, new JSONObject().put("token", token).put("op", "state")
                .put("message_id", messageId).put("field", field).put("value", value));
            return result != null && result.has("changed");
        } catch (Exception error) {
            return false;
        }
    }

    private static JSONObject post(Context context, JSONObject body) throws Exception {
        String key = PushPrefs.deviceKey(context);
        String base = PushPrefs.apiUrl(context);
        if (key.isEmpty() || !base.startsWith("https://") || body.optString("token").isEmpty()) return null;
        body.put("key", key);
        HttpURLConnection connection = (HttpURLConnection) new URL(base + "/functions/v1/device").openConnection();
        try {
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestMethod("POST");
            connection.setDoOutput(true);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream out = connection.getOutputStream()) {
                out.write(body.toString().getBytes(StandardCharsets.UTF_8));
            }
            if (connection.getResponseCode() != 200) return null;
            try (InputStream in = connection.getInputStream()) {
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[4096];
                int read;
                while ((read = in.read(chunk)) != -1) {
                    buffer.write(chunk, 0, read);
                    if (buffer.size() > MAX_RESPONSE) return null;
                }
                return new JSONObject(buffer.toString(StandardCharsets.UTF_8.name()));
            }
        } finally {
            connection.disconnect();
        }
    }
}
