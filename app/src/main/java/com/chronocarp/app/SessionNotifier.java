package com.chronocarp.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.Icon;
import android.os.SystemClock;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.text.style.StyleSpan;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Notificación fija "Sesión en curso" con diseño propio:
 *  - plegada: fila de datos (duración en vivo, cañas pescando, picadas, agua);
 *  - desplegada: además, tabla de cañas con su cronómetro en vivo y las condiciones;
 *  - botones PICADA para las cañas que están pescando (máx. 3);
 *  - si se desliza, vuelve a salir mientras la sesión siga; se restaura tras reiniciar.
 * Las picadas marcadas desde aquí se guardan en una cola y la app las aplica con su hora real.
 */
public class SessionNotifier {

    static final String CHANNEL_ID = "sesion";
    static final int NOTIF_ID = 4242;
    private static final String PREFS = "session_notif";
    private static final String KEY = "data";
    private static final String KEY_QUEUE = "queue";
    private static final int MAX_ROWS = 4;   // cabe en el alto máximo de la notificación desplegada

    static void update(Context ctx, String json) {
        prefs(ctx).edit().putString(KEY, json).apply();
        show(ctx, json);
    }

    static void restore(Context ctx) { show(ctx, prefs(ctx).getString(KEY, null)); }

    private static android.content.SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String hm(long t) { return new SimpleDateFormat("HH:mm", Locale.getDefault()).format(new Date(t)); }

    /** Texto traducido que envía la app (lbl), o el español por defecto. */
    private static String L(JSONObject o, String key, String def) {
        JSONObject l = o == null ? null : o.optJSONObject("lbl");
        String v = l == null ? null : l.optString(key, null);
        return v == null || v.isEmpty() ? def : v;
    }
    private static final java.util.regex.Pattern PLURAL = java.util.regex.Pattern.compile("\\{(\\d)\\|([^}]*)\\}");

    /** Rellena {0}, {1}… y elige la forma de plural {0|one:…|few:…|many:…|other:…} según el idioma. */
    private static String fmt(String tpl, Object... a) {
        String r = tpl;
        java.util.regex.Matcher m = PLURAL.matcher(r);
        StringBuffer sb = new StringBuffer();
        while (m.find()) {
            int i = Integer.parseInt(m.group(1));
            String cat = "other";
            try {
                double n = Double.parseDouble(String.valueOf(i < a.length ? a[i] : "0").replace(',', '.'));
                cat = android.icu.text.PluralRules.forLocale(java.util.Locale.getDefault()).select(n);
            } catch (Exception ignored) { }
            String chosen = null, other = "";
            for (String f : m.group(2).split("\\|")) {
                int j = f.indexOf(':');
                if (j <= 0) continue;
                String k = f.substring(0, j), v = f.substring(j + 1);
                if (k.equals(cat)) chosen = v;
                if (k.equals("other")) other = v;
            }
            m.appendReplacement(sb, java.util.regex.Matcher.quoteReplacement(chosen != null ? chosen : other));
        }
        m.appendTail(sb);
        r = sb.toString();
        for (int i = 0; i < a.length; i++) r = r.replace("{" + i + "}", String.valueOf(a[i]));
        return r;
    }

    /** Picada pulsada en la notificación: se encola y se actualiza la notificación al momento. */
    static synchronized void onBite(Context ctx, String rodId, long at) {
        JSONObject o;
        try { o = new JSONObject(prefs(ctx).getString(KEY, "{}")); } catch (Exception e) { return; }
        if (!o.optBoolean("active")) return;
        JSONArray rods = o.optJSONArray("rods");
        if (rods == null) return;
        String name = null;
        for (int i = 0; i < rods.length(); i++) {
            JSONObject r = rods.optJSONObject(i);
            if (r == null || !rodId.equals(r.optString("id"))) continue;
            if (!"running".equals(r.optString("status"))) return;     // doble toque: ya estaba registrada
            name = r.optString("name");
            try {
                r.put("status", "paused").put("elapsed", Math.max(0, at - r.optLong("since", at)))
                 .put("detail", fmt(L(o, "biteAt", "Picada a las {0}"), hm(at)) + " · " + L(o, "paused", "en pausa"));
            } catch (Exception ignored) { }
        }
        if (name == null) return;
        try {
            JSONArray q = new JSONArray(prefs(ctx).getString(KEY_QUEUE, "[]"));
            q.put(new JSONObject().put("type", "bite").put("rodId", rodId).put("at", at));
            o.put("fishing", Math.max(0, o.optInt("fishing") - 1));
            o.put("bites", o.optInt("bites") + 1);
            o.put("lastBite", name + " · " + hm(at));
            prefs(ctx).edit().putString(KEY_QUEUE, q.toString()).putString(KEY, o.toString()).commit();
        } catch (Exception e) { return; }
        show(ctx, o.toString());
    }

