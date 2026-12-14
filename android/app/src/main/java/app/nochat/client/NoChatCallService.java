package app.nochat.client;

import android.os.Bundle;
import android.telecom.Connection;
import android.telecom.ConnectionRequest;
import android.telecom.ConnectionService;
import android.telecom.DisconnectCause;
import android.telecom.VideoProfile;
import android.util.Log;

/**
 * NoChat 系统级来电服务（层 2）。
 *
 * 用 Android Telecom ConnectionService 注册「来电」，系统会显示系统级来电界面：
 * 锁屏/息屏/App 在后台都由系统弹出，用户点「接听」回调 onAnswer()，点「拒接」回调 onReject()。
 *
 * WebView 里的 WebRTC 逻辑保持不变：原生侧只负责「叫醒用户 + 收集接听/拒接动作」，
 * 通过 CallKeepPlugin 把结果发回 WebView，由 JS 侧完成真正接听/发 bye。
 */
public class NoChatCallService extends ConnectionService {

    private static final String TAG = "NoChatCallService";

    public static class NoChatConnection extends Connection {
        private final String sid;
        private final boolean video;

        NoChatConnection(String sid, boolean video) {
            this.sid = sid;
            this.video = video;
            // SELF_MANAGED：我们自己管媒体（WebRTC 在 WebView 里跑），系统只负责来电 UI。
            setConnectionProperties(PROPERTY_SELF_MANAGED);
            setConnectionCapabilities(CAPABILITY_SUPPORT_HOLD | CAPABILITY_HOLD);
            setVideoState(video ? VideoProfile.STATE_BIDIRECTIONAL : VideoProfile.STATE_AUDIO_ONLY);
            setRingbackRequested(false);
        }

        @Override
        public void onAnswer() {
            Log.d(TAG, "用户在系统来电界面点了接听 sid=" + sid);
            setActive();
            CallKeepPlugin.emitEvent("call-answered", sid);
        }

        @Override
        public void onAnswer(int videoState) {
            onAnswer();
        }

        @Override
        public void onReject() {
            Log.d(TAG, "用户在系统来电界面点了拒接 sid=" + sid);
            setDisconnected(new DisconnectCause(DisconnectCause.REJECTED));
            CallKeepPlugin.emitEvent("call-rejected", sid);
            destroy();
        }

        @Override
        public void onReject(String rejectionMessage) {
            onReject();
        }

        @Override
        public void onDisconnect() {
            Log.d(TAG, "来电挂断 sid=" + sid);
            setDisconnected(new DisconnectCause(DisconnectCause.LOCAL));
            CallKeepPlugin.emitEvent("call-rejected", sid);
            destroy();
        }

        @Override
        public void onStateChanged(int state) {
            super.onStateChanged(state);
        }
    }

    @Override
    public Connection onCreateIncomingConnection(
            android.telecom.PhoneAccountHandle connectionManagerPhoneAccount,
            ConnectionRequest request) {
        Bundle extras = request.getExtras();
        String sid = extras.getString("sid", "");
        boolean video = extras.getBoolean("video", false);
        String fromName = extras.getString("fromName", "NoChat");

        NoChatConnection conn = new NoChatConnection(sid, video);
        conn.setCallerDisplayName(fromName, android.telecom.TelecomManager.PRESENTATION_ALLOWED);
        conn.setRinging();
        conn.setActive(); // SELF_MANAGED 必须在创建后立刻置 active，铃声/震动由我们自己控制（见 CallKeepPlugin）
        Log.d(TAG, "来电连接已建立 from=" + fromName + " video=" + video + " sid=" + sid);
        return conn;
    }
}
