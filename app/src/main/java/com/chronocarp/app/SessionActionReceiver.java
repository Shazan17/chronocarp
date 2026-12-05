package com.chronocarp.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.VibrationEffect;
import android.os.Vibrator;

/** Botones de la notificación de sesión. */
public class SessionActionReceiver extends BroadcastReceiver {
    static final String ACTION_BITE = "com.chronocarp.app.SESSION_BITE";
    static final String ACTION_REPOST = "com.chronocarp.app.SESSION_REPOST";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (ACTION_REPOST.equals(action)) {          // la deslizaron: sigue la sesión, vuelve a salir
            SessionNotifier.restore(ctx);
            return;
        }
        if (ACTION_BITE.equals(action)) {
            String rodId = intent.getStringExtra("rodId");
            if (rodId == null) return;
            SessionNotifier.onBite(ctx, rodId, System.currentTimeMillis());
            try {
                Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null) v.vibrate(VibrationEffect.createWaveform(new long[]{0, 80, 60, 80}, -1));
            } catch (Exception ignored) { }
            MainActivity.notifyPendingActions();
        }
    }
}
