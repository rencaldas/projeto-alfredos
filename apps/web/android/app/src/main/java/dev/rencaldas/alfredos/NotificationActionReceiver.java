package dev.rencaldas.alfredos;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.core.app.NotificationManagerCompat;

/**
 * Botões "Lida" e "Salvar" da notificação: grava no Supabase pela função `device`, sem abrir o app.
 * Deu certo, a notificação some; sem rede, ela fica, e dá para tocar e abrir o app.
 */
public class NotificationActionReceiver extends BroadcastReceiver {
    static final String ACTION = "dev.rencaldas.alfredos.NOTIFICATION_ACTION";
    private static final String EXTRA_ID = "message_id";
    private static final String EXTRA_FIELD = "field";
    private static final String EXTRA_TAG = "tag";

    static PendingIntent intent(Context context, String messageId, String field, String tag) {
        Intent intent = new Intent(context, NotificationActionReceiver.class)
            .setAction(ACTION + "." + field + "." + messageId)
            .putExtra(EXTRA_ID, messageId)
            .putExtra(EXTRA_FIELD, field)
            .putExtra(EXTRA_TAG, tag);
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        String id = intent.getStringExtra(EXTRA_ID);
        String field = intent.getStringExtra(EXTRA_FIELD);
        String tag = intent.getStringExtra(EXTRA_TAG);
        if (id == null || !("read".equals(field) || "saved".equals(field))) return;
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                boolean ok = DeviceApi.setState(context, id, field, true);
                // Salvar também conta como lida: quem salvou já viu.
                if (ok && "saved".equals(field)) DeviceApi.setState(context, id, "read", true);
                if (ok) NotificationManagerCompat.from(context).cancel(tag, 0);
            } finally {
                pending.finish();
            }
        }, "alfredos-notification-action").start();
    }
}
