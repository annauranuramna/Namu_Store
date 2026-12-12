package id.namustore.mobile;

import android.app.Activity;
import android.app.ProgressDialog;
import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

@CapacitorPlugin(name = "NamuPembaruan")
public class NamuPembaruanPlugin extends Plugin {

    private static final String ALAMAT_JSON =
            "https://github.com/annauranuramna/Namu_Store/releases/latest/download/android-latest.json";
    private static final int BATAS_BYTE = 200 * 1024 * 1024;

    private Activity aktivitas() {
        return getBridge().getActivity();
    }

    @PluginMethod
    public void versiSekarang(PluginCall call) {
        try {
            JSObject hasil = new JSObject();
            hasil.put("versi", aktivitas().getPackageManager()
                    .getPackageInfo(aktivitas().getPackageName(), 0).versionName);
            call.resolve(hasil);
        } catch (Exception e) {
            call.reject("Versi aplikasi tidak terbaca.");
        }
    }

    @PluginMethod
    public void periksa(PluginCall call) {
        new Thread(() -> {
            HttpURLConnection koneksi = null;
            try {
                koneksi = (HttpURLConnection) new URL(ALAMAT_JSON).openConnection();
                koneksi.setConnectTimeout(15000);
                koneksi.setReadTimeout(15000);
                koneksi.setRequestProperty("Accept", "application/json");
                koneksi.setInstanceFollowRedirects(true);
                if (koneksi.getResponseCode() != 200) {
                    call.reject("Server pembaruan tidak menjawab.");
                    return;
                }
                StringBuilder isi = new StringBuilder();
                try (BufferedReader baca = new BufferedReader(
                        new InputStreamReader(koneksi.getInputStream(), StandardCharsets.UTF_8))) {
                    String baris;
                    while ((baris = baca.readLine()) != null) isi.append(baris);
                }
                JSONObject data = new JSONObject(isi.toString());
                String versi = data.optString("versi", "");
                String url = data.optString("url", "");
                String sha256 = data.optString("sha256", "");
                String sekarang = aktivitas().getPackageManager()
                        .getPackageInfo(aktivitas().getPackageName(), 0).versionName;

                JSObject hasil = new JSObject();
                hasil.put("versiSekarang", sekarang);
                hasil.put("versi", versi);
                hasil.put("url", url);
                hasil.put("sha256", sha256);
                hasil.put("tersedia", !versi.isEmpty() && !url.isEmpty() && lebihBaru(versi, sekarang));
                call.resolve(hasil);
            } catch (Exception e) {
                call.reject("Pemeriksaan pembaruan gagal.");
            } finally {
                if (koneksi != null) koneksi.disconnect();
            }
        }).start();
    }

    @PluginMethod
    public void unduh(PluginCall call) {
        String url = call.getString("url", "");
        String versi = call.getString("versi", "");
        String sha256 = call.getString("sha256", "");
        if (url.isEmpty() || versi.isEmpty()) {
            call.reject("Alamat unduhan tidak lengkap.");
            return;
        }

        aktivitas().runOnUiThread(() -> {
            ProgressDialog dialog = new ProgressDialog(aktivitas());
            dialog.setTitle("Mengunduh versi " + versi);
            dialog.setProgressStyle(ProgressDialog.STYLE_HORIZONTAL);
            dialog.setMax(100);
            dialog.setProgress(0);
            dialog.setCancelable(false);
            dialog.show();

            new Thread(() -> {
                HttpURLConnection koneksi = null;
                File berkas = new File(aktivitas().getCacheDir(), "namu-store-" + versi + ".apk");
                try {
                    koneksi = (HttpURLConnection) new URL(url).openConnection();
                    koneksi.setConnectTimeout(20000);
                    koneksi.setReadTimeout(60000);
                    koneksi.setInstanceFollowRedirects(true);
                    if (koneksi.getResponseCode() != 200) throw new Exception("Kode " + koneksi.getResponseCode());

                    int total = koneksi.getContentLength();
                    if (total <= 0 || total > BATAS_BYTE) throw new Exception("Ukuran berkas tidak wajar");

                    try (InputStream masuk = koneksi.getInputStream();
                         FileOutputStream keluar = new FileOutputStream(berkas)) {
                        byte[] buf = new byte[8192];
                        int sudah = 0;
                        int persenTerakhir = -1;
                        int baca;
                        while ((baca = masuk.read(buf)) != -1) {
                            keluar.write(buf, 0, baca);
                            sudah += baca;
                            int persen = (int) ((sudah * 100L) / total);
                            if (persen != persenTerakhir) {
                                persenTerakhir = persen;
                                aktivitas().runOnUiThread(() -> dialog.setProgress(persen));
                            }
                        }
                    }

                    if (!sha256.isEmpty() && !sha256.equalsIgnoreCase(hitungSha256(berkas))) {
                        // Berkas tidak utuh. Jangan pernah pasang APK yang isinya berbeda.
                        //noinspection ResultOfMethodCallIgnored
                        berkas.delete();
                        throw new Exception("Isi berkas tidak cocok");
                    }

                    aktivitas().runOnUiThread(() -> {
                        dialog.dismiss();
                        pasang(berkas);
                        call.resolve();
                    });
                } catch (Exception e) {
                    aktivitas().runOnUiThread(() -> {
                        dialog.dismiss();
                        Toast.makeText(aktivitas(), "Unduhan gagal. Coba lagi.", Toast.LENGTH_LONG).show();
                        call.reject("Unduhan gagal.");
                    });
                } finally {
                    if (koneksi != null) koneksi.disconnect();
                }
            }).start();
        });
    }

    private void pasang(File berkas) {
        Uri alamat = FileProvider.getUriForFile(
                aktivitas(), aktivitas().getPackageName() + ".fileprovider", berkas);
        Intent niat = new Intent(Intent.ACTION_VIEW);
        niat.setDataAndType(alamat, "application/vnd.android.package-archive");
        niat.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        niat.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            aktivitas().startActivity(niat);
        } catch (Exception e) {
            Toast.makeText(aktivitas(),
                    "Izinkan pemasangan aplikasi dari Namu Store, lalu coba lagi.",
                    Toast.LENGTH_LONG).show();
        }
    }

    private static boolean lebihBaru(String baru, String lama) {
        String[] a = baru.split("\\.");
        String[] b = lama.split("\\.");
        int panjang = Math.max(a.length, b.length);
        for (int i = 0; i < panjang; i++) {
            int angkaA = i < a.length ? angka(a[i]) : 0;
            int angkaB = i < b.length ? angka(b[i]) : 0;
            if (angkaA != angkaB) return angkaA > angkaB;
        }
        return false;
    }

    private static int angka(String teks) {
        try {
            return Integer.parseInt(teks.replaceAll("[^0-9].*$", ""));
        } catch (Exception e) {
            return 0;
        }
    }

    private static String hitungSha256(File berkas) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream masuk = new java.io.FileInputStream(berkas)) {
            byte[] buf = new byte[8192];
            int baca;
            while ((baca = masuk.read(buf)) != -1) digest.update(buf, 0, baca);
        }
        StringBuilder hasil = new StringBuilder();
        for (byte b : digest.digest()) hasil.append(String.format("%02x", b));
        return hasil.toString();
    }
}
