package com.painel.android;

import android.app.Notification;
import android.app.NotificationChannel;
import android.os.Build;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.os.Bundle;
import android.text.TextUtils;

import java.util.Locale;

public class WhatsAppNotificationListener extends NotificationListenerService {
    private static final String CHROME_PACKAGE = "com.android.chrome";

    @Override
    public void onNotificationPosted(
            StatusBarNotification statusBarNotification,
            RankingMap rankingMap
    ) {
        if (!CHROME_PACKAGE.equals(statusBarNotification.getPackageName())) {
            return;
        }

        Notification notification = statusBarNotification.getNotification();
        if (notification == null
                || (notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) {
            return;
        }

        Bundle extras = notification.extras;
        if (extras == null) {
            return;
        }

        if (!isWhatsAppWebNotification(statusBarNotification, notification, extras, rankingMap)) {
            return;
        }

        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence message = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (TextUtils.isEmpty(message)) {
            message = extras.getCharSequence(Notification.EXTRA_TEXT);
        }
        if (TextUtils.isEmpty(message)) {
            CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
            if (lines != null && lines.length > 0) {
                message = lines[lines.length - 1];
            }
        }
        if (TextUtils.isEmpty(message)) {
            return;
        }

        String sender = TextUtils.isEmpty(title) ? "WhatsApp" : title.toString();
        MainActivity.deliverWhatsAppNotification(sender, message.toString());
    }

    private boolean isWhatsAppWebNotification(
            StatusBarNotification statusBarNotification,
            Notification notification,
            Bundle extras,
            RankingMap rankingMap
    ) {
        StringBuilder origin = new StringBuilder();
        append(origin, statusBarNotification.getTag());
        append(origin, extras.getCharSequence(Notification.EXTRA_SUB_TEXT));
        append(origin, extras.getCharSequence(Notification.EXTRA_INFO_TEXT));

        CharSequence title = extras.getCharSequence(Notification.EXTRA_TITLE);
        if (!TextUtils.isEmpty(title)) {
            String normalizedTitle = title.toString().trim().toLowerCase(Locale.ROOT);
            if (normalizedTitle.equals("whatsapp") || normalizedTitle.equals("whatsapp web")) {
                append(origin, normalizedTitle);
            }
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            append(origin, notification.getChannelId());
            if (rankingMap != null) {
                Ranking ranking = new Ranking();
                if (rankingMap.getRanking(statusBarNotification.getKey(), ranking)) {
                    NotificationChannel channel = ranking.getChannel();
                    if (channel != null) {
                        append(origin, channel.getName());
                    }
                }
            }
        }

        return origin.toString().toLowerCase(Locale.ROOT).contains("whatsapp");
    }

    private void append(StringBuilder target, CharSequence value) {
        if (!TextUtils.isEmpty(value)) {
            target.append(' ').append(value);
        }
    }
}
