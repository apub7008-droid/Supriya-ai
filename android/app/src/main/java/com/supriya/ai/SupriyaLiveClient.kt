package com.supriya.ai

import android.annotation.SuppressLint
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.util.Base64
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.atomic.AtomicBoolean

class SupriyaLiveClient(
    private val context: Context,
    private val onStatus: (String) -> Unit
) {
    private val client = OkHttpClient()
    private val router = DeviceCommandRouter(context)
    private val scope = CoroutineScope(Dispatchers.IO)

    private var ws: WebSocket? = null
    private var audioRecord: AudioRecord? = null
    private var audioTrack: AudioTrack? = null
    private var echoCanceler: AcousticEchoCanceler? = null
    private var captureJob: Job? = null

    private val isConnected = AtomicBoolean(false)
    private val isSupriyaSpeaking = AtomicBoolean(false)
    @Volatile
    private var lastPlaybackEndMs = 0L

    var echoShieldEnabled: Boolean = true
    var voiceName: String = "aoede"
    var useDirectGeminiEndpoint: Boolean = true

    fun start(customServerUrl: String = "", apiKeyOverride: String = "") {
        if (isConnected.get()) return
        val apiKey = apiKeyOverride.ifBlank { BuildConfig.GEMINI_API_KEY }

        val targetUrl = if (useDirectGeminiEndpoint || customServerUrl.isBlank()) {
            if (apiKey.isBlank()) {
                onStatus("Missing GEMINI_API_KEY. Set it in Termux or paste key.")
                return
            }
            "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=$apiKey"
        } else {
            customServerUrl
        }

        onStatus("Connecting to SUPRIYA AI...")

        val req = Request.Builder().url(targetUrl).build()
        ws = client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                isConnected.set(true)
                if (useDirectGeminiEndpoint || customServerUrl.isBlank()) {
                    webSocket.send(buildDirectGeminiSetupJson().toString())
                } else {
                    val startPayload = JSONObject().apply {
                        put("type", "start")
                        put("voiceName", voiceName)
                        put("mood", "focused")
                        put("language", "hinglish")
                        put("autoReadScreen", true)
                        put("autoSkipAds", true)
                    }
                    webSocket.send(startPayload.toString())
                }
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val msg = JSONObject(text)
                if (useDirectGeminiEndpoint || customServerUrl.isBlank()) {
                    handleDirectGeminiMessage(webSocket, msg)
                } else {
                    handleRelayMessage(webSocket, msg)
                }
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                stop()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                onStatus("Connection error: ${t.message}")
                stop()
            }
        })
    }

    private fun handleDirectGeminiMessage(webSocket: WebSocket, msg: JSONObject) {
        if (msg.has("setupComplete")) {
            onStatus("Live · Supriya Listening")
            startAudioIo(webSocket, directMode = true)
            return
        }

        val serverContent = msg.optJSONObject("serverContent")
        if (serverContent != null) {
            if (serverContent.optBoolean("interrupted", false)) {
                audioTrack?.pause()
                audioTrack?.flush()
                isSupriyaSpeaking.set(false)
                lastPlaybackEndMs = System.currentTimeMillis()
            }

            val modelTurn = serverContent.optJSONObject("modelTurn")
            val parts = modelTurn?.optJSONArray("parts")
            if (parts != null) {
                for (i in 0 until parts.length()) {
                    val part = parts.optJSONObject(i) ?: continue
                    val inlineData = part.optJSONObject("inlineData")
                    val b64 = inlineData?.optString("data", "") ?: ""
                    if (b64.isNotEmpty()) {
                        playPcm24k(b64)
                    }
                }
            }

            if (serverContent.optBoolean("turnComplete", false)) {
                isSupriyaSpeaking.set(false)
                lastPlaybackEndMs = System.currentTimeMillis()
            }
        }

        val toolCall = msg.optJSONObject("toolCall")
        val calls = toolCall?.optJSONArray("functionCalls")
        if (calls != null && calls.length() > 0) {
            val responses = JSONArray()
            for (i in 0 until calls.length()) {
                val call = calls.optJSONObject(i) ?: continue
                val id = call.optString("id")
                val name = call.optString("name")
                val args = call.optJSONObject("args") ?: JSONObject()
                val result = router.executeTool(name, args)
                onStatus("Executed: $name")
                responses.put(JSONObject().apply {
                    put("id", id)
                    put("name", name)
                    put("response", result)
                })
            }
            val toolResp = JSONObject().apply {
                put("toolResponse", JSONObject().apply {
                    put("functionResponses", responses)
                })
            }
            webSocket.send(toolResp.toString())
        }
    }

    private fun handleRelayMessage(webSocket: WebSocket, msg: JSONObject) {
        when (msg.optString("type")) {
            "ready" -> {
                onStatus("Live · Supriya Listening")
                startAudioIo(webSocket, directMode = false)
            }
            "audio" -> {
                val b64 = msg.optString("data", "")
                if (b64.isNotEmpty()) playPcm24k(b64)
            }
            "interrupted" -> {
                audioTrack?.pause()
                audioTrack?.flush()
                isSupriyaSpeaking.set(false)
                lastPlaybackEndMs = System.currentTimeMillis()
            }
            "turn_complete" -> {
                isSupriyaSpeaking.set(false)
                lastPlaybackEndMs = System.currentTimeMillis()
            }
            "device_action" -> {
                val action = msg.optString("action")
                val args = msg.optJSONObject("args") ?: JSONObject()
                router.executeTool(action, args)
                onStatus("Executed: $action")
            }
            "error" -> onStatus("Error: ${msg.optString("message")}")
        }
    }

    private fun buildDirectGeminiSetupJson(): JSONObject {
        val toolDecls = JSONArray().apply {
            put(toolDecl("read_screen", "Reads active screen elements and coordinates. Always call this first before any device action.", emptyMap()))
            put(toolDecl("tap_screen", "Taps on a screen label or coordinates.", mapOf("targetLabel" to "STRING", "x" to "NUMBER", "y" to "NUMBER")))
            put(toolDecl("swipe_screen", "Swipes up, down, left, or right.", mapOf("direction" to "STRING")))
            put(toolDecl("scroll_screen", "Scrolls down, up, left, or right.", mapOf("direction" to "STRING")))
            put(toolDecl("play_youtube_music", "Plays a song or video on YouTube.", mapOf("query" to "STRING")))
            put(toolDecl("skip_youtube_ad", "Skips active YouTube ad.", emptyMap()))
            put(toolDecl("read_notifications", "Reads recent device notifications.", emptyMap()))
            put(toolDecl("make_phone_call", "Calls a contact by name or number.", mapOf("contactName" to "STRING", "phoneNumber" to "STRING")))
            put(toolDecl("send_whatsapp_message", "Sends a WhatsApp message to a contact.", mapOf("recipient" to "STRING", "message" to "STRING")))
        }

        return JSONObject().apply {
            put("setup", JSONObject().apply {
                put("model", "models/gemini-4-live")
                put("generationConfig", JSONObject().apply {
                    put("responseModalities", JSONArray().put("AUDIO"))
                    put("speechConfig", JSONObject().apply {
                        put("voiceConfig", JSONObject().apply {
                            put("prebuiltVoiceConfig", JSONObject().apply {
                                put("voiceName", voiceName)
                            })
                        })
                    })
                })
                put("systemInstruction", JSONObject().apply {
                    put("parts", JSONArray().put(JSONObject().apply {
                        put("text", "You are SUPRIYA (SUPRIYA AI), a JARVIS-style female voice AI assistant on Android. Speak naturally in Hinglish or Hindi/English. ALWAYS call read_screen first before tapping, swiping, scrolling, playing YouTube, skipping ads, calling, or sending WhatsApp messages—never ask the user to tell you to read the screen first.")
                    }))
                })
                put("tools", JSONArray().put(JSONObject().apply {
                    put("functionDeclarations", toolDecls)
                }))
            })
        }
    }

    private fun toolDecl(name: String, description: String, props: Map<String, String>): JSONObject {
        val properties = JSONObject()
        for ((k, t) in props) {
            properties.put(k, JSONObject().put("type", t))
        }
        return JSONObject().apply {
            put("name", name)
            put("description", description)
            put("parameters", JSONObject().apply {
                put("type", "OBJECT")
                put("properties", properties)
            })
        }
    }

    @SuppressLint("MissingPermission")
    private fun startAudioIo(webSocket: WebSocket, directMode: Boolean) {
        val outBufSize = AudioTrack.getMinBufferSize(
            24000,
            AudioFormat.CHANNEL_OUT_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )
        audioTrack = AudioTrack.Builder()
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build()
            )
            .setAudioFormat(
                AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(24000)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                    .build()
            )
            .setBufferSizeInBytes(outBufSize * 2)
            .setTransferMode(AudioTrack.MODE_STREAM)
            .build()
            .apply { play() }

        val inBufSize = AudioRecord.getMinBufferSize(
            16000,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        )
        audioRecord = AudioRecord(
            MediaRecorder.AudioSource.VOICE_COMMUNICATION,
            16000,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT,
            inBufSize * 2
        )

        val sessionId = audioRecord?.audioSessionId ?: 0
        if (AcousticEchoCanceler.isAvailable() && sessionId != 0) {
            echoCanceler = AcousticEchoCanceler.create(sessionId)?.apply {
                enabled = true
            }
        }

        audioRecord?.startRecording()

        captureJob = scope.launch {
            val buffer = ByteArray(3200)
            while (isConnected.get()) {
                val read = audioRecord?.read(buffer, 0, buffer.size) ?: 0
                if (read > 0) {
                    val suppressSelf = echoShieldEnabled &&
                        (isSupriyaSpeaking.get() || System.currentTimeMillis() - lastPlaybackEndMs < 320L)
                    if (!suppressSelf) {
                        val b64 = Base64.encodeToString(buffer, 0, read, Base64.NO_WRAP)
                        val payload = if (directMode) {
                            JSONObject().apply {
                                put("realtimeInput", JSONObject().apply {
                                    put("audio", JSONObject().apply {
                                        put("mimeType", "audio/pcm;rate=16000")
                                        put("data", b64)
                                    })
                                })
                            }
                        } else {
                            JSONObject().apply {
                                put("type", "audio")
                                put("data", b64)
                            }
                        }
                        webSocket.send(payload.toString())
                    }
                }
            }
        }
    }

    private fun playPcm24k(base64Audio: String) {
        isSupriyaSpeaking.set(true)
        val bytes = Base64.decode(base64Audio, Base64.DEFAULT)
        audioTrack?.let { track ->
            if (track.playState != AudioTrack.PLAYSTATE_PLAYING) {
                track.play()
            }
            track.write(bytes, 0, bytes.size)
        }
        lastPlaybackEndMs = System.currentTimeMillis()
    }

    fun stop() {
        isConnected.set(false)
        captureJob?.cancel()
        captureJob = null
        echoCanceler?.release()
        echoCanceler = null
        runCatching { audioRecord?.stop() }
        audioRecord?.release()
        audioRecord = null
        runCatching { audioTrack?.stop() }
        audioTrack?.release()
        audioTrack = null
        ws?.close(1000, "User stopped")
        ws = null
        onStatus("Standby")
    }
}
