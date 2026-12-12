package id.namustore.mobile;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NamuPembaruanPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
