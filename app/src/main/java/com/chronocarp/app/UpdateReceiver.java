package com.chronocarp.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

/** Resultado de la instalación de una actualización descargada desde la propia app. */
public class UpdateReceiver extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context ctx, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        switch (status) {
            case PackageInstaller.STATUS_PENDING_USER_ACTION: {
                // Android pide confirmación: se abre su pantalla de "¿Instalar?"
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                if (confirm != null) {
                    confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    try { ctx.startActivity(confirm); } catch (Exception e) { MainActivity.notifyUpdate("error"); return; }
                }
                MainActivity.notifyUpdate("confirm");
                break;
            }
            case PackageInstaller.STATUS_SUCCESS:
                MainActivity.notifyUpdate("done");
                break;
            case PackageInstaller.STATUS_FAILURE_ABORTED:
                MainActivity.notifyUpdate("cancel");
                break;
            default:
                MainActivity.notifyUpdate("error");
        }
    }
}
