package com.scoreeasy.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "ScoreCard")
public class ScoreCardPlugin extends Plugin {
    @PluginMethod
    public void save(PluginCall call) {
        Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/png")
            .putExtra(Intent.EXTRA_TITLE, call.getString("filename"));
        startActivityForResult(call, picker, "saveSelected");
    }

    @ActivityCallback
    private void saveSelected(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Uri destination = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || destination == null) {
            call.reject("No destination selected");
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(destination, "wt")) {
            if (out == null) throw new IOException("Could not open destination");
            out.write(Base64.decode(call.getString("data", ""), Base64.DEFAULT));
        } catch (IOException | RuntimeException error) {
            call.reject("Could not save the PNG", error);
            return;
        }
        call.resolve(new JSObject().put("saved", true));
    }
}
