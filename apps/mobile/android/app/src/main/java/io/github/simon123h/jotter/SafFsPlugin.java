package io.github.simon123h.jotter;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.util.Base64;
import android.webkit.MimeTypeMap;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Storage Access Framework (SAF) file access plugin using DocumentsContract cursors directly
 * so directory listings take a single Binder IPC query per folder instead of N+1 DocumentFile calls.
 */
@CapacitorPlugin(name = "SafFs")
public class SafFsPlugin extends Plugin {

    private static final String[] CHILD_PROJECTION = new String[] {
        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
        DocumentsContract.Document.COLUMN_SIZE,
        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
    };

    private static final String[] META_PROJECTION = new String[] {
        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        DocumentsContract.Document.COLUMN_MIME_TYPE,
        DocumentsContract.Document.COLUMN_SIZE,
        DocumentsContract.Document.COLUMN_LAST_MODIFIED,
    };

    private final ExecutorService executor = Executors.newFixedThreadPool(4);
    /** Cache of (treeUri + "|" + normalizedRelPath) -> documentId to avoid O(N^2) directory scans on cold sync. */
    private final ConcurrentHashMap<String, String> docIdCache = new ConcurrentHashMap<>();

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        String initialPath = call.getString("initialPath");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && initialPath != null && !initialPath.trim().isEmpty()) {
            String clean = initialPath.trim().replaceAll("^/+|/+$", "");
            String docId = "primary:Documents/" + clean;
            Uri initialUri = DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", docId);
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri);
        }
        startActivityForResult(call, intent, "handlePickFolderResult");
    }

    @ActivityCallback
    private void handlePickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            call.reject("cancelled");
            return;
        }
        Uri treeUri = result.getData().getData();
        int takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, takeFlags);
        } catch (SecurityException e) {
            call.reject("Failed to persist folder permission: " + e.getMessage());
            return;
        }

        String name = "Vault";
        try {
            String rootDocId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri rootUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootDocId);
            Meta meta = queryMeta(getContext().getContentResolver(), rootUri);
            if (meta != null && meta.name != null && !meta.name.isEmpty()) {
                name = meta.name;
            }
        } catch (Exception ignored) {
            // Fall back to default label
        }

        JSObject ret = new JSObject();
        ret.put("treeUri", treeUri.toString());
        ret.put("name", name);
        call.resolve(ret);
    }

    @PluginMethod
    public void hasTreePermission(PluginCall call) {
        String treeUriStr = call.getString("treeUri");
        if (treeUriStr == null || treeUriStr.isEmpty()) {
            call.resolve(new JSObject().put("granted", false));
            return;
        }
        Uri target = Uri.parse(treeUriStr);
        boolean granted = false;
        for (android.content.UriPermission perm : getContext().getContentResolver().getPersistedUriPermissions()) {
            if (perm.getUri().equals(target) && perm.isReadPermission() && perm.isWritePermission()) {
                granted = true;
                break;
            }
        }
        call.resolve(new JSObject().put("granted", granted));
    }

    @PluginMethod
    public void list(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            ContentResolver cr = getContext().getContentResolver();
            String dirPath = normalizePath(path);
            String dirDocId = resolveDocId(cr, treeUri, dirPath);
            if (dirDocId == null) {
                throw new FileNotFoundException("Folder not found: " + path);
            }
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, dirDocId);
            JSArray files = new JSArray();
            java.util.HashSet<String> presentKeys = new java.util.HashSet<>();
            try (Cursor cursor = cr.query(childrenUri, CHILD_PROJECTION, null, null, null)) {
                if (cursor == null) {
                    throw new IOException("Cannot list folder: " + path);
                }
                while (cursor.moveToNext()) {
                    String docId = cursor.getString(0);
                    String name = cursor.getString(1);
                    String mime = cursor.getString(2);
                    long size = cursor.isNull(3) ? 0L : cursor.getLong(3);
                    long mtime = cursor.isNull(4) ? 0L : cursor.getLong(4);
                    String safeName = name == null ? "" : name;
                    if (docId != null && !safeName.isEmpty()) {
                        String childKey = cacheKey(treeUri, joinPath(dirPath, safeName));
                        docIdCache.put(childKey, docId);
                        presentKeys.add(childKey);
                    }
                    JSObject entry = new JSObject();
                    entry.put("name", safeName);
                    entry.put("type", DocumentsContract.Document.MIME_TYPE_DIR.equals(mime) ? "directory" : "file");
                    entry.put("size", size);
                    entry.put("mtime", mtime);
                    files.put(entry);
                }
            }
            // Prune cached direct children that disappeared (e.g. deleted by Syncthing)
            String dirPrefix = cacheKey(treeUri, dirPath) + (dirPath.isEmpty() ? "" : "/");
            docIdCache.keySet().removeIf((k) -> k.startsWith(dirPrefix) && k.indexOf('/', dirPrefix.length()) == -1 && !presentKeys.contains(k));
            JSObject ret = new JSObject();
            ret.put("files", files);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void stat(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            ContentResolver cr = getContext().getContentResolver();
            String docId = resolveDocId(cr, treeUri, path);
            if (docId == null) {
                throw new FileNotFoundException("Not found: " + path);
            }
            Meta meta = queryMeta(cr, DocumentsContract.buildDocumentUriUsingTree(treeUri, docId));
            if (meta == null) {
                evictCache(treeUri, path);
                docId = resolveDocId(cr, treeUri, path);
                if (docId != null) {
                    meta = queryMeta(cr, DocumentsContract.buildDocumentUriUsingTree(treeUri, docId));
                }
            }
            if (meta == null) {
                throw new FileNotFoundException("Not found: " + path);
            }
            JSObject ret = new JSObject();
            ret.put("size", meta.size);
            ret.put("mtime", meta.mtime);
            ret.put("type", meta.isDir ? "directory" : "file");
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void readText(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            ContentResolver cr = getContext().getContentResolver();
            String docId = resolveDocId(cr, treeUri, path);
            if (docId == null) {
                throw new FileNotFoundException("File not found: " + path);
            }
            String data;
            try {
                data = readStreamUtf8(cr, DocumentsContract.buildDocumentUriUsingTree(treeUri, docId));
            } catch (FileNotFoundException stale) {
                // Retry once in case a cached documentId went stale
                evictCache(treeUri, path);
                docId = resolveDocId(cr, treeUri, path);
                if (docId == null) throw stale;
                data = readStreamUtf8(cr, DocumentsContract.buildDocumentUriUsingTree(treeUri, docId));
            }
            call.resolve(new JSObject().put("data", data));
        });
    }

    @PluginMethod
    public void writeText(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            String data = call.getString("data", "");
            Uri docUri = writeBytes(treeUri, path, data.getBytes(StandardCharsets.UTF_8));
            Meta meta = queryMeta(getContext().getContentResolver(), docUri);
            JSObject ret = new JSObject();
            if (meta != null) {
                ret.put("size", meta.size);
                ret.put("mtime", meta.mtime);
            }
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void writeBase64(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            String data = call.getString("data", "");
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            writeBytes(treeUri, path, bytes);
            call.resolve();
        });
    }

    @PluginMethod
    public void rename(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String from = call.getString("from", "");
            String to = call.getString("to", "");
            ContentResolver cr = getContext().getContentResolver();

            String srcDocId = resolveDocId(cr, treeUri, from);
            if (srcDocId == null) {
                throw new FileNotFoundException("Source not found: " + from);
            }

            List<String> fromSegs = segments(from);
            List<String> toSegs = segments(to);
            if (toSegs.isEmpty()) {
                throw new IllegalArgumentException("Target path cannot be empty");
            }
            String srcParentDocId = resolveParentDocId(cr, treeUri, fromSegs, false);
            String dstParentDocId = resolveParentDocId(cr, treeUri, toSegs, true);
            String dstName = toSegs.get(toSegs.size() - 1);

            // Remove an existing file at destination only via overwrite-after-copy so data is never lost on failure
            String existingDst = findChildDocId(cr, treeUri, dstParentDocId, dstName);
            if (existingDst != null && !existingDst.equals(srcDocId)) {
                Uri srcUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, srcDocId);
                Uri dstUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, existingDst);
                byte[] bytes = readStreamBytes(cr, srcUri);
                writeToUri(cr, dstUri, to, bytes);
                try {
                    DocumentsContract.deleteDocument(cr, srcUri);
                } catch (FileNotFoundException ignored) {
                    // Already gone
                }
                evictCache(treeUri, from);
                docIdCache.put(cacheKey(treeUri, normalizePath(to)), existingDst);
                call.resolve();
                return;
            }

            Uri srcUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, srcDocId);
            if (!srcParentDocId.equals(dstParentDocId)) {
                Uri srcParentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, srcParentDocId);
                Uri dstParentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, dstParentDocId);
                Uri moved = DocumentsContract.moveDocument(cr, srcUri, srcParentUri, dstParentUri);
                if (moved == null) {
                    throw new IOException("Failed to move " + from + " to " + to);
                }
                srcUri = moved;
            }

            String srcName = fromSegs.isEmpty() ? "" : fromSegs.get(fromSegs.size() - 1);
            if (!srcName.equals(dstName)) {
                Uri renamed = DocumentsContract.renameDocument(cr, srcUri, dstName);
                if (renamed == null) {
                    throw new IOException("Failed to rename " + from + " to " + to);
                }
                srcUri = renamed;
            }
            evictCache(treeUri, from);
            evictCache(treeUri, to);
            docIdCache.put(cacheKey(treeUri, normalizePath(to)), DocumentsContract.getDocumentId(srcUri));
            call.resolve();
        });
    }

    @PluginMethod
    public void remove(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            ContentResolver cr = getContext().getContentResolver();
            String docId = resolveDocId(cr, treeUri, path);
            if (docId != null) {
                try {
                    DocumentsContract.deleteDocument(cr, DocumentsContract.buildDocumentUriUsingTree(treeUri, docId));
                } catch (FileNotFoundException ignored) {
                    // Already gone
                }
            }
            evictCache(treeUri, path);
            call.resolve();
        });
    }

    @PluginMethod
    public void removeDir(PluginCall call) {
        remove(call);
    }

    @PluginMethod
    public void mkdir(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            ContentResolver cr = getContext().getContentResolver();
            ensureDir(cr, treeUri, segments(path));
            call.resolve();
        });
    }

    @PluginMethod
    public void copyToCache(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            File cached = copyDocumentToCache(treeUri, path);
            call.resolve(new JSObject().put("uri", "file://" + cached.getAbsolutePath()));
        });
    }

    @PluginMethod
    public void openFile(PluginCall call) {
        runAsync(call, () -> {
            Uri treeUri = requireTreeUri(call);
            String path = call.getString("path", "");
            File cached = copyDocumentToCache(treeUri, path);
            String authority = getContext().getPackageName() + ".fileprovider";
            Uri contentUri = FileProvider.getUriForFile(getContext(), authority, cached);
            String mime = guessMimeType(cached.getName());
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(contentUri, mime);
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            android.app.Activity activity = getActivity();
            if (activity == null) {
                call.reject("Activity is no longer available");
                return;
            }
            activity.runOnUiThread(() -> {
                try {
                    activity.startActivity(intent);
                    call.resolve();
                } catch (Exception e) {
                    call.reject("No app found to open this file: " + e.getMessage());
                }
            });
        });
    }

    private File copyDocumentToCache(Uri treeUri, String path) throws IOException {
        ContentResolver cr = getContext().getContentResolver();
        String docId = resolveDocId(cr, treeUri, path);
        if (docId == null) {
            throw new FileNotFoundException("File not found: " + path);
        }

        List<String> segs = segments(path);
        String name = segs.isEmpty() ? "attachment" : segs.get(segs.size() - 1);
        String folderHash = Integer.toHexString((treeUri.toString() + "|" + normalizePath(path)).hashCode());
        File dir = new File(new File(getContext().getCacheDir(), "attachments"), folderHash);
        if (!dir.exists() && !dir.mkdirs()) {
            throw new IOException("Failed to create cache directory");
        }
        File outFile = new File(dir, name);
        if (!outFile.getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)) {
            throw new IOException("Invalid attachment path: " + path);
        }

        Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
        try {
            streamDocumentToFile(cr, docUri, outFile);
        } catch (FileNotFoundException stale) {
            evictCache(treeUri, path);
            docId = resolveDocId(cr, treeUri, path);
            if (docId == null) throw stale;
            streamDocumentToFile(cr, DocumentsContract.buildDocumentUriUsingTree(treeUri, docId), outFile);
        }
        return outFile;
    }

    private void streamDocumentToFile(ContentResolver cr, Uri docUri, File outFile) throws IOException {
        try (InputStream in = cr.openInputStream(docUri)) {
            if (in == null) {
                throw new IOException("Cannot open file for reading: " + docUri);
            }
            try (FileOutputStream out = new FileOutputStream(outFile)) {
                byte[] chunk = new byte[8192];
                int read;
                while ((read = in.read(chunk)) != -1) {
                    out.write(chunk, 0, read);
                }
                out.flush();
            }
        }
    }

    private String guessMimeType(String fileName) {
        int dot = fileName.lastIndexOf('.');
        if (dot >= 0 && dot < fileName.length() - 1) {
            String ext = fileName.substring(dot + 1).toLowerCase();
            String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (mime != null && !mime.isEmpty()) return mime;
        }
        return "*/*";
    }

    private Uri writeBytes(Uri treeUri, String path, byte[] bytes) throws IOException {
        ContentResolver cr = getContext().getContentResolver();
        List<String> segs = segments(path);
        if (segs.isEmpty()) {
            throw new IllegalArgumentException("File path cannot be empty");
        }
        String norm = normalizePath(path);
        String key = cacheKey(treeUri, norm);
        String cachedDocId = docIdCache.get(key);
        if (cachedDocId != null) {
            Uri cachedUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, cachedDocId);
            try {
                writeToUri(cr, cachedUri, path, bytes);
                return cachedUri;
            } catch (FileNotFoundException stale) {
                // Cached documentId is gone (e.g. replaced externally): evict and fall through to resolve/create
                docIdCache.remove(key);
            }
        }

        String parentDocId = resolveParentDocId(cr, treeUri, segs, true);
        String name = segs.get(segs.size() - 1);
        String docId = findChildDocId(cr, treeUri, parentDocId, name);
        Uri docUri;
        if (docId != null) {
            docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            docIdCache.put(key, docId);
        } else {
            Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, parentDocId);
            docUri = DocumentsContract.createDocument(cr, parentUri, "application/octet-stream", name);
            if (docUri == null) {
                throw new IOException("Failed to create file: " + path);
            }
            // Some providers alter the filename when creating with generic MIME types; fix if needed
            Meta meta = queryMeta(cr, docUri);
            if (meta != null && meta.name != null && !meta.name.equals(name)) {
                Uri renamed = DocumentsContract.renameDocument(cr, docUri, name);
                if (renamed != null) docUri = renamed;
            }
            docIdCache.put(key, DocumentsContract.getDocumentId(docUri));
        }
        writeToUri(cr, docUri, path, bytes);
        return docUri;
    }

    private void writeToUri(ContentResolver cr, Uri docUri, String path, byte[] bytes) throws IOException {
        try (OutputStream out = openTruncatedOutput(cr, docUri)) {
            if (out == null) {
                throw new IOException("Cannot open file for writing: " + path);
            }
            out.write(bytes);
            out.flush();
        }
    }

    private OutputStream openTruncatedOutput(ContentResolver cr, Uri docUri) throws IOException {
        try {
            return cr.openOutputStream(docUri, "wt");
        } catch (IllegalArgumentException | UnsupportedOperationException e) {
            // Fallback for providers that don't support "wt": open rw and truncate to avoid trailing bytes.
            // Intentionally let FileNotFoundException propagate so callers can evict stale docIdCache entries.
            ParcelFileDescriptor pfd = cr.openFileDescriptor(docUri, "rw");
            if (pfd != null) {
                try {
                    java.io.FileOutputStream fos = new ParcelFileDescriptor.AutoCloseOutputStream(pfd);
                    fos.getChannel().truncate(0);
                    return fos;
                } catch (Exception ignored) {
                    pfd.close();
                }
            }
            return cr.openOutputStream(docUri, "w");
        }
    }

    private byte[] readStreamBytes(ContentResolver cr, Uri docUri) throws IOException {
        try (InputStream in = cr.openInputStream(docUri)) {
            if (in == null) {
                throw new IOException("Cannot open file for reading: " + docUri);
            }
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            int read;
            while ((read = in.read(chunk)) != -1) {
                buffer.write(chunk, 0, read);
            }
            return buffer.toByteArray();
        }
    }

    private String readStreamUtf8(ContentResolver cr, Uri docUri) throws IOException {
        return new String(readStreamBytes(cr, docUri), StandardCharsets.UTF_8);
    }

    private Uri requireTreeUri(PluginCall call) {
        String treeUriStr = call.getString("treeUri");
        if (treeUriStr == null || treeUriStr.isEmpty()) {
            throw new IllegalArgumentException("treeUri is required");
        }
        return Uri.parse(treeUriStr);
    }

    private String resolveDocId(ContentResolver cr, Uri treeUri, String path) {
        String norm = normalizePath(path);
        if (norm.isEmpty()) return DocumentsContract.getTreeDocumentId(treeUri);
        String cached = docIdCache.get(cacheKey(treeUri, norm));
        if (cached != null) return cached;

        String current = DocumentsContract.getTreeDocumentId(treeUri);
        String built = "";
        for (String seg : segments(norm)) {
            built = joinPath(built, seg);
            String segCached = docIdCache.get(cacheKey(treeUri, built));
            if (segCached != null) {
                current = segCached;
                continue;
            }
            current = findChildDocId(cr, treeUri, current, seg);
            if (current == null) return null;
            docIdCache.put(cacheKey(treeUri, built), current);
        }
        return current;
    }

    private String resolveParentDocId(ContentResolver cr, Uri treeUri, List<String> segs, boolean create) throws IOException {
        List<String> parentSegs = segs.subList(0, segs.size() - 1);
        if (create) {
            return ensureDir(cr, treeUri, parentSegs);
        }
        String parentPath = String.join("/", parentSegs);
        String resolved = resolveDocId(cr, treeUri, parentPath);
        if (resolved == null) {
            throw new FileNotFoundException("Parent folder not found: " + parentPath);
        }
        return resolved;
    }

    private String ensureDir(ContentResolver cr, Uri treeUri, List<String> segs) throws IOException {
        String current = DocumentsContract.getTreeDocumentId(treeUri);
        String built = "";
        for (String seg : segs) {
            built = joinPath(built, seg);
            String cached = docIdCache.get(cacheKey(treeUri, built));
            if (cached != null) {
                current = cached;
                continue;
            }
            String next = findChildDocId(cr, treeUri, current, seg);
            if (next == null) {
                Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, current);
                Uri created = DocumentsContract.createDocument(cr, parentUri, DocumentsContract.Document.MIME_TYPE_DIR, seg);
                if (created == null) {
                    throw new IOException("Failed to create folder: " + seg);
                }
                next = DocumentsContract.getDocumentId(created);
            }
            docIdCache.put(cacheKey(treeUri, built), next);
            current = next;
        }
        return current;
    }

    private String findChildDocId(ContentResolver cr, Uri treeUri, String parentDocId, String name) {
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] projection = new String[] {
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
        };
        try (Cursor cursor = cr.query(childrenUri, projection, null, null, null)) {
            if (cursor == null) return null;
            while (cursor.moveToNext()) {
                if (name.equals(cursor.getString(1))) {
                    return cursor.getString(0);
                }
            }
        }
        return null;
    }

    private Meta queryMeta(ContentResolver cr, Uri docUri) {
        try (Cursor cursor = cr.query(docUri, META_PROJECTION, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                String name = cursor.getString(0);
                String mime = cursor.getString(1);
                long size = cursor.isNull(2) ? 0L : cursor.getLong(2);
                long mtime = cursor.isNull(3) ? 0L : cursor.getLong(3);
                return new Meta(name, DocumentsContract.Document.MIME_TYPE_DIR.equals(mime), size, mtime);
            }
        }
        return null;
    }

    private String cacheKey(Uri treeUri, String normalizedPath) {
        return treeUri.toString() + "|" + normalizedPath;
    }

    private String normalizePath(String path) {
        if (path == null || path.isEmpty()) return "";
        StringBuilder sb = new StringBuilder();
        for (String seg : segments(path)) {
            if (sb.length() > 0) sb.append('/');
            sb.append(seg);
        }
        return sb.toString();
    }

    private String joinPath(String parent, String child) {
        return parent.isEmpty() ? child : parent + "/" + child;
    }

    private void evictCache(Uri treeUri, String path) {
        String key = cacheKey(treeUri, normalizePath(path));
        String prefix = key + "/";
        docIdCache.remove(key);
        docIdCache.keySet().removeIf((k) -> k.startsWith(prefix));
    }

    private List<String> segments(String path) {
        List<String> out = new ArrayList<>();
        if (path == null || path.isEmpty()) return out;
        for (String part : path.split("/")) {
            if (!part.isEmpty() && !".".equals(part) && !"..".equals(part)) {
                out.add(part);
            }
        }
        return out;
    }

    @FunctionalInterface
    private interface IoAction {
        void run() throws Exception;
    }

    private void runAsync(PluginCall call, IoAction action) {
        executor.execute(() -> {
            try {
                action.run();
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? e.toString() : e.getMessage());
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        executor.shutdownNow();
        super.handleOnDestroy();
    }

    private static final class Meta {
        final String name;
        final boolean isDir;
        final long size;
        final long mtime;

        Meta(String name, boolean isDir, long size, long mtime) {
            this.name = name;
            this.isDir = isDir;
            this.size = size;
            this.mtime = mtime;
        }
    }
}
