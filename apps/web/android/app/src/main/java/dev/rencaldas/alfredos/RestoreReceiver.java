package dev.rencaldas.alfredos;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** O Android apaga as notificações ao reiniciar ou atualizar o app; aqui o cartão da tela de bloqueio volta. */
public class RestoreReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) BotsCard.update(context);
    }
}
