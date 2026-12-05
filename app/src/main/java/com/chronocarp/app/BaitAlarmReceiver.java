package com.chronocarp.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Avisos de "cebo agotado".
 * La app web envía la lista de avisos pendientes (id, hora, título, texto);
 * aquí se programan con AlarmManager para que lleguen aunque la app esté cerrada,
 * y se vuelven a programar tras reiniciar el móvil.
 */
public class BaitAlarmReceiver extends BroadcastReceiver {

    static final String CHANNEL_ID = "cebos";
    static final String ACTION_FIRE = "com.chronocarp.app.BAIT_ALARM";
    private static final String PREFS = "bait_alarms";
    private static final String KEY = "list";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            rescheduleAll(ctx);
            SessionNotifier.restore(ctx);
            return;
        }
        if (ACTION_FIRE.equals(action)) {
            String id = intent.getStringExtra("id");
            showNotification(ctx, id, intent.getStringExtra("title"), intent.getStringExtra("text"));
            removeStored(ctx, id);
        }
    }

    /** Sustituye todos los avisos programados por la lista recibida (JSON). */
    static void sync(Context ctx, String json) {
        JSONArray newList;
        try { newList = new JSONArray(json); } catch (Exception e) { return; }
        JSONArray old = load(ctx);
        for (int i = 0; i < old.length(); i++) {
            JSONObject o = old.optJSONObject(i);
            if (o != null) cancel(ctx, o.optString("id"));
        }
        for (int i = 0; i < newList.length(); i++) {
            JSONObject o = newList.optJSONObject(i);
            if (o != null) schedule(ctx, o);
        }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, newList.toString()).apply();
    }

    private static void rescheduleAll(Context ctx) {
        JSONArray list = load(ctx);
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o != null) schedule(ctx, o);
        }
    }

    private static JSONArray load(Context ctx) {
        try {
            return new JSONArray(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"));
        } catch (Exception e) { return new JSONArray(); }
    }

    private static void removeStored(Context ctx, String id) {
        JSONArray list = load(ctx), out = new JSONArray();
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o != null && !o.optString("id").equals(id)) out.put(o);
        }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, out.toString()).apply();
    }

    private static PendingIntent pending(Context ctx, String id, String title, String text) {
        Intent i = new Intent(ctx, BaitAlarmReceiver.class).setAction(ACTION_FIRE);
        i.putExtra("id", id);
        if (title != null) i.putExtra("title", title);
        if (text != null) i.putExtra("text", text);
        return PendingIntent.getBroadcast(ctx, id.hashCode(), i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void schedule(Context ctx, JSONObject o) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        String id = o.optString("id");
        long at = Math.max(System.currentTimeMillis() + 1000, o.optLong("at"));
        PendingIntent pi = pending(ctx, id, o.optString("title"), o.optString("text"));
        boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
        try {
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } catch (SecurityException e) {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    private static void cancel(Context ctx, String id) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(pending(ctx, id, null, null));
    }

    static void ensureChannel(Context ctx) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;   // crearlo de nuevo actualiza nombre y descripción al idioma del móvil
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, ctx.getString(R.string.ch_bait), NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(ctx.getString(R.string.ch_bait_desc));
        ch.enableVibration(true);
        ch.setVibrationPattern(new long[]{0, 300, 150, 300, 150, 300});
        ch.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
                new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
        nm.createNotificationChannel(ch);
    }

    private static void showNotification(Context ctx, String id, String title, String text) {
        ensureChannel(ctx);
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(ctx, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_timer)
                .setContentTitle(title != null ? title : ctx.getString(R.string.bait_out))
                .setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text))
                .setCategory(Notification.CATEGORY_REMINDER)
                .setColor(0xFF22C55E)
                .setAutoCancel(true)
                .setContentIntent(content)
                .build();
        try { nm.notify(id != null ? id.hashCode() : 1, n); } catch (SecurityException ignored) { }
    }
}
