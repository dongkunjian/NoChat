package app.nochat.client;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.telecom.PhoneAccount;
import android.telecom.PhoneAccountHandle;
import android.telecom.TelecomManager;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

/**
 * NoChat 原生桥（层 2）：
 *  - registerPhoneAccount：注册 Telecom 电话账户（App 首次启动调一次）
 *  - reportIncomingCall：WebView 收到 WebRTC offer 时调，弹系统级来电界面
 *  - stopRinging：接听/拒接后停铃声
 *  - 事件：call-answered / call-rejected（回传 sid，由 JS 完成 WebRTC 接听或发 bye）
 *
 * 原生不碰媒体、不碰加密：一切通话内容仍在 WebView 的 WebRTC 里，原生只做「叫醒」。
 */
@CapacitorPlugin(
    name = "CallKeepPlugin",
    permissions = {
        @Permission(strings = { Manifest.permission.RECORD_AUDIO }, alias = "mic"),
        @Permission(strings = { Manifest.permission.CAMERA }, alias = "camera"),
        @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notify")
    }
)
public class CallKeepPlugin extends Plugin {

    private static final String TAG = "CallKeepPlugin";
    private static final String CHANNEL_ID = "nochat-incoming-call";
    private static final String ACCOUNT_ID = "app.nochat.client.callaccount";
    private static CallKeepPlugin instance;
    private static Uri ringtoneUri;
    private static android.media.Ringtone ringtone;
    private PhoneAccountHandle accountHandle;

    @Override
    public void load() {
        super.load();
        instance = this;
        createNotificationChannel();
    }

    /** JS 侧收到 offer 时调用：options = { sid, fromName, video } */
    @PluginMethod
    public void reportIncomingCall(PluginCall call) {
        String sid = call.getString("sid", "");
        String fromName = call.getString("fromName", "NoChat");
        boolean video = call.getBoolean("video", false);
        if (sid.isEmpty()) {
            call.reject("sid required");
            return;
        }
        try {
            Context ctx = getContext();
            ensurePhoneAccount();
            TelecomManager tm = (TelecomManager) ctx.getSystemService(Context.TELECOM_SERVICE);
            Bundle extras = new Bundle();
            extras.putString("sid", sid);
            extras.putString("fromName", fromName);
            extras.putBoolean("video", video);
            tm.addNewIncomingCall(accountHandle, extras);
            startRinging(fromName);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e(TAG, "reportIncomingCall failed", e);
            call.reject("telecom-error: " + e.getMessage());
        }
    }

    /** 接听/拒接/超时后由 JS 调用：停铃声 */
    @PluginMethod
    public void stopRinging(PluginCall call) {
        stopRingtoneInternal();
        call.resolve();
    }

    /** 查询原生环境（JS 判断是否在安卓壳里跑） */
    @PluginMethod
    public void isNative(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("value", true);
        call.resolve(ret);
    }

    // ---------- 内部 ----------

    private void ensurePhoneAccount() {
        Context ctx = getContext();
        if (accountHandle == null) {
            accountHandle = new PhoneAccountHandle(
                new ComponentName(ctx, NoChatCallService.class), ACCOUNT_ID);
        }
        PhoneAccount account = new PhoneAccount.Builder(accountHandle, "NoChat")
            .addCapabilities(PhoneAccount.CAPABILITY_SELF_MANAGED)
            .setShortDescription("NoChat 通话")
            .setSupportedUriSchemes(java.util.Collections.singletonList("nochat"))
            .build();
        TelecomManager tm = (TelecomManager) ctx.getSystemService(Context.TELECOM_SERVICE);
        tm.registerPhoneAccount(account);
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) getContext()
                .getSystemService(Context.NOTIFICATION_SERVICE);
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "NoChat 来电",
                NotificationManager.IMPORTANCE_HIGH);
            ch.setDescription("语音/视频来电提醒");
            nm.createNotificationChannel(ch);
        }
    }

    /** 响铃（系统默认铃声，循环直到 stopRinging）。SELF_MANAGED 连接的铃声由我们自己管。 */
    private void startRinging(String fromName) {
        try {
            stopRingtoneInternal();
            Context ctx = getContext();
            if (ringtoneUri == null) ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            ringtone = android.media.RingtoneManager.getRingtone(ctx, ringtoneUri);
            if (ringtone != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                    ringtone.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build());
                }
                ringtone.play();
            }
            // 同时发一条高优先级通知（应用在前台/横幅都可见；锁屏由 Telecom 全屏界面负责）
            showCallNotification(fromName);
        } catch (Exception e) {
            Log.e(TAG, "startRinging failed", e);
        }
    }

    private void showCallNotification(String fromName) {
        try {
            Context ctx = getContext();
            Intent intent = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
            if (intent == null) return;
            intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(ctx, 1001, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            NotificationCompat.Builder nb = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.ic_menu_call)
                .setContentTitle("NoChat 语音通话")
                .setContentText(fromName + " 邀请你通话")
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setFullScreenIntent(pi, true)
                .setOngoing(true)
                .setAutoCancel(true);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            nm.notify(1001, nb.build());
        } catch (Exception e) {
            Log.e(TAG, "showCallNotification failed", e);
        }
    }

    private static void stopRingtoneInternal() {
        try {
            if (ringtone != null && ringtone.isPlaying()) ringtone.stop();
        } catch (Exception ignore) { }
        ringtone = null;
        if (instance != null) {
            try {
                NotificationManager nm = (NotificationManager) instance.getContext()
                    .getSystemService(Context.NOTIFICATION_SERVICE);
                nm.cancel(1001);
            } catch (Exception ignore) { }
        }
    }

    /** 原生 → WebView 事件（ConnectionService 回调进来）。 */
    static void emitEvent(String event, String sid) {
        stopRingtoneInternal();
        CallKeepPlugin p = instance;
        if (p == null) return;
        JSObject data = new JSObject();
        data.put("sid", sid);
        p.notifyListeners(event, data);
    }
}
