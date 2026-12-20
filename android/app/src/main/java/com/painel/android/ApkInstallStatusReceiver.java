package com.painel.android;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.widget.Toast;

public final class ApkInstallStatusReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(
                PackageInstaller.EXTRA_STATUS,
                PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirmation = getConfirmationIntent(intent);
            if (confirmation != null) {
                confirmation.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                context.startActivity(confirmation);
            }
            return;
        }
        if (status == PackageInstaller.STATUS_SUCCESS) {
            Toast.makeText(context, "Painel atualizado.", Toast.LENGTH_LONG).show();
            return;
        }

        String details = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        String message = "Não foi possível instalar o APK.";
        if (details != null && !details.isEmpty()) {
            message += " " + details;
        }
        Toast.makeText(context, message, Toast.LENGTH_LONG).show();
    }

    @SuppressWarnings("deprecation")
    private Intent getConfirmationIntent(Intent statusIntent) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return statusIntent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
        }
        return (Intent) statusIntent.getParcelableExtra(Intent.EXTRA_INTENT);
    }
}