    /** Devuelve y vacía la cola de acciones pendientes. */
    static synchronized String takeQueue(Context ctx) {
        String q = prefs(ctx).getString(KEY_QUEUE, "[]");
        prefs(ctx).edit().putString(KEY_QUEUE, "[]").commit();
        return q;
    }

    /** Cabecera (igual en la vista plegada y en la desplegada): estado, cronómetro grande, picadas y agua. */
    private static void fillHeader(RemoteViews v, JSONObject o, long sessionElapsed) {
        int fishing = o.optInt("fishing"), total = o.optInt("total");
        v.setInt(R.id.live_dot, "setColorFilter", fishing > 0 ? 0xFF22C55E : 0xFF9CA3AF);
        v.setTextViewText(R.id.status, L(o, "sub", "En curso") + "  ·  " + fmt(L(o, "fishingOf", "{0}/{1} pescando"), fishing, total));
        v.setChronometer(R.id.session_chrono, SystemClock.elapsedRealtime() - sessionElapsed, null, true);
        v.setTextViewText(R.id.bites_value, String.valueOf(o.optInt("bites")));
        v.setTextViewText(R.id.bites_label, L(o, "bites", "Picadas"));
        v.setTextViewText(R.id.water_value, o.optString("water", "—"));
        v.setTextViewText(R.id.water_label, L(o, "water", "Agua"));
    }

    /** Texto oscuro o claro según lo claro que sea el color del botón. */
    private static int onColor(int c) {
        double l = 0.299 * Color.red(c) + 0.587 * Color.green(c) + 0.114 * Color.blue(c);
        return l > 150 ? 0xFF111111 : 0xFFFFFFFF;
    }

    private static void setLine(RemoteViews v, int id, CharSequence text) {
        if (text == null || text.length() == 0) v.setViewVisibility(id, View.GONE);
        else { v.setViewVisibility(id, View.VISIBLE); v.setTextViewText(id, text); }
    }

