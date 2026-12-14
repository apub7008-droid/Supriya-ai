package com.supriya.ai

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.provider.Settings
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {

    private lateinit var liveClient: SupriyaLiveClient
    private lateinit var statusView: TextView

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        permissionLauncher.launch(
            arrayOf(
                Manifest.permission.RECORD_AUDIO,
                Manifest.permission.CALL_PHONE,
                Manifest.permission.READ_CONTACTS
            )
        )

        val prefs = getSharedPreferences("supriya_prefs", MODE_PRIVATE)

        statusView = TextView(this).apply {
            text = "SUPRIYA AI v${BuildConfig.VERSION_NAME} · Standby"
            textSize = 16f
            setPadding(0, 0, 0, 24)
        }

        liveClient = SupriyaLiveClient(this) { status ->
            runOnUiThread {
                statusView.text = "SUPRIYA AI v${BuildConfig.VERSION_NAME} · $status"
            }
        }

        val apiKeyInput = EditText(this).apply {
            hint = "Gemini API Key (or set GEMINI_API_KEY in Termux)"
            setText(prefs.getString("gemini_key", BuildConfig.GEMINI_API_KEY))
        }

        val echoSwitch = Switch(this).apply {
            text = "Echo Shield (Ignore own voice)"
            isChecked = true
            setOnCheckedChangeListener { _, checked ->
                liveClient.echoShieldEnabled = checked
            }
        }

        val autoSkipSwitch = Switch(this).apply {
            text = "Auto-Skip YouTube Ads"
            isChecked = true
            setOnCheckedChangeListener { _, checked ->
                SupriyaAccessibilityService.autoSkipYouTubeAds = checked
            }
        }

        val startBtn = Button(this).apply {
            text = "Start SUPRIYA Live Voice"
            setOnClickListener {
                val key = apiKeyInput.text.toString().trim()
                prefs.edit().putString("gemini_key", key).apply()
                liveClient.useDirectGeminiEndpoint = true
                liveClient.start(apiKeyOverride = key)
            }
        }

        val stopBtn = Button(this).apply {
            text = "Stop Voice"
            setOnClickListener { liveClient.stop() }
        }

        val accessBtn = Button(this).apply {
            text = "Enable Accessibility Permission (Tap/Swipe/YouTube/WhatsApp)"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        }

        val notifBtn = Button(this).apply {
            text = "Enable Notification Listener Permission"
            setOnClickListener {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            }
        }

        val apiKeyBtn = Button(this).apply {
            text = "Get Free Gemini API Key"
            setOnClickListener {
                startActivity(
                    Intent(
                        Intent.ACTION_VIEW,
                        Uri.parse("https://aistudio.google.com/apikey")
                    )
                )
            }
        }

        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 64, 48, 48)
            addView(statusView)
            addView(apiKeyInput)
            addView(echoSwitch)
            addView(autoSkipSwitch)
            addView(startBtn)
            addView(stopBtn)
            addView(accessBtn)
            addView(notifBtn)
            addView(apiKeyBtn)
        }

        setContentView(ScrollView(this).apply { addView(content) })
    }

    override fun onDestroy() {
        liveClient.stop()
        super.onDestroy()
    }
}
