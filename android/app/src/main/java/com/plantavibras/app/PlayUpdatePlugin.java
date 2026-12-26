package com.plantavibras.app;

import android.app.Activity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.InstallStateUpdatedListener;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.InstallStatus;
import com.google.android.play.core.install.model.UpdateAvailability;

/**
 * Google Play in-app updates, "flexible" type (owner's request, 26 Dec 2026):
 * Play downloads the new version in the background and nothing restarts until
 * the person taps "Restart" on the menu. Copies not installed from Play
 * (debug APKs) have no answer from Play: status "none".
 *
 * Status: "none" | "available" | "downloading" | "ready". Emits "change".
 */
@CapacitorPlugin(name = "PlayUpdate")
public class PlayUpdatePlugin extends Plugin {

    private AppUpdateManager manager;

    private final InstallStateUpdatedListener listener = (state) -> {
        switch (state.installStatus()) {
            case InstallStatus.FAILED:
            case InstallStatus.CANCELED:
                // Offer it again.
                notifyListeners("change", status("available"));
                break;
            default:
                String s = progressOf(state.installStatus());
                if (s != null) notifyListeners("change", status(s));
        }
    };

    @Override
    public void load() {
        manager = AppUpdateManagerFactory.create(getContext());
        manager.registerListener(listener);
    }

    @Override
    protected void handleOnDestroy() {
        if (manager != null) manager.unregisterListener(listener);
    }

    @PluginMethod
    public void check(PluginCall call) {
        manager.getAppUpdateInfo()
            .addOnSuccessListener((info) -> call.resolve(status(statusOf(info))))
            .addOnFailureListener((e) -> call.resolve(status("none")));
    }

    /** Shows Play's own dialog. Resolves { accepted } once the person has answered it. */
    @PluginMethod
    public void start(PluginCall call) {
        // An AppUpdateInfo works for one flow only: always ask for a fresh one.
        manager.getAppUpdateInfo()
            .addOnSuccessListener((info) -> {
                Activity activity = getActivity();
                if (activity == null || !"available".equals(statusOf(info))) {
                    call.reject("No update to start");
                    return;
                }
                manager.startUpdateFlow(info, activity, AppUpdateOptions.newBuilder(AppUpdateType.FLEXIBLE).build())
                    .addOnSuccessListener((result) -> {
                        JSObject out = new JSObject();
                        out.put("accepted", result == Activity.RESULT_OK);
                        call.resolve(out);
                    })
                    .addOnFailureListener((e) -> call.reject("Update flow failed"));
            })
            .addOnFailureListener((e) -> call.reject("Play is not available"));
    }

    /** Installs the downloaded update: the app closes and opens again. */
    @PluginMethod
    public void install(PluginCall call) {
        manager.completeUpdate()
            .addOnSuccessListener((v) -> call.resolve())
            .addOnFailureListener((e) -> call.reject("Install failed"));
    }

    private static String statusOf(AppUpdateInfo info) {
        String progress = progressOf(info.installStatus());
        if (progress != null) return progress;
        boolean available = info.updateAvailability() == UpdateAvailability.UPDATE_AVAILABLE && info.isUpdateTypeAllowed(AppUpdateType.FLEXIBLE);
        return available ? "available" : "none";
    }

    private static String progressOf(int installStatus) {
        switch (installStatus) {
            case InstallStatus.PENDING:
            case InstallStatus.DOWNLOADING:
            case InstallStatus.INSTALLING:
                return "downloading";
            case InstallStatus.DOWNLOADED:
                return "ready";
            default:
                return null;
        }
    }

    private static JSObject status(String s) {
        JSObject out = new JSObject();
        out.put("status", s);
        return out;
    }
}
