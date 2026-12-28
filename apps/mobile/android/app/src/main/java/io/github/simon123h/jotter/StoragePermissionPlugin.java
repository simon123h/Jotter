package io.github.simon123h.jotter;

import android.graphics.Color;
import android.os.Build;
import android.view.HapticFeedbackConstants;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "StoragePermission")
public class StoragePermissionPlugin extends Plugin {

    @PluginMethod
    public void setStatusBarColor(PluginCall call) {
        String colorHex = call.getString("color");
        Boolean isDarkIcons = call.getBoolean("darkIcons", false);
        if (colorHex == null) {
            call.reject("Color is required");
            return;
        }

        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                int color = Color.parseColor(colorHex);
                window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
                window.clearFlags(WindowManager.LayoutParams.FLAG_TRANSLUCENT_STATUS);
                window.setStatusBarColor(color);
                window.setNavigationBarColor(color);

                WindowInsetsControllerCompat insetsController = WindowCompat.getInsetsController(window, window.getDecorView());
                if (insetsController != null) {
                    boolean lightBars = Boolean.TRUE.equals(isDarkIcons);
                    insetsController.setAppearanceLightStatusBars(lightBars);
                    insetsController.setAppearanceLightNavigationBars(lightBars);
                }
                call.resolve();
            } catch (Exception e) {
                call.reject("Failed to set status bar color: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void hapticFeedback(PluginCall call) {
        String type = call.getString("type", "longPress");
        getActivity().runOnUiThread(() -> {
            int feedback;
            if ("confirm".equals(type)) {
                feedback = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.CONFIRM
                    : HapticFeedbackConstants.KEYBOARD_TAP;
            } else {
                feedback = HapticFeedbackConstants.LONG_PRESS;
            }
            getActivity().getWindow().getDecorView().performHapticFeedback(feedback);
            call.resolve();
        });
    }
}
