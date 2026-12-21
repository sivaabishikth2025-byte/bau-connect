package com.baustudentconnect.app;

import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.UUID;

public class CampusAlertReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent incoming) {
        if (!"pushy.me".equals(incoming.getAction()) || !"campus-emergency".equals(incoming.getStringExtra("kind"))) return;
        String id = incoming.getStringExtra("alertId");
        String expires = incoming.getStringExtra("expiresAt");
        if (id == null || expires == null) return;
        try {
            UUID.fromString(id);
            if (Long.parseLong(expires) <= System.currentTimeMillis()) return;
        } catch (IllegalArgumentException invalid) { return; }
        if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return;
        CampusPhoneAlertsPlugin.createChannel(context);
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("baustudentconnect://emergency?id=" + id), context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent open = PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        NotificationCompat.Builder notice = new NotificationCompat.Builder(context, CampusPhoneAlertsPlugin.CHANNEL)
            .setSmallIcon(R.drawable.ic_campus_alert).setContentTitle("BAU campus emergency alert")
            .setContentText("Open BAU Connect for current instructions.")
            .setPriority(NotificationCompat.PRIORITY_HIGH).setDefaults(NotificationCompat.DEFAULT_SOUND)
            .setOnlyAlertOnce(true).setAutoCancel(true).setContentIntent(open);
        context.getSystemService(NotificationManager.class).notify(id, 0, notice.build());
    }
}
