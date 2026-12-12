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

        // Layar penuh: bilah status dan navigasi disembunyikan, muncul lagi saat digeser.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat pengendali =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        pengendali.hide(WindowInsetsCompat.Type.systemBars());
        pengendali.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
    }
}
