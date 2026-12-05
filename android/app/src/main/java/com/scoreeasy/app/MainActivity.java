package com.scoreeasy.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle state) {
        registerPlugin(ScoreCardPlugin.class);
        super.onCreate(state);
    }
}
