package com.chronocarp.app;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Chronocarp: envoltorio nativo que carga la app web desde los assets.
 * Los datos (localStorage) se guardan dentro de la app, en el propio móvil.
 */
public class MainActivity extends Activity {

    private WebView webView;

    private static final int REQ_SAVE_BACKUP = 41;
    private static final int REQ_OPEN_BACKUP = 42;
    /** Contenido de la copia pendiente de escribir mientras el usuario elige dónde guardarla. */
    private String pendingBackup = null;

    private static final int REQ_LOCATION = 51;
    private static final int REQ_NOTIFICATIONS = 52;
    private static final int REQ_PHOTO = 53;
    private android.webkit.ValueCallback<Uri[]> fileCallback;
    private File cameraFile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        webView = new WebView(this);
        webView.setBackgroundColor(0xFF000000);
        setContentView(webView);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // localStorage
        s.setAllowFileAccess(true);            // cargar assets locales
        s.setMediaPlaybackRequiresUserGesture(false);
        // Ignorar el tamano de fuente del sistema: la interfaz ya tiene sus propios tamanos
        s.setTextZoom(100);
        // Respetar el ancho del meta viewport (ancho minimo con zoom de pantalla alto)
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        // Fotos de capturas: <input type="file"> abre cámara o galería
        webView.setWebChromeClient(new android.webkit.WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, android.webkit.ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent gallery = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                Intent chooser = Intent.createChooser(gallery, getString(R.string.photo_chooser));
                try {
                    File dir = new File(getCacheDir(), "share");
                    dir.mkdirs();
                    String name = "captura-" + System.currentTimeMillis() + ".jpg";
                    cameraFile = new File(dir, name);
                    Uri out = ShareProvider.uriFor(name);
                    Intent cam = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE);
                    cam.putExtra(android.provider.MediaStore.EXTRA_OUTPUT, out);
                    cam.setClipData(android.content.ClipData.newRawUri("", out));
                    cam.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam});
                } catch (Exception e) { cameraFile = null; }
                try { startActivityForResult(chooser, REQ_PHOTO); }
                catch (Exception e) { fileCallback.onReceiveValue(null); fileCallback = null; return false; }
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView v, String url) { applyTopInset(); }
        });
        // Zona de la cámara / muesca: se pasa a la app web para que nada quede debajo
        webView.setOnApplyWindowInsetsListener((v, insets) -> {
            int px = 0;
            if (Build.VERSION.SDK_INT >= 30) {
                px = Math.max(insets.getInsets(WindowInsets.Type.displayCutout()).top,
                              insets.getInsetsIgnoringVisibility(WindowInsets.Type.statusBars()).top);
            } else if (insets.getDisplayCutout() != null) {
                px = insets.getDisplayCutout().getSafeInsetTop();
            }
            topInsetCss = Math.round(px / getResources().getDisplayMetrics().density);
            applyTopInset();
            // Teclado: se encoge la vista web para que el campo donde se escribe quede siempre visible
            if (Build.VERSION.SDK_INT >= 30) {
                int ime = insets.getInsets(WindowInsets.Type.ime()).bottom;
                android.view.ViewGroup.LayoutParams lp = webView.getLayoutParams();
                if (lp instanceof android.view.ViewGroup.MarginLayoutParams) {
                    android.view.ViewGroup.MarginLayoutParams mlp = (android.view.ViewGroup.MarginLayoutParams) lp;
                    if (mlp.bottomMargin != ime) { mlp.bottomMargin = ime; webView.setLayoutParams(mlp); }
                }
                webView.evaluateJavascript("window.onKeyboard && window.onKeyboard(" + (ime > 0) + ")", null);
            }
            return insets;
        });
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");

        BaitAlarmReceiver.ensureChannel(this);
        if (savedInstanceState != null) webView.restoreState(savedInstanceState);
        else webView.loadUrl("file:///android_asset/www/index.html");

        enterFullscreen();
    }

    /** Pantalla completa inmersiva (las barras reaparecen deslizando desde el borde). */
    private int topInsetCss = 0;

    /** Envía a la app web el alto (en px CSS) de la zona superior ocupada por la cámara o la barra de estado. */
    private void applyTopInset() {
        if (webView == null) return;
        webView.evaluateJavascript("document.documentElement.style.setProperty('--sat','" + topInsetCss + "px')", null);
    }

    private void enterFullscreen() {
        if (Build.VERSION.SDK_INT < 30) return;
        getWindow().setDecorFitsSystemWindows(false);
        WindowInsetsController c = getWindow().getInsetsController();
        if (c != null) {
            c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        }
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterFullscreen();
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        webView.saveState(out);
    }

    /** El usuario ha cambiado el modo oscuro del sistema: se avisa a la app web. */
    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        callJs("onSystemTheme", isNight() ? "dark" : "light");
    }

    private boolean isNight() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    }

    /** Actividad visible ahora mismo (para avisar a la app web de acciones hechas desde la notificación). */
    private static java.lang.ref.WeakReference<MainActivity> current = new java.lang.ref.WeakReference<>(null);

    /** Estado de la actualización (lo llama UpdateReceiver). */
    static void notifyUpdate(String state) {
        MainActivity a = current.get();
        if (a != null) a.callJs("onUpdateState", state);
    }

    /** Al volver de los ajustes de "instalar apps desconocidas". */
    private boolean waitingInstallPermission = false;

    static void notifyPendingActions() {
        MainActivity a = current.get();
        if (a != null) a.callJs("onNativeActions", "");
    }

    /**
     * Botón atrás: primero se lo pregunta a la app (cierra mapa, ventanas o vuelve a
     * la pestaña Cañas). Solo si no queda nada que cerrar, la app pasa a segundo plano
     * sin cerrarse, para que la sesión y los cronómetros sigan.
     */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) { moveTaskToBack(true); return; }
        webView.evaluateJavascript("(window.onNativeBack ? window.onNativeBack() : 'exit')", r -> {
            if (r == null || r.contains("exit")) moveTaskToBack(true);
        });
    }

    @Override protected void onResume() {
        super.onResume(); webView.onResume();
        current = new java.lang.ref.WeakReference<>(this);
        SessionNotifier.restore(getApplicationContext());
        callJs("onNativeActions", "");
        callJs("onNotifPermission", notificationsOn() ? "on" : "off");
        if (waitingInstallPermission) {
            waitingInstallPermission = false;
            callJs("onInstallPermission", canInstall() ? "granted" : "denied");
        }
    }

    private boolean canInstall() {
        return getPackageManager().canRequestPackageInstalls();
    }

    private String appVersion() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
        catch (Exception e) { return "0"; }
    }

    /** Descarga el APK de la actualización (con progreso) y lo instala con el instalador de Android. */
    private void downloadAndInstall(final String url) {
        new Thread(() -> {
            File f = new File(getCacheDir(), "chronocarp-update.apk");
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setInstanceFollowRedirects(true);
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent", "Chronocarp/" + appVersion() + " (Android)");
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {           // redirección a otro dominio (GitHub)
                    String loc = c.getHeaderField("Location");
                    c.disconnect();
                    c = (HttpURLConnection) new URL(loc).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    code = c.getResponseCode();
                }
                if (code != 200) throw new Exception("HTTP " + code);
                long total = c.getContentLengthLong();
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(f)) {
                    byte[] buf = new byte[16384];
                    long done = 0; int n, lastPct = -1;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int pct = (int) (done * 100 / total);
                            if (pct != lastPct) { lastPct = pct; callJs("onUpdateProgress", String.valueOf(pct)); }
                        }
                    }
                }
                callJs("onUpdateState", "installing");
                install(f);
            } catch (Exception e) {
                callJs("onUpdateState", "error");
            } finally {
                if (c != null) c.disconnect();
            }
        }).start();
    }

    private void install(File apk) throws Exception {
        android.content.pm.PackageInstaller pi = getPackageManager().getPackageInstaller();
        android.content.pm.PackageInstaller.SessionParams params =
            new android.content.pm.PackageInstaller.SessionParams(android.content.pm.PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getPackageName());
        // Android 12+: si Chronocarp ya instaló la versión anterior, se actualiza sin pedir confirmación
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(android.content.pm.PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(params);
        try (android.content.pm.PackageInstaller.Session session = pi.openSession(id)) {
            try (InputStream in = new java.io.FileInputStream(apk); OutputStream out = session.openWrite("chronocarp", 0, apk.length())) {
                byte[] buf = new byte[65536];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                session.fsync(out);
            }
            Intent i = new Intent(this, UpdateReceiver.class);
            int flags = android.app.PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? android.app.PendingIntent.FLAG_MUTABLE : 0);
            android.app.PendingIntent pend = android.app.PendingIntent.getBroadcast(this, id, i, flags);
            session.commit(pend.getIntentSender());
        }
    }

    /** ¿Puede la app mostrar la notificación de sesión? (permiso, interruptor de la app y canal) */
    private boolean notificationsOn() {
        android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || !nm.areNotificationsEnabled()) return false;
        android.app.NotificationChannel ch = nm.getNotificationChannel(SessionNotifier.CHANNEL_ID);
        return ch == null || ch.getImportance() != android.app.NotificationManager.IMPORTANCE_NONE;
    }
    @Override protected void onDestroy() { if (current.get() == this) current.clear(); super.onDestroy(); }
    @Override protected void onPause()  { webView.onPause(); super.onPause(); }

    /** Llama a una función global de la app web con un argumento de texto. */
    private void callJs(String fn, String arg) {
        final String js = "window." + fn + " && window." + fn + "(" + (arg == null ? "null" : JSONObject.quote(arg)) + ")";
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri uri = (resultCode == RESULT_OK && data != null) ? data.getData() : null;

        if (requestCode == REQ_PHOTO) {
            Uri result = null;
            if (resultCode == RESULT_OK) {
                if (uri != null) result = uri;                                   // galería
                else if (cameraFile != null && cameraFile.length() > 0) result = ShareProvider.uriFor(cameraFile.getName());   // cámara
            }
            if (fileCallback != null) fileCallback.onReceiveValue(result == null ? null : new Uri[]{result});
            fileCallback = null;
            return;
        }

        if (requestCode == REQ_SAVE_BACKUP) {
            String content = pendingBackup;
            pendingBackup = null;
            if (uri == null || content == null) { callJs("onBackupSaved", "cancel"); return; }
            try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(content.getBytes(StandardCharsets.UTF_8));
                callJs("onBackupSaved", "ok");
            } catch (Exception e) {
                callJs("onBackupSaved", "error");
            }
        } else if (requestCode == REQ_OPEN_BACKUP) {
            if (uri == null) { callJs("onBackupLoaded", null); return; }
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                ByteArrayOutputStream buf = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int n;
                while ((n = in.read(chunk)) > 0) {
                    buf.write(chunk, 0, n);
                    if (buf.size() > 5_000_000) throw new IllegalStateException("Archivo demasiado grande");
                }
                callJs("onBackupLoaded", buf.toString("UTF-8"));
            } catch (Exception e) {
                callJs("onBackupLoaded", "");
            }
        }
    }

    /* ---------- Ubicación ---------- */

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void sendLocation(String json) { callJs("onNativeLocation", json); }

    /** true: la siguiente ubicación se pide precisa (GPS) para situar la caña en el mapa. */
    private boolean preciseNext = false;

    private void fetchLocationFor() {
        if (preciseNext) { preciseNext = false; fetchPreciseLocation(); } else fetchLocation();
    }

    /**
     * Posición para situar la caña, en tiempo real: primero la última conocida
     * (al instante) y después cada lectura mejor del GPS, hasta tener < 12 m o
     * pasar 25 s. Se envía a onNativeGps({lat, lon, acc, final}).
     */
    private LocationListener gpsListener = null;

    private void sendGps(Location l, boolean fin) {
        callJs("onNativeGps", "{\"lat\":" + l.getLatitude() + ",\"lon\":" + l.getLongitude()
            + ",\"acc\":" + (l.hasAccuracy() ? l.getAccuracy() : 999) + ",\"final\":" + fin + "}");
    }

    @SuppressWarnings({"MissingPermission", "deprecation"})
    private void stopGps() {
        final LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm != null && gpsListener != null) lm.removeUpdates(gpsListener);
        gpsListener = null;
    }

    @SuppressWarnings({"MissingPermission", "deprecation"})
    private void fetchPreciseLocation() {
        stopGps();
        final LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) { callJs("onNativeGps", "{\"error\":\"unavailable\"}"); return; }
        final boolean gps = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
        final boolean net = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        if (!gps && !net) { callJs("onNativeGps", "{\"error\":\"disabled\"}"); return; }
        // 1) Al instante: la última posición conocida (menos de 10 min)
        Location last = null;
        for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER}) {
            try {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && System.currentTimeMillis() - l.getTime() < 10 * 60_000L
                    && (last == null || l.getTime() > last.getTime())) last = l;
            } catch (Exception ignored) { }
        }
        if (last != null) {
            boolean good = System.currentTimeMillis() - last.getTime() < 30_000L && last.hasAccuracy() && last.getAccuracy() <= 12;
            sendGps(last, good);
            if (good) return;
        }
        // 2) Lecturas nuevas: se envía cada una que mejore la anterior
        final float[] bestAcc = {last != null && last.hasAccuracy() ? last.getAccuracy() : Float.MAX_VALUE};
        final Location[] best = {last};
        final Handler h = new Handler(Looper.getMainLooper());
        final LocationListener listener = new LocationListener() {
            @Override public void onLocationChanged(Location l) {
                if (gpsListener != this) return;
                float acc = l.hasAccuracy() ? l.getAccuracy() : 999;
                if (acc > bestAcc[0] && best[0] != null && System.currentTimeMillis() - best[0].getTime() < 60_000L) return;
                bestAcc[0] = acc; best[0] = l;
                boolean fin = acc <= 12;
                sendGps(l, fin);
                if (fin) stopGps();
            }
            @Override public void onStatusChanged(String p, int s, Bundle b) { }
            @Override public void onProviderEnabled(String p) { }
            @Override public void onProviderDisabled(String p) { }
        };
        gpsListener = listener;
        try {
            if (gps) lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 0, 0, listener, Looper.getMainLooper());
            if (net) lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 0, 0, listener, Looper.getMainLooper());
        } catch (Exception e) { gpsListener = null; callJs("onNativeGps", "{\"error\":\"unavailable\"}"); return; }
        h.postDelayed(() -> {
            if (gpsListener != listener) return;
            stopGps();
            if (best[0] != null) sendGps(best[0], true); else callJs("onNativeGps", "{\"error\":\"timeout\"}");
        }, 25_000);
    }

    /** Obtiene una ubicación aproximada (red o GPS) y la envía a la app web. */
    @SuppressWarnings({"MissingPermission", "deprecation"})
    private void fetchLocation() {
        final LocationManager lm = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) { sendLocation("{\"error\":\"unavailable\"}"); return; }
        boolean net = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        boolean gps = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
        if (!net && !gps) { sendLocation("{\"error\":\"disabled\"}"); return; }

        // Si hay una posición reciente (menos de 20 min) se usa directamente
        Location best = null;
        for (String p : new String[]{LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.PASSIVE_PROVIDER}) {
            try {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && (best == null || l.getTime() > best.getTime())) best = l;
            } catch (Exception ignored) { }
        }
        if (best != null && System.currentTimeMillis() - best.getTime() < 20 * 60_000L) { deliver(best); return; }

        final String provider = net ? LocationManager.NETWORK_PROVIDER : LocationManager.GPS_PROVIDER;
        final Location fallback = best;
        final boolean[] done = {false};
        final Handler h = new Handler(Looper.getMainLooper());
        final LocationListener listener = new LocationListener() {
            @Override public void onLocationChanged(Location l) {
                if (done[0]) return;
                done[0] = true;
                lm.removeUpdates(this);
                deliver(l);
            }
            @Override public void onStatusChanged(String p, int s, Bundle b) { }
            @Override public void onProviderEnabled(String p) { }
            @Override public void onProviderDisabled(String p) { }
        };
        try {
            lm.requestLocationUpdates(provider, 0, 0, listener, Looper.getMainLooper());
        } catch (Exception e) {
            if (fallback != null) deliver(fallback); else sendLocation("{\"error\":\"unavailable\"}");
            return;
        }
        // Tiempo máximo de espera: se usa la última conocida aunque sea antigua
        h.postDelayed(() -> {
            if (done[0]) return;
            done[0] = true;
            lm.removeUpdates(listener);
            if (fallback != null) deliver(fallback); else sendLocation("{\"error\":\"timeout\"}");
        }, 25_000);
    }

    private void deliver(Location l) {
        sendLocation("{\"lat\":" + l.getLatitude() + ",\"lon\":" + l.getLongitude() + ",\"acc\":" + l.getAccuracy() + "}");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == REQ_LOCATION) {
            if (hasLocationPermission()) fetchLocationFor();
            else if (preciseNext) { preciseNext = false; callJs("onNativeGps", "{\"error\":\"denied\"}"); }
            else sendLocation("{\"error\":\"denied\"}");
        }
        if (requestCode == REQ_NOTIFICATIONS) {
            SessionNotifier.restore(getApplicationContext());   // se publicó antes del permiso: volver a mostrarla
            callJs("onNotifPermission", notificationsOn() ? "on" : "off");
        }
    }

    /** Puente JS → Android: pantalla encendida, copias, ubicación, internet y avisos. */
    private class Bridge {
        @JavascriptInterface
        public void setKeepAwake(final boolean on) {
            runOnUiThread(() -> {
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        /** Abre el selector de Android para guardar la copia (Google Drive, Descargas…). */
        @JavascriptInterface
        public void saveBackup(final String json, final String fileName) {
            runOnUiThread(() -> {
                pendingBackup = json;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("application/json");
                i.putExtra(Intent.EXTRA_TITLE, fileName);
                try { startActivityForResult(i, REQ_SAVE_BACKUP); }
                catch (Exception e) { pendingBackup = null; callJs("onBackupSaved", "error"); }
            });
        }

        /** Guarda la copia directamente en Descargas/Chronocarp (sin preguntar dónde). */
        @JavascriptInterface
        public void saveBackupToDownloads(final String json, final String fileName) {
            if (Build.VERSION.SDK_INT < 29) { saveBackup(json, fileName); return; }   // Android 8–9: selector
            new Thread(() -> {
                try {
                    android.content.ContentValues v = new android.content.ContentValues();
                    v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, fileName);
                    v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/json");
                    v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/Chronocarp");
                    Uri uri = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                    if (uri == null) throw new Exception("sin uri");
                    try (OutputStream os = getContentResolver().openOutputStream(uri)) {
                        os.write(json.getBytes(StandardCharsets.UTF_8));
                    }
                    callJs("onBackupSaved", "downloads");
                } catch (Exception e) {
                    callJs("onBackupSaved", "error");
                }
            }).start();
        }

        /** Comparte el archivo de la copia (WhatsApp, Telegram, correo, Drive, Dropbox…). */
        @JavascriptInterface
        public void shareBackup(final String json, final String fileName) {
            new Thread(() -> {
                try {
                    File dir = new File(getCacheDir(), "share");
                    if (!dir.exists()) dir.mkdirs();
                    File[] old = dir.listFiles();
                    if (old != null) for (File f : old) if (f.getName().endsWith(".json")) f.delete();
                    String safe = fileName.replaceAll("[^\\p{L}\\p{N}._-]", "_");
                    File out = new File(dir, safe);
                    try (FileOutputStream fo = new FileOutputStream(out)) { fo.write(json.getBytes(StandardCharsets.UTF_8)); }
                    final Uri uri = ShareProvider.uriFor(safe);
                    runOnUiThread(() -> {
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType("application/json");
                        send.putExtra(Intent.EXTRA_STREAM, uri);
                        send.putExtra(Intent.EXTRA_SUBJECT, safe);
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        send.setClipData(android.content.ClipData.newRawUri("", uri));
                        try {
                            startActivity(Intent.createChooser(send, null));
                            callJs("onBackupSaved", "shared");
                        } catch (Exception e) { callJs("onBackupSaved", "error"); }
                    });
                } catch (Exception e) {
                    callJs("onBackupSaved", "error");
                }
            }).start();
        }

        /** Pide la ubicación (solicitando el permiso la primera vez). */
        @JavascriptInterface
        public void requestLocation() {
            runOnUiThread(() -> {
                if (hasLocationPermission()) { fetchLocationFor(); return; }
                requestPermissions(new String[]{Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}, REQ_LOCATION);
            });
        }

        /** Igual que requestLocation pero con el GPS, para situar la caña en el mapa. */
        @JavascriptInterface
        public void requestPreciseLocation() {
            runOnUiThread(() -> { preciseNext = true; requestLocation(); });
        }

        /** Versión instalada (versionName), para comparar con la última publicada. */
        @JavascriptInterface
        public String getAppVersion() { return appVersion(); }

        /** ¿Tiene Chronocarp permiso para instalar actualizaciones? */
        @JavascriptInterface
        public boolean canInstallUpdates() { return canInstall(); }

        /** Abre los ajustes de Android para permitir que Chronocarp instale actualizaciones. */
        @JavascriptInterface
        public void openInstallPermission() {
            runOnUiThread(() -> {
                waitingInstallPermission = true;
                try {
                    startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    waitingInstallPermission = false;
                    callJs("onInstallPermission", "denied");
                }
            });
        }

        /** Descarga e instala la actualización. */
        @JavascriptInterface
        public void installUpdate(final String url) { if (!BuildConfig.STORE) downloadAndInstall(url); }

        /** ¿Es la versión de Google Play? Entonces las actualizaciones las gestiona la tienda. */
        @JavascriptInterface
        public boolean isStoreBuild() { return BuildConfig.STORE; }

        /** Ancho de pantalla en dp con el tamano de visualizacion por defecto (ignora el zoom del sistema). */
        @JavascriptInterface
        public int stableWidthDp() {
            android.util.DisplayMetrics m = getResources().getDisplayMetrics();
            int px = Math.min(m.widthPixels, m.heightPixels);
            int dens = android.os.Build.VERSION.SDK_INT >= 24 ? android.util.DisplayMetrics.DENSITY_DEVICE_STABLE : m.densityDpi;
            return Math.round(px * 160f / dens);
        }

        /** Deja de escuchar el GPS (al cerrar el mapa). */
        @JavascriptInterface
        public void stopPreciseLocation() { runOnUiThread(MainActivity.this::stopGps); }

        /** Descarga una URL en segundo plano y devuelve el texto a onHttpResult(id, estado, cuerpo). */
        @JavascriptInterface
        public void httpGet(final String id, final String url) {
            new Thread(() -> {
                int status = 0;
                String body = "";
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(20000);
                    c.setRequestProperty("User-Agent", "Chronocarp/" + appVersion() + " (Android)");
                    c.setRequestProperty("Accept", "application/json");
                    status = c.getResponseCode();
                    InputStream in = status < 400 ? c.getInputStream() : c.getErrorStream();
                    if (in != null) {
                        ByteArrayOutputStream buf = new ByteArrayOutputStream();
                        byte[] chunk = new byte[8192];
                        int n;
                        while ((n = in.read(chunk)) > 0) buf.write(chunk, 0, n);
                        body = buf.toString("UTF-8");
                        in.close();
                    }
                } catch (Exception e) {
                    status = 0;
                } finally {
                    if (c != null) c.disconnect();
                }
                final String js = "window.onHttpResult && window.onHttpResult(" + JSONObject.quote(id) + "," + status + "," + JSONObject.quote(body) + ")";
                runOnUiThread(() -> webView.evaluateJavascript(js, null));
            }).start();
        }

        /** Comparte el resumen de una sesión: imagen PNG (base64) + texto, con el menú de Android. */
        @JavascriptInterface
        public void shareImage(final String base64Png, final String text, final String fileName) {
            new Thread(() -> {
                try {
                    File dir = new File(getCacheDir(), "share");
                    if (!dir.exists()) dir.mkdirs();
                    File[] old = dir.listFiles();
                    if (old != null) for (File f : old) f.delete();      // solo se guarda el último resumen
                    String safe = fileName == null ? "Chronocarp.png" : fileName.replaceAll("[^\\p{L}\\p{N}._-]", "_");
                    File out = new File(dir, safe);
                    try (FileOutputStream fo = new FileOutputStream(out)) {
                        fo.write(android.util.Base64.decode(base64Png, android.util.Base64.DEFAULT));
                    }
                    final Uri uri = ShareProvider.uriFor(safe);
                    runOnUiThread(() -> {
                        Intent send = new Intent(Intent.ACTION_SEND);
                        send.setType("image/png");
                        send.putExtra(Intent.EXTRA_STREAM, uri);
                        if (text != null) send.putExtra(Intent.EXTRA_TEXT, text);
                        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                        send.setClipData(android.content.ClipData.newRawUri("", uri));
                        startActivity(Intent.createChooser(send, getString(R.string.share_chooser)));
                    });
                } catch (Exception e) {
                    callJs("onShareError", "error");
                }
            }).start();
        }

        /** Abre la web, la política de privacidad o el correo de soporte fuera de la app. */
        @JavascriptInterface
        public void openUrl(final String url) {
            if (url == null || !(url.startsWith("https://chronocarp.app") || url.startsWith("mailto:support@chronocarp.app"))) return;
            runOnUiThread(() -> {
                try {
                    Intent i = new Intent(url.startsWith("mailto:") ? Intent.ACTION_SENDTO : Intent.ACTION_VIEW, Uri.parse(url));
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(i);
                } catch (Exception e) {
                    callJs("onLinkError", "error");
                }
            });
        }

        /** Comparte un texto (recomendar la app) con el menú de Android. */
        @JavascriptInterface
        public void shareText(final String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(send, null));
            });
        }

        /** ¿Está el sistema en modo oscuro? */
        @JavascriptInterface
        public boolean isSystemDark() { return isNight(); }

        /** Ajusta el color de fondo nativo al tema de la app (evita destellos). */
        @JavascriptInterface
        public void setDarkTheme(final boolean dark) {
            runOnUiThread(() -> {
                int c = dark ? 0xFF000000 : 0xFFF2F2EF;
                webView.setBackgroundColor(c);
                getWindow().getDecorView().setBackgroundColor(c);
            });
        }

        /** Programa (o cancela) los avisos de cebo agotado. */
        @JavascriptInterface
        public void syncBaitAlarms(final String json) {
            BaitAlarmReceiver.sync(getApplicationContext(), json);
        }

        /** Muestra, actualiza o quita la notificación fija "Sesión en curso". */
        @JavascriptInterface
        public void setSessionNotification(final String json) {
            SessionNotifier.update(getApplicationContext(), json);
        }

        /** Acciones hechas desde la notificación que la app aún no ha aplicado (JSON). */
        @JavascriptInterface
        public String takePendingActions() {
            return SessionNotifier.takeQueue(getApplicationContext());
        }

        /** Pide el permiso de notificaciones (Android 13 o superior). */
        @JavascriptInterface
        public void requestNotificationPermission() {
            if (Build.VERSION.SDK_INT >= 33) runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    getSharedPreferences("session_notif", MODE_PRIVATE).edit().putBoolean("asked_perm", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS);
                }
            });
        }

        @JavascriptInterface
        public boolean notificationsEnabled() { return notificationsOn(); }

        /** ACTIVAR: pide el permiso si Android aún deja preguntar; si no, abre los ajustes de notificaciones de la app. */
        @JavascriptInterface
        public void enableNotifications() {
            runOnUiThread(() -> {
                android.content.SharedPreferences sp = getSharedPreferences("session_notif", MODE_PRIVATE);
                boolean asked = sp.getBoolean("asked_perm", false);
                if (Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                        && (!asked || shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))) {
                    sp.edit().putBoolean("asked_perm", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFICATIONS);
                    return;
                }
                try {
                    Intent i = new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                            .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
                    startActivity(i);
                } catch (Exception e) {
                    startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                }
            });
        }

        /** Abre el selector de Android para elegir una copia y restaurarla. */
        @JavascriptInterface
        public void openBackup() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(i, REQ_OPEN_BACKUP); }
                catch (Exception e) { callJs("onBackupLoaded", ""); }
            });
        }
    }
}
