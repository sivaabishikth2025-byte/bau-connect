package com.baustudentconnect.app;

import com.getcapacitor.BridgeActivity;
import android.os.Bundle;
import me.pushy.sdk.Pushy;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle state) {
        registerPlugin(CampusPhoneAlertsPlugin.class);
        super.onCreate(state);
        if (CampusPhoneAlertsPlugin.settings(this).contains("appId")) Pushy.listen(this);
    }
}
