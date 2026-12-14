package app.nochat.client;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;

/**
 * 保活服务（层 2）：App 退到后台也保持进程存活，WebView 的中继 WebSocket 不断，
 * 来电信令（CALL_SIGNAL 1050）随时到达 → CallKeepPlugin 弹系统级来电界面。
 *
 * 注意：用户从最近任务划掉 App 时进程仍会被杀（这是安卓规则）。
 * 完整覆盖需要 FCM 推送唤醒（见 docs/语音视频来电接通方案-多管齐下.md 层 3/FCM 部分）。
 */
public class KeepAliveService extends Service {

    private static final String CHANNEL_ID = "nochat-keepalive";
    private static final int NOTIFICATION_ID = 2001;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        startForeground(NOTIFICATION_ID, buildNotification());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        return START_STICKY; // 系统尽量重启它
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = getSystemService(NotificationManager.class);
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "NoChat 后台连接",
                NotificationManager.IMPORTANCE_MIN);
            ch.setDescription("保持与转话站的连接，确保能接到来电");
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        }
    }

    private Notification buildNotification() {
        Intent intent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (intent != null) intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(this, 2002, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.stat_notify_chat)
            .setContentTitle("NoChat 正在保持连接")
            .setContentText("这样可以接到语音/视频来电")
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setContentIntent(pi)
            .setOngoing(true)
            .build();
    }
}