    /** "Etiqueta: valor" con la etiqueta en negrita. */
    private static CharSequence labeled(String label, String value) {
        if (value == null || value.isEmpty()) return null;
        SpannableStringBuilder s = new SpannableStringBuilder(label + "  " + value);
        s.setSpan(new StyleSpan(android.graphics.Typeface.BOLD), 0, label.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        return s;
    }

    private static void show(Context ctx, String json) {
        NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        JSONObject o;
        try { o = json == null ? null : new JSONObject(json); } catch (Exception e) { o = null; }
        if (o == null || !o.optBoolean("active")) { nm.cancel(NOTIF_ID); return; }

        {   // crearlo siempre actualiza el nombre al idioma del móvil
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, ctx.getString(R.string.ch_session), NotificationManager.IMPORTANCE_LOW);
            ch.setDescription(ctx.getString(R.string.ch_session_desc));
            ch.setShowBadge(false);
            ch.setSound(null, null);
            ch.enableVibration(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        String pkg = ctx.getPackageName();
        long wall = System.currentTimeMillis();
        long start = o.optLong("start", wall);
        long sessionElapsed = Math.max(0, wall - start);

        // --- Vista plegada
        RemoteViews small = new RemoteViews(pkg, R.layout.notif_collapsed);
        fillHeader(small, o, sessionElapsed);

        // --- Vista desplegada
        RemoteViews big = new RemoteViews(pkg, R.layout.notif_expanded);
        fillHeader(big, o, sessionElapsed);
        big.removeAllViews(R.id.rods);
        JSONArray rodsAll = o.optJSONArray("rods");
        int n = rodsAll == null ? 0 : rodsAll.length();
        JSONArray running = new JSONArray();
        for (int i = 0; i < n; i++) {
            JSONObject r = rodsAll.optJSONObject(i);
            if (r == null) continue;
            String st = r.optString("status");
            if ("running".equals(st)) running.put(r);
            if (i >= MAX_ROWS) continue;
            RemoteViews row = new RemoteViews(pkg, R.layout.notif_rod_row);
            int color;
            try { color = Color.parseColor(r.optString("color", "#22c55e")); } catch (Exception e) { color = 0xFF22C55E; }
            row.setInt(R.id.dot, "setColorFilter", "idle".equals(st) ? 0xFF6B7280 : color);
            row.setTextViewText(R.id.name, r.optString("name"));
            row.setTextViewText(R.id.detail, r.optString("detail"));
            if ("running".equals(st)) {
                // Botón PICADA dentro de la fila, del color de los LED de la caña
                String id = r.optString("id");
                Intent bi = new Intent(ctx, SessionActionReceiver.class).setAction(SessionActionReceiver.ACTION_BITE).putExtra("rodId", id);
                PendingIntent pi = PendingIntent.getBroadcast(ctx, 100 + (id.hashCode() & 0xFFFF), bi,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
                row.setInt(R.id.btn_bg, "setColorFilter", color);
                row.setTextViewText(R.id.btn_txt, L(o, "bite", "Picada"));
                row.setTextColor(R.id.btn_txt, onColor(color));
                row.setOnClickPendingIntent(R.id.btn, pi);
                row.setViewVisibility(R.id.btn, View.VISIBLE);
            } else row.setViewVisibility(R.id.btn, View.GONE);
            if ("running".equals(st)) {
                long elapsed = Math.max(0, wall - r.optLong("since", wall));
                row.setChronometer(R.id.chrono, SystemClock.elapsedRealtime() - elapsed, null, true);
                row.setViewVisibility(R.id.idle, View.GONE);
            } else if ("paused".equals(st)) {
                row.setChronometer(R.id.chrono, SystemClock.elapsedRealtime() - r.optLong("elapsed"), null, false);
                row.setViewVisibility(R.id.idle, View.GONE);
            } else {
                row.setViewVisibility(R.id.chrono, View.GONE);
                row.setViewVisibility(R.id.idle, View.VISIBLE);
            }
            big.addView(R.id.rods, row);
        }
        setLine(big, R.id.rods_more, n > MAX_ROWS ? fmt(L(o, n - MAX_ROWS == 1 ? "more1" : "more", "+ {0} cañas más"), n - MAX_ROWS) : null);
        if (n == 0) setLine(big, R.id.rods_more, L(o, "none", "Sin cañas montadas"));
        // Sin líneas de condiciones: la notificación se queda en lo esencial
        big.setViewVisibility(R.id.div2, View.GONE);
        big.setViewVisibility(R.id.cond1, View.GONE);
        big.setViewVisibility(R.id.cond2, View.GONE);

        Intent open = new Intent(ctx, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(ctx, 1, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent repost = PendingIntent.getBroadcast(ctx, 2,
                new Intent(ctx, SessionActionReceiver.class).setAction(SessionActionReceiver.ACTION_REPOST),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        String title = o.optString("title", "Sesión en curso");
        int fishing = o.optInt("fishing"), total = o.optInt("total"), bites = o.optInt("bites");
        String plain = fmt(L(o, "fishingOf", "{0}/{1} pescando"), fishing, total) + " · " + fmt(L(o, bites == 1 ? "bite1" : "biteN", "{0} picadas"), bites);

        Notification.Builder b = new Notification.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_timer)
                .setContentTitle(title)
                .setContentText(plain)
                .setSubText(title)
                .setStyle(new Notification.DecoratedCustomViewStyle())
                .setCustomContentView(small)
                .setCustomBigContentView(big)
                .setShowWhen(false)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(Notification.CATEGORY_STATUS)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setColor(0xFF22C55E)
                .setContentIntent(content)
                .setDeleteIntent(repost);

        try { nm.notify(NOTIF_ID, b.build()); } catch (SecurityException ignored) { }
    }
}
