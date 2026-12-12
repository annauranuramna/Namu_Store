package id.namustore.mobile;

import android.os.Bundle;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NamuPembaruanPlugin.class);
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        sembunyikanBilah();
    }

    // Dialog izin, papan ketik, atau kembalinya aplikasi ke depan bisa memunculkan lagi bilah
    // status dan navigasi. Layar penuh dipasang ulang tiap jendela mendapat fokus.
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) sembunyikanBilah();
    }

    // Layar penuh: bilah status dan navigasi disembunyikan, muncul lagi saat digeser.
    private void sembunyikanBilah() {
        WindowInsetsControllerCompat pengendali =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        pengendali.hide(WindowInsetsCompat.Type.systemBars());
        pengendali.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}
