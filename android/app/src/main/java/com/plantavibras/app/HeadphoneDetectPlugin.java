package com.plantavibras.app;

import android.content.Context;
import android.media.AudioDeviceCallback;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Tells the page whether stereo headphones are the audio output right now:
 * wired, USB or Bluetooth (A2DP, and BLE audio on Android 12+). Used to skip
 * the left/right headphone check (AS-8, owner's decision 9 Dec 2026). A
 * single earbud or a mono Bluetooth device cannot be told apart from a pair.
 * Emits "change" when an output is added or removed (plugged, unplugged).
 */
@CapacitorPlugin(name = "HeadphoneDetect")
public class HeadphoneDetectPlugin extends Plugin {

    private AudioManager audio;
    private AudioDeviceCallback callback;

    @Override
    public void load() {
        audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (audio == null) return;
        callback = new AudioDeviceCallback() {
            @Override
            public void onAudioDevicesAdded(AudioDeviceInfo[] added) {
                notifyListeners("change", state());
            }

            @Override
            public void onAudioDevicesRemoved(AudioDeviceInfo[] removed) {
                notifyListeners("change", state());
            }
        };
        audio.registerAudioDeviceCallback(callback, new Handler(Looper.getMainLooper()));
    }

    @Override
    protected void handleOnDestroy() {
        if (audio != null && callback != null) audio.unregisterAudioDeviceCallback(callback);
    }

    @PluginMethod
    public void isConnected(PluginCall call) {
        call.resolve(state());
    }

    private JSObject state() {
        JSObject out = new JSObject();
        String kind = null;
        if (audio != null) {
            for (AudioDeviceInfo d : audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS)) {
                String k = kindOf(d.getType());
                if (k != null) {
                    kind = k;
                    break;
                }
            }
        }
        out.put("connected", kind != null);
        out.put("kind", kind == null ? "none" : kind);
        return out;
    }

    private static String kindOf(int type) {
        switch (type) {
            case AudioDeviceInfo.TYPE_WIRED_HEADPHONES:
            case AudioDeviceInfo.TYPE_WIRED_HEADSET:
                return "wired";
            case AudioDeviceInfo.TYPE_USB_HEADSET:
                return "usb";
            case AudioDeviceInfo.TYPE_BLUETOOTH_A2DP:
                return "bluetooth";
            default:
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && type == AudioDeviceInfo.TYPE_BLE_HEADSET) return "bluetooth";
                return null;
        }
    }
}
