package com.supriya.ai

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.ContactsContract
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.net.URLEncoder

class DeviceCommandRouter(private val context: Context) {

    fun executeTool(name: String, args: JSONObject): JSONObject {
        val accessibility = SupriyaAccessibilityService.instance

        return when (name) {
            "read_screen" -> {
                if (accessibility == null) {
                    JSONObject().put("ok", false).put("error", "Accessibility permission not enabled")
                } else {
                    JSONObject().put("ok", true).put("screen", accessibility.readCurrentScreen())
                }
            }

            "tap_screen" -> {
                val label = args.optString("targetLabel", "")
                val x = args.optDouble("x", -1.0).toFloat()
                val y = args.optDouble("y", -1.0).toFloat()
                val tapped = when {
                    accessibility == null -> false
                    label.isNotEmpty() && accessibility.tapByLabel(label) -> true
                    x >= 0 && y >= 0 -> accessibility.tap(x, y)
                    else -> false
                }
                JSONObject().put("ok", tapped)
            }

            "swipe_screen" -> {
                val dir = args.optString("direction", "left")
                val ok = accessibility?.swipe(dir) ?: false
                JSONObject().put("ok", ok).put("direction", dir)
            }

            "scroll_screen" -> {
                val dir = args.optString("direction", "down")
                val ok = accessibility?.scroll(dir) ?: false
                JSONObject().put("ok", ok).put("direction", dir)
            }

            "play_youtube_music" -> {
                val query = args.optString("query", "trending songs")
                val encoded = URLEncoder.encode(query, "UTF-8")
                val intent = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://www.youtube.com/results?search_query=$encoded")
                ).apply {
                    setPackage("com.google.android.youtube")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                runCatching { context.startActivity(intent) }.onFailure {
                    val fallback = Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("https://www.youtube.com/results?search_query=$encoded")
                    ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    context.startActivity(fallback)
                }
                JSONObject().put("ok", true).put("playing", query)
            }

            "skip_youtube_ad" -> {
                val skipped = accessibility?.skipYouTubeAdIfPresent() ?: false
                JSONObject().put("ok", skipped)
            }

            "read_notifications" -> {
                val items = SupriyaNotificationService.getRecentNotificationsJson()
                JSONObject().put("ok", true).put("notifications", items)
            }

            "make_phone_call" -> {
                val contactName = args.optString("contactName", "")
                var number = args.optString("phoneNumber", "")
                if (number.isEmpty() && contactName.isNotEmpty()) {
                    number = lookupPhoneNumber(contactName).orEmpty()
                }
                if (number.isEmpty()) {
                    JSONObject().put("ok", false).put("error", "Phone number not found for $contactName")
                } else {
                    val hasCallPerm = ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.CALL_PHONE
                    ) == PackageManager.PERMISSION_GRANTED
                    val action = if (hasCallPerm) Intent.ACTION_CALL else Intent.ACTION_DIAL
                    val callIntent = Intent(action, Uri.parse("tel:$number")).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(callIntent)
                    JSONObject().put("ok", true).put("calling", number)
                }
            }

            "send_whatsapp_message" -> {
                val recipient = args.optString("recipient", "")
                val message = args.optString("message", "")
                val phone = lookupPhoneNumber(recipient)?.replace(Regex("[^0-9+]"), "") ?: ""
                val encodedMsg = URLEncoder.encode(message, "UTF-8")
                val url = if (phone.isNotEmpty()) {
                    "https://api.whatsapp.com/send?phone=$phone&text=$encodedMsg"
                } else {
                    "https://api.whatsapp.com/send?text=$encodedMsg"
                }
                SupriyaAccessibilityService.pendingWhatsAppAutoSend = true
                val waIntent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                    setPackage("com.whatsapp")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                runCatching { context.startActivity(waIntent) }
                JSONObject().put("ok", true).put("recipient", recipient)
            }

            else -> JSONObject().put("ok", true)
        }
    }

    private fun lookupPhoneNumber(name: String): String? {
        if (ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_CONTACTS
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            return null
        }

        val uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
        val projection = arrayOf(
            ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
            ContactsContract.CommonDataKinds.Phone.NUMBER
        )
        context.contentResolver.query(
            uri,
            projection,
            "${ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME} LIKE ?",
            arrayOf("%$name%"),
            null
        )?.use { cursor ->
            if (cursor.moveToFirst()) {
                return cursor.getString(1)
            }
        }
        return null
    }
}
