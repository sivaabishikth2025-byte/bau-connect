package com.baustudentconnect.app;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import me.pushy.sdk.Pushy;

@CapacitorPlugin(name = "CampusPhoneAlerts", permissions = {
    @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class CampusPhoneAlertsPlugin extends Plugin {
    static final String CHANNEL = "campus_emergencies";
    private static final ExecutorService REGISTRATION = Executors.newSingleThreadExecutor();

    static SharedPreferences settings(Context context) {
        return context.getSharedPreferences("BAUCampusPhoneAlerts", Context.MODE_PRIVATE);
    }

    static void createChannel(Context context) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL, "Campus emergencies", NotificationManager.IMPORTANCE_HIGH);
        channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),
            new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
        context.getSystemService(NotificationManager.class).createNotificationChannel(channel);
    }

    @PluginMethod public void status(PluginCall call) {
        Context context = getContext();
        boolean allowed = NotificationManagerCompat.from(context).areNotificationsEnabled();
        boolean sound = allowed;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = context.getSystemService(NotificationManager.class).getNotificationChannel(CHANNEL);
            if (channel != null) {
                allowed &= channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
                sound = allowed && channel.getImportance() >= NotificationManager.IMPORTANCE_DEFAULT && channel.getSound() != null;
            }
        }
        JSObject state = new JSObject();
        state.put("enrolled", settings(context).contains("appId") && Pushy.isRegistered(context));
        state.put("allowed", allowed);
        state.put("sound", sound);
        call.resolve(state);
    }

    @PluginMethod public void enable(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            String current = getBridge().getWebView().getUrl();
            Uri uri = current == null ? Uri.EMPTY : Uri.parse(current);
            if (!"https".equals(uri.getScheme()) ||
                !("baustudentconnect.com".equals(uri.getHost()) || "www.baustudentconnect.com".equals(uri.getHost())) ||
                call.getString("appId", "").isEmpty()) {
                call.reject("Unavailable on this page.");
                return;
            }
            createChannel(getContext());
            if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
                requestPermissionForAlias("notifications", call, "afterPermission");
            } else {
                afterPermission(call);
            }
        });
    }

    @PermissionCallback private void afterPermission(PluginCall call) {
        Context context = getContext().getApplicationContext();
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled() ||
            (Build.VERSION.SDK_INT >= 26 && context.getSystemService(NotificationManager.class)
                .getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE)) {
            call.reject("Allow campus emergency notifications in Android settings.");
            return;
        }
        REGISTRATION.execute(() -> {
            try {
                String appId = call.getString("appId");
                Pushy.setAppId(appId, context);
                Pushy.register(context);
                Pushy.listen(context);
                Pushy.subscribe("bau-campus-emergencies", context);
                settings(context).edit().putString("appId", appId).apply();
                status(call);
            } catch (Exception error) {
                call.reject("Could not enroll this phone. Check the connection and try again.");
            }
        });
    }
}
