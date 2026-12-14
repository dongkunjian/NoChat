package app.nochat.client;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 层 2：注册原生插件（ConnectionService 来电桥）。必须在 super.onCreate 之前。
        registerPlugin(CallKeepPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // 层 2：启动保活服务——App 退后台也保持中继 WebSocket，来电随时到达。
        startKeepAlive();
    }

    private void startKeepAlive() {
        try {
            Intent svc = new Intent(this, KeepAliveService.class);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(this, svc);
            } else {
                startService(svc);
            }
        } catch (Exception ignore) {
            // 保活失败不影响 App 本身运行
        }
    }
}
