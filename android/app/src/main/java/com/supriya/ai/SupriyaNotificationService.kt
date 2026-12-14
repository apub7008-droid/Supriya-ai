package com.supriya.ai

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.CopyOnWriteArrayList

class SupriyaNotificationService : NotificationListenerService() {

    data class CapturedNotification(
        val app: String,
        val title: String,
        val text: String,
        val time: String
    )

    companion object {
        private val recentNotifications = CopyOnWriteArrayList<CapturedNotification>()

        fun getRecentNotificationsJson(): JSONArray {
            val arr = JSONArray()
            for (item in recentNotifications.take(15)) {
                arr.put(JSONObject().apply {
                    put("app", item.app)
                    put("sender", item.title)
                    put("text", item.text)
                    put("time", item.time)
                })
            }
            return arr
        }
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        sbn ?: return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()?.trim().orEmpty()
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString()?.trim().orEmpty()
        if (title.isEmpty() && text.isEmpty()) return

        val timeStr = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(sbn.postTime))
        val entry = CapturedNotification(
            app = sbn.packageName ?: "system",
            title = title,
            text = text,
            time = timeStr
        )
        recentNotifications.add(0, entry)
        while (recentNotifications.size > 25) {
            recentNotifications.removeAt(recentNotifications.lastIndex)
        }
    }
}
