package id.agronote.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "ApkUpdater")
public class ApkUpdaterPlugin extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void downloadApk(PluginCall call) {
        String rawUrl = call.getString("url", "");
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            call.reject("URL APK tidak boleh kosong.");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL currentUrl = new URL(rawUrl.trim());
                int redirects = 0;
                while (redirects < 6) {
                    conn = (HttpURLConnection) currentUrl.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "AgroNote-Android");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null || location.isEmpty()) {
                            call.reject("Redirect URL kosong saat mengunduh APK.");
                            return;
                        }
                        currentUrl = new URL(currentUrl, location);
                        redirects++;
                        continue;
                    }
                    break;
                }

                if (conn == null) {
                    call.reject("Gagal membuka koneksi unduhan.");
                    return;
                }

                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("Server mengembalikan status HTTP " + status);
                    return;
                }

                long totalBytes = -1L;
                String lenHeader = conn.getHeaderField("Content-Length");
                if (lenHeader != null && !lenHeader.trim().isEmpty()) {
                    try {
                        totalBytes = Long.parseLong(lenHeader.trim());
                    } catch (NumberFormatException ignored) {
                        totalBytes = -1L;
                    }
                }
                File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir == null) {
                    dir = getContext().getCacheDir();
                }
                if (!dir.exists()) {
                    dir.mkdirs();
                }
                File outFile = new File(dir, "AgroNote-update.apk");
                if (outFile.exists()) {
                    outFile.delete();
                }

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buffer = new byte[8192];
                    long received = 0;
                    long lastEmitTime = 0;
                    int count;
                    while ((count = in.read(buffer)) != -1) {
                        out.write(buffer, 0, count);
                        received += count;
                        long now = System.currentTimeMillis();
                        if (now - lastEmitTime >= 150) {
                            lastEmitTime = now;
                            emitProgress(received, totalBytes);
                        }
                    }
                    out.flush();
                    emitProgress(received, totalBytes > 0 ? totalBytes : received);
                }

                JSObject result = new JSObject();
                result.put("filePath", outFile.getAbsolutePath());
                result.put("fileSize", outFile.length());
                call.resolve(result);
            } catch (Exception e) {
                call.reject("Gagal mengunduh APK: " + e.getMessage());
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    private void emitProgress(long received, long total) {
        int percent = total > 0 ? (int) Math.min(100, (received * 100L) / total) : 0;
        JSObject data = new JSObject();
        data.put("percent", percent);
        data.put("receivedBytes", received);
        data.put("totalBytes", total);
        notifyListeners("downloadProgress", data);
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        String filePath = call.getString("filePath", "");
        File apkFile;
        if (filePath != null && !filePath.trim().isEmpty()) {
            apkFile = new File(filePath);
        } else {
            File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (dir == null) dir = getContext().getCacheDir();
            apkFile = new File(dir, "AgroNote-update.apk");
        }

        if (!apkFile.exists()) {
            call.reject("File APK hasil unduhan tidak ditemukan. Silakan unduh ulang.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settingsIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
            );
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settingsIntent);

            JSObject res = new JSObject();
            res.put("needsPermission", true);
            call.resolve(res);
            return;
        }

        try {
            Uri uri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    apkFile
            );
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(uri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(installIntent);

            JSObject res = new JSObject();
            res.put("needsPermission", false);
            res.put("launched", true);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Gagal membuka installer Android: " + e.getMessage());
        }
    }
}
