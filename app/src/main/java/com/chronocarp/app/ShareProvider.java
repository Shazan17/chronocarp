package com.chronocarp.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;

/**
 * Proveedor mínimo para compartir las imágenes de resumen guardadas en la
 * caché de la app (cache/share/) con WhatsApp, Telegram, Gmail, etc.
 * Solo sirve archivos de esa carpeta; además deja a la cámara escribir la foto de una captura.
 */
public class ShareProvider extends ContentProvider {

    static final String AUTHORITY = BuildConfig.APPLICATION_ID + ".share";

    static Uri uriFor(String fileName) {
        return Uri.parse("content://" + AUTHORITY + "/" + Uri.encode(fileName));
    }

    private File fileFor(Uri uri, boolean mustExist) throws FileNotFoundException {
        String name = uri.getLastPathSegment();
        if (name == null || name.contains("/") || name.contains("..")) throw new FileNotFoundException();
        File f = new File(new File(getContext().getCacheDir(), "share"), name);
        if (mustExist && !f.exists()) throw new FileNotFoundException(name);
        return f;
    }
    private File fileFor(Uri uri) throws FileNotFoundException { return fileFor(uri, true); }

    @Override public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        // Escritura solo para la foto que hace la cámara (captura-*.jpg)
        if (mode != null && mode.contains("w")) {
            File f = fileFor(uri, false);
            if (!f.getName().startsWith("captura-")) throw new FileNotFoundException();
            f.getParentFile().mkdirs();
            return ParcelFileDescriptor.open(f, ParcelFileDescriptor.MODE_READ_WRITE | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE);
        }
        return ParcelFileDescriptor.open(fileFor(uri), ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override
    public Cursor query(Uri uri, String[] projection, String selection, String[] args, String sort) {
        try {
            File f = fileFor(uri);
            MatrixCursor c = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE});
            c.addRow(new Object[]{f.getName(), f.length()});
            return c;
        } catch (FileNotFoundException e) {
            return null;
        }
    }

    @Override public String getType(Uri uri) {
        String n = uri.getLastPathSegment();
        if (n != null && n.endsWith(".json")) return "application/json";
        return n != null && n.endsWith(".jpg") ? "image/jpeg" : "image/png";
    }
    @Override public Uri insert(Uri uri, ContentValues values) { return null; }
    @Override public int delete(Uri uri, String selection, String[] args) { return 0; }
    @Override public int update(Uri uri, ContentValues values, String selection, String[] args) { return 0; }
}
