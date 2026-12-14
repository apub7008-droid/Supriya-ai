import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Mic, MicOff, Phone, PhoneOff, Send, ShieldCheck } from "lucide-react";
import { JarvisOrbCanvas } from "./components/JarvisOrbCanvas";
import { TranscriptFeed } from "./components/TranscriptFeed";
import { MemoriesPanel } from "./components/MemoriesPanel";
import { PreferencesPanel } from "./components/PreferencesPanel";
import { DeviceControlPanel } from "./components/DeviceControlPanel";
import {
  base64PcmToFloat32,
  computeRmsAmplitude,
  downsampleFloat32,
  float32ToBase64Pcm,
} from "./utils/audio";
import type {
  CompanionMood,
  CompanionPreferences,
  ConnectionState,
  DeviceActionLog,
  DeviceStateSnapshot,
  MemoryNote,
  TranscriptEntry,
  VoiceOption,
} from "./types/supriya";

const PREFS_STORAGE_KEY = "supriya_preferences_v1";
const NOTES_STORAGE_KEY = "supriya_memories_v1";

const DEFAULT_PREFERENCES: CompanionPreferences = {
  userName: "",
  voiceName: "aoede",
  mood: "focused",
  language: "hinglish",
  echoShield: true,
  autoReadScreen: true,
  autoSkipAds: true,
};

const DEFAULT_VOICES: VoiceOption[] = [
  {
    id: "aoede",
    display_name: "Aoede",
    description: "Gentle, melodic, warm female voice",
    gender: "female",
    accent: "General American",
  },
  {
    id: "zephyr",
    display_name: "Zephyr",
    description: "Warm, expressive, natural conversational female voice",
    gender: "female",
    accent: "General American",
  },
  {
    id: "kore",
    display_name: "Kore",
    description: "Clear, poised, articulate assistant voice",
    gender: "female",
    accent: "General American",
  },
  {
    id: "leda",
    display_name: "Leda",
    description: "Bright, lively, confident female timbre",
    gender: "female",
    accent: "General American",
  },
];

const INITIAL_DEVICE_STATE: DeviceStateSnapshot = {
  activeApp: "Home",
  screenTitle: "Supriya Launcher",
  scrollOffset: 0,
  elements: [
    { id: "yt", label: "YouTube", type: "app", x: 90, y: 180 },
    { id: "wa", label: "WhatsApp", type: "app", x: 185, y: 180 },
    { id: "dial", label: "Phone Dialer", type: "app", x: 280, y: 180 },
  ],
  youtube: {
    trackTitle: "No video playing",
    channel: "",
    isPlaying: false,
    isAdPlaying: false,
    adCountdown: 0,
  },
  notifications: [
    {
      id: "notif-init-1",
      app: "WhatsApp",
      sender: "Rahul",
      text: "Bhai shaam ko milte hain kya?",
      time: "10:02",
    },
  ],
};

const MOOD_CHIPS: Array<{ id: CompanionMood; label: string }> = [
  { id: "focused", label: "JARVIS Focus" },
  { id: "affectionate", label: "Affectionate" },
  { id: "playful", label: "Playful" },
  { id: "caring", label: "Caring" },
];

type ConsoleTab = "conversation" | "device" | "memories" | "preferences";

function formatClockTime(): string {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function App() {
  const [preferences, setPreferences] = useState<CompanionPreferences>(() => {
    try {
      const saved =
        localStorage.getItem(PREFS_STORAGE_KEY) ||
        localStorage.getItem("yesmin_preferences_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        return {
          ...DEFAULT_PREFERENCES,
          ...parsed,
          voiceName:
            typeof parsed.voiceName === "string" && parsed.voiceName
              ? parsed.voiceName.toLowerCase()
              : DEFAULT_PREFERENCES.voiceName,
        };
      }
    } catch {
      // Ignore storage errors
    }
    return DEFAULT_PREFERENCES;
  });

  const [notes, setNotes] = useState<MemoryNote[]>(() => {
    try {
      const saved =
        localStorage.getItem(NOTES_STORAGE_KEY) ||
        localStorage.getItem("yesmin_memories_v1");
      if (saved) {
        return JSON.parse(saved);
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  const [voices, setVoices] = useState<VoiceOption[]>(DEFAULT_VOICES);
  const [activeTab, setActiveTab] = useState<ConsoleTab>("conversation");
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("standby");
  const [isMuted, setIsMuted] = useState(false);
  const [isSupriyaSpeaking, setIsSupriyaSpeaking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [textDraft, setTextDraft] = useState("");
  const [deviceState, setDeviceState] =
    useState<DeviceStateSnapshot>(INITIAL_DEVICE_STATE);
  const [actionLogs, setActionLogs] = useState<DeviceActionLog[]>([]);
  const [lastGesture, setLastGesture] = useState<{
    label: string;
    x?: number;
    y?: number;
  } | null>(null);

  // Refs for audio callbacks and WebSocket closures (prevents stale state)
  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const nextStartTimeRef = useRef<number>(0);
  const lastSpeechEndedAtRef = useRef<number>(0);

  const isMutedRef = useRef(isMuted);
  const echoShieldRef = useRef(preferences.echoShield);
  const connectionStateRef = useRef(connectionState);
  const deviceStateRef = useRef(deviceState);
  const inputLevelRef = useRef(0);
  const outputLevelRef = useRef(0);
  const activeUserEntryIdRef = useRef<string | null>(null);
  const activeSupriyaEntryIdRef = useRef<string | null>(null);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    echoShieldRef.current = preferences.echoShield;
  }, [preferences.echoShield]);

  useEffect(() => {
    connectionStateRef.current = connectionState;
  }, [connectionState]);

  useEffect(() => {
    deviceStateRef.current = deviceState;
    if (
      connectionStateRef.current === "live" &&
      wsRef.current &&
      wsRef.current.readyState === WebSocket.OPEN
    ) {
      wsRef.current.send(
        JSON.stringify({ type: "device_state", state: deviceState })
      );
    }
  }, [deviceState]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage errors
    }
  }, [preferences]);

  useEffect(() => {
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // Ignore storage errors
    }
  }, [notes]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/voices")
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data.voices) && data.voices.length > 0) {
          setVoices(data.voices);
        }
      })
      .catch(() => {
        // Keep default curated voices
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (connectionState !== "live") {
      setElapsedSeconds(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [connectionState]);

  const stopOutputPlayback = useCallback(() => {
    for (const source of activeSourcesRef.current) {
      try {
        source.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    outputLevelRef.current = 0;
    lastSpeechEndedAtRef.current = Date.now();
    setIsSupriyaSpeaking(false);
  }, []);

  const cleanupResources = useCallback(() => {
    stopOutputPlayback();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
      outputAnalyserRef.current = null;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    inputLevelRef.current = 0;
    activeUserEntryIdRef.current = null;
    activeSupriyaEntryIdRef.current = null;
  }, [stopOutputPlayback]);

  useEffect(() => {
    return () => {
      cleanupResources();
    };
  }, [cleanupResources]);

  const appendStreamingTranscript = useCallback(
    (speaker: "user" | "supriya", chunkText: string) => {
      if (!chunkText) return;

      if (speaker === "user") {
        activeSupriyaEntryIdRef.current = null;
      } else {
        activeUserEntryIdRef.current = null;
      }

      const activeIdRef =
        speaker === "user" ? activeUserEntryIdRef : activeSupriyaEntryIdRef;

      setTranscript((prev) => {
        const currentId = activeIdRef.current;
        if (currentId) {
          const idx = prev.findIndex((item) => item.id === currentId);
          if (idx !== -1) {
            const updated = [...prev];
            updated[idx] = {
              ...updated[idx],
              text: updated[idx].text + chunkText,
            };
            return updated;
          }
        }

        const newId = `${speaker}-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 6)}`;
        activeIdRef.current = newId;
        return [
          ...prev,
          {
            id: newId,
            speaker,
            text: chunkText.trimStart(),
            timestamp: formatClockTime(),
            isStreaming: true,
          },
        ];
      });
    },
    []
  );

  const enqueueAudioChunk = useCallback((base64Data: string) => {
    const outputCtx = outputAudioCtxRef.current;
    const analyser = outputAnalyserRef.current;
    if (!outputCtx || !analyser) return;

    if (outputCtx.state === "suspended") {
      outputCtx.resume().catch(() => {});
    }

    const float32 = base64PcmToFloat32(base64Data);
    if (float32.length === 0) return;

    outputLevelRef.current = computeRmsAmplitude(float32);
    setIsSupriyaSpeaking(true);

    const audioBuffer = outputCtx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(new Float32Array(float32), 0);

    const source = outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(analyser);

    const now = outputCtx.currentTime;
    if (nextStartTimeRef.current < now) {
      nextStartTimeRef.current = now + 0.02;
    }

    const startAt = nextStartTimeRef.current;
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      if (activeSourcesRef.current.size === 0) {
        outputLevelRef.current = 0;
        lastSpeechEndedAtRef.current = Date.now();
        setIsSupriyaSpeaking(false);
      }
    };

    source.start(startAt);
  }, []);

  const handleDeviceActionEvent = useCallback(
    (msg: {
      action: string;
      args?: Record<string, unknown>;
      summary?: string;
    }) => {
      const args = msg.args ?? {};
      const summary = msg.summary || msg.action;

      setActionLogs((prev) => [
        {
          id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          action: msg.action,
          summary,
          timestamp: formatClockTime(),
        },
        ...prev,
      ]);
      setStatusNotice(summary);

      if (msg.action === "tap_screen") {
        setLastGesture({
          label: `Tap ${String(args.targetLabel || "target")}`,
          x: Number(args.x || 180),
          y: Number(args.y || 320),
        });
      } else if (msg.action === "swipe_screen") {
        setLastGesture({ label: `Swipe ${String(args.direction || "left")}` });
      } else if (msg.action === "scroll_screen") {
        const dir = String(args.direction || "down");
        setLastGesture({ label: `Scroll ${dir}` });
        setDeviceState((prev) => ({
          ...prev,
          scrollOffset: Math.max(
            0,
            prev.scrollOffset + (dir === "up" ? -240 : 240)
          ),
        }));
      } else if (msg.action === "play_youtube_music") {
        const query = String(args.query || "Music");
        setDeviceState((prev) => ({
          ...prev,
          activeApp: "YouTube",
          screenTitle: `YouTube — ${query}`,
          youtube: {
            trackTitle: query,
            channel: "YouTube Music",
            isPlaying: true,
            isAdPlaying: false,
            adCountdown: 0,
          },
        }));
      } else if (msg.action === "skip_youtube_ad") {
        setDeviceState((prev) => ({
          ...prev,
          activeApp: "YouTube",
          youtube: {
            ...prev.youtube,
            isAdPlaying: false,
            adCountdown: 0,
            isPlaying: true,
          },
        }));
      } else if (msg.action === "make_phone_call") {
        const contactName = String(args.contactName || "Contact");
        const phoneNumber = String(args.phoneNumber || "");
        setDeviceState((prev) => ({
          ...prev,
          activeApp: "Phone",
          screenTitle: `Calling ${contactName}`,
          activeCall: {
            contactName,
            phoneNumber,
            status: "Dialing via Supriya...",
          },
        }));
      } else if (msg.action === "send_whatsapp_message") {
        const recipient = String(args.recipient || "Contact");
        const message = String(args.message || "");
        setDeviceState((prev) => ({
          ...prev,
          activeApp: "WhatsApp",
          screenTitle: `WhatsApp — ${recipient}`,
          whatsappLastChat: {
            recipient,
            message,
            time: formatClockTime().slice(0, 5),
          },
        }));
      }
    },
    []
  );

  const startVoiceCall = useCallback(async () => {
    if (
      connectionStateRef.current === "connecting" ||
      connectionStateRef.current === "live"
    ) {
      return;
    }

    setErrorMessage(null);
    setStatusNotice(null);
    setConnectionState("connecting");
    setIsMuted(false);
    isMutedRef.current = false;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      inputAudioCtxRef.current = inputCtx;
      if (inputCtx.state === "suspended") {
        await inputCtx.resume();
      }

      const outputCtx = new AudioContext({ sampleRate: 24000 });
      outputAudioCtxRef.current = outputCtx;
      if (outputCtx.state === "suspended") {
        await outputCtx.resume();
      }

      const analyser = outputCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.72;
      analyser.connect(outputCtx.destination);
      outputAnalyserRef.current = analyser;

      const wsProtocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: "start",
            voiceName: preferences.voiceName,
            mood: preferences.mood,
            language: preferences.language,
            userName: preferences.userName,
            autoReadScreen: preferences.autoReadScreen,
            autoSkipAds: preferences.autoSkipAds,
            notes: notes.slice(0, 12),
            deviceState: deviceStateRef.current,
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === "ready") {
            setConnectionState("live");
            setStatusNotice("Connected · Supriya is listening");

            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              const isSelfSpeaking =
                activeSourcesRef.current.size > 0 ||
                Date.now() - lastSpeechEndedAtRef.current < 320;

              if (
                isMutedRef.current ||
                (echoShieldRef.current && isSelfSpeaking) ||
                !wsRef.current ||
                wsRef.current.readyState !== WebSocket.OPEN
              ) {
                inputLevelRef.current = 0;
                return;
              }
              const rawSamples = e.inputBuffer.getChannelData(0);
              const resampled = downsampleFloat32(
                rawSamples,
                inputCtx.sampleRate,
                16000
              );
              inputLevelRef.current = computeRmsAmplitude(resampled);
              const base64 = float32ToBase64Pcm(resampled);
              wsRef.current.send(
                JSON.stringify({ type: "audio", data: base64 })
              );
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          } else if (msg.type === "audio" && typeof msg.data === "string") {
            enqueueAudioChunk(msg.data);
          } else if (
            msg.type === "input_transcript" &&
            typeof msg.text === "string"
          ) {
            appendStreamingTranscript("user", msg.text);
          } else if (
            msg.type === "output_transcript" &&
            typeof msg.text === "string"
          ) {
            appendStreamingTranscript("supriya", msg.text);
          } else if (msg.type === "device_action") {
            handleDeviceActionEvent(msg);
          } else if (msg.type === "interrupted") {
            stopOutputPlayback();
            activeSupriyaEntryIdRef.current = null;
          } else if (msg.type === "turn_complete") {
            activeUserEntryIdRef.current = null;
            activeSupriyaEntryIdRef.current = null;
          } else if (msg.type === "mood_change" && msg.mood) {
            setPreferences((prev) => ({ ...prev, mood: msg.mood }));
            setStatusNotice(`Supriya shifted to ${msg.mood} mode`);
          } else if (msg.type === "memory_saved" && msg.note) {
            setNotes((prev) => [msg.note, ...prev]);
            setStatusNotice(`Saved memory: ${msg.note.title}`);
          } else if (msg.type === "error") {
            setErrorMessage(
              msg.message || "Unable to connect to Gemini Live Voice."
            );
            cleanupResources();
            setConnectionState("error");
          } else if (msg.type === "session_closed") {
            cleanupResources();
            setConnectionState("standby");
            if (msg.reason) {
              setStatusNotice(`Call ended (${msg.reason})`);
            }
          }
        } catch (parseErr) {
          console.error("Failed to parse server event:", parseErr);
        }
      };

      ws.onerror = () => {
        setErrorMessage("WebSocket connection failed. Please try again.");
        cleanupResources();
        setConnectionState("error");
      };

      ws.onclose = () => {
        if (connectionStateRef.current === "live") {
          cleanupResources();
          setConnectionState("standby");
        }
      };
    } catch (err) {
      cleanupResources();
      setConnectionState("error");
      const msg =
        err instanceof Error
          ? err.message
          : "Microphone access is required for live voice conversation.";
      setErrorMessage(msg);
    }
  }, [
    appendStreamingTranscript,
    cleanupResources,
    enqueueAudioChunk,
    handleDeviceActionEvent,
    notes,
    preferences.autoReadScreen,
    preferences.autoSkipAds,
    preferences.language,
    preferences.mood,
    preferences.userName,
    preferences.voiceName,
    stopOutputPlayback,
  ]);

  const endVoiceCall = useCallback(() => {
    cleanupResources();
    setConnectionState("standby");
    setStatusNotice("Call ended");
  }, [cleanupResources]);

  const handleToggleMute = () => {
    setIsMuted((prev) => !prev);
  };

  const handleUpdatePreferences = useCallback(
    (patch: Partial<CompanionPreferences>) => {
      setPreferences((prev) => {
        const updated = { ...prev, ...patch };
        if (
          connectionStateRef.current === "live" &&
          wsRef.current &&
          wsRef.current.readyState === WebSocket.OPEN &&
          (patch.mood ||
            patch.language ||
            typeof patch.userName === "string" ||
            typeof patch.autoReadScreen === "boolean" ||
            typeof patch.autoSkipAds === "boolean")
        ) {
          wsRef.current.send(
            JSON.stringify({
              type: "context_update",
              mood: updated.mood,
              language: updated.language,
              userName: updated.userName,
              autoReadScreen: updated.autoReadScreen,
              autoSkipAds: updated.autoSkipAds,
            })
          );
        }
        return updated;
      });
    },
    []
  );

  const handleSendText = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = textDraft.trim();
    if (!trimmed) return;
    if (
      connectionState !== "live" ||
      !wsRef.current ||
      wsRef.current.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    activeSupriyaEntryIdRef.current = null;
    activeUserEntryIdRef.current = null;

    setTranscript((prev) => [
      ...prev,
      {
        id: `user-txt-${Date.now()}`,
        speaker: "user",
        text: trimmed,
        timestamp: formatClockTime(),
      },
    ]);

    wsRef.current.send(JSON.stringify({ type: "text", text: trimmed }));
    setTextDraft("");
  };

  const handleAddMemory = (note: Omit<MemoryNote, "id" | "createdAt">) => {
    const created: MemoryNote = {
      ...note,
      id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    };
    setNotes((prev) => [created, ...prev]);
  };

  const handleDeleteMemory = (id: string) => {
    setNotes((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSwitchApp = (app: DeviceStateSnapshot["activeApp"]) => {
    setDeviceState((prev) => ({
      ...prev,
      activeApp: app,
      screenTitle:
        app === "Home"
          ? "Supriya Launcher"
          : app === "YouTube"
          ? `YouTube — ${prev.youtube.trackTitle}`
          : app,
    }));
  };

  const handleTriggerAd = () => {
    setDeviceState((prev) => ({
      ...prev,
      activeApp: "YouTube",
      youtube: {
        ...prev.youtube,
        isAdPlaying: true,
        adCountdown: 5,
      },
    }));
  };

  const handleSkipAdManual = () => {
    setDeviceState((prev) => ({
      ...prev,
      youtube: {
        ...prev.youtube,
        isAdPlaying: false,
        adCountdown: 0,
        isPlaying: true,
      },
    }));
  };

  const handleAddTestNotification = () => {
    const sample = [
      {
        app: "WhatsApp",
        sender: "Priya",
        text: "Hey! Free ho toh call karna.",
      },
      {
        app: "Missed Call",
        sender: "Mom",
        text: "Missed voice call · 2 mins ago",
      },
      {
        app: "YouTube",
        sender: "Channel Update",
        text: "New acoustic mix is live now.",
      },
    ];
    const picked = sample[Math.floor(Math.random() * sample.length)];
    setDeviceState((prev) => ({
      ...prev,
      notifications: [
        {
          id: `notif-${Date.now()}`,
          ...picked,
          time: formatClockTime().slice(0, 5),
        },
        ...prev.notifications,
      ],
    }));
  };

  const isCallActive = connectionState === "live";
  const isConnecting = connectionState === "connecting";

  const selectedVoiceLabel = useMemo(() => {
    return (
      voices.find((v) => v.id === preferences.voiceName)?.display_name ||
      preferences.voiceName
    );
  }, [voices, preferences.voiceName]);

  return (
    <div className="min-h-screen bg-[#06090F] text-slate-100 flex flex-col">
      {/* Top Bar Contract: 3 zones — Brand wordmark, concise single-line nav links, 1 primary action */}
      <header className="flex items-center justify-between gap-8 px-6 py-4 border-b border-slate-800/80 bg-[#06090F]">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab("conversation");
          }}
          className="font-display text-xl font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0"
        >
          SUPRIYA AI
        </a>

        <nav
          aria-label="Console views"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400"
        >
          <button
            type="button"
            onClick={() => setActiveTab("conversation")}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 border-b ${
              activeTab === "conversation"
                ? "text-slate-100 border-cyan-400"
                : "border-transparent hover:text-slate-200"
            }`}
          >
            Live Voice
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("device")}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 border-b ${
              activeTab === "device"
                ? "text-slate-100 border-cyan-400"
                : "border-transparent hover:text-slate-200"
            }`}
          >
            Device HUD
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("memories")}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 border-b ${
              activeTab === "memories"
                ? "text-slate-100 border-cyan-400"
                : "border-transparent hover:text-slate-200"
            }`}
          >
            Memories ({notes.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("preferences")}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer pb-0.5 border-b ${
              activeTab === "preferences"
                ? "text-slate-100 border-cyan-400"
                : "border-transparent hover:text-slate-200"
            }`}
          >
            Settings
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          {isCallActive || isConnecting ? (
            <button
              type="button"
              onClick={endVoiceCall}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-500/90 hover:bg-rose-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              End Call
            </button>
          ) : (
            <button
              type="button"
              onClick={startVoiceCall}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-xs font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5" />
              Start Voice Call
            </button>
          )}
        </div>
      </header>

      {/* Main Split Console */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left/Center Stage: JARVIS Acoustic Core & Controls */}
        <section className="lg:col-span-7 bg-[#0D131F] border border-slate-800/80 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800/70">
            <div>
              <h1 className="font-display text-lg font-semibold text-slate-100 text-balance">
                Voice & Accessibility Assistant
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Voice: {selectedVoiceLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{preferences.language}</span>
                <span aria-hidden="true">·</span>
                <span>
                  {preferences.echoShield ? "Echo Shield On" : "Echo Shield Off"}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {isCallActive ? "16 kHz / 24 kHz Live" : "Standby"}
                </span>
              </div>
            </div>

            <div className="text-right">
              <div className="font-mono text-xl font-semibold text-slate-100 tabular-nums">
                {formatDuration(elapsedSeconds)}
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                {isCallActive
                  ? isSupriyaSpeaking
                    ? "● Supriya Speaking"
                    : isMuted
                    ? "▲ Mic Muted"
                    : "● Live Listening"
                  : isConnecting
                  ? "▲ Connecting"
                  : "○ Ready"}
              </div>
            </div>
          </div>

          <div className="my-2 flex flex-col items-center justify-center">
            <JarvisOrbCanvas
              connectionState={connectionState}
              mood={preferences.mood}
              isMuted={isMuted}
              isSupriyaSpeaking={isSupriyaSpeaking}
              echoShieldActive={preferences.echoShield}
              inputLevelRef={inputLevelRef}
              outputLevelRef={outputLevelRef}
              outputAnalyserRef={outputAnalyserRef}
            />

            {errorMessage && (
              <div
                role="alert"
                className="mt-2 w-full max-w-md px-4 py-2.5 rounded-lg border border-rose-500/40 bg-rose-950/30 text-xs text-rose-200 text-center"
              >
                {errorMessage}
              </div>
            )}

            {!errorMessage && statusNotice && (
              <p className="mt-1 text-xs text-slate-400 text-center">
                {statusNotice}
              </p>
            )}
          </div>

          <div className="pt-4 border-t border-slate-800/70 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                role="group"
                aria-label="Mood calibration"
                className="flex flex-wrap items-center gap-1 p-1 bg-[#06090F] border border-slate-800 rounded-lg"
              >
                {MOOD_CHIPS.map((chip) => {
                  const active = preferences.mood === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() =>
                        handleUpdatePreferences({ mood: chip.id })
                      }
                      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? "bg-slate-800 text-cyan-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleUpdatePreferences({
                      echoShield: !preferences.echoShield,
                    })
                  }
                  title="Prevents Supriya from hearing her own voice"
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    preferences.echoShield
                      ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-300"
                      : "border-slate-700 bg-slate-800/70 text-slate-400"
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Echo Shield
                </button>

                {isCallActive && (
                  <button
                    type="button"
                    onClick={handleToggleMute}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isMuted
                        ? "border-amber-500/50 bg-amber-500/10 text-amber-300"
                        : "border-slate-700 bg-slate-800/70 text-slate-200 hover:bg-slate-800"
                    }`}
                  >
                    {isMuted ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" />
                        Unmute
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" />
                        Mute Mic
                      </>
                    )}
                  </button>
                )}

                {isCallActive || isConnecting ? (
                  <button
                    type="button"
                    onClick={endVoiceCall}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-rose-500/90 hover:bg-rose-500 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    End Call
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startVoiceCall}
                    className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-xs font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    Talk to Supriya
                  </button>
                )}
              </div>
            </div>

            <form onSubmit={handleSendText} className="flex items-center gap-2">
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                disabled={!isCallActive}
                placeholder={
                  isCallActive
                    ? "Type a command for Supriya (e.g. YouTube pe gana chalao)..."
                    : "Start a voice call to speak or type to Supriya..."
                }
                className="flex-1 min-w-0 bg-[#06090F] border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/70 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!isCallActive || !textDraft.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs font-medium text-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Send
              </button>
            </form>
          </div>
        </section>

        {/* Right Console Column: Conversation, Device HUD, Memories, Settings */}
        <aside className="lg:col-span-5 bg-[#0D131F] border border-slate-800/80 rounded-xl flex flex-col h-[580px] lg:h-[680px]">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-800/80">
            <div className="grid grid-cols-4 gap-1 p-1 bg-[#06090F] border border-slate-800 rounded-lg w-full">
              <button
                type="button"
                onClick={() => setActiveTab("conversation")}
                className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "conversation"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Voice Chat
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("device")}
                className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "device"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Device HUD
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("memories")}
                className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "memories"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Memories ({notes.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("preferences")}
                className={`px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === "preferences"
                    ? "bg-slate-800 text-slate-100"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Settings
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0">
            {activeTab === "conversation" && (
              <TranscriptFeed
                entries={transcript}
                userName={preferences.userName}
              />
            )}
            {activeTab === "device" && (
              <DeviceControlPanel
                deviceState={deviceState}
                actionLogs={actionLogs}
                lastGesture={lastGesture}
                onSwitchApp={handleSwitchApp}
                onTriggerAd={handleTriggerAd}
                onSkipAdManual={handleSkipAdManual}
                onAddTestNotification={handleAddTestNotification}
              />
            )}
            {activeTab === "memories" && (
              <MemoriesPanel
                notes={notes}
                onAddNote={handleAddMemory}
                onDeleteNote={handleDeleteMemory}
              />
            )}
            {activeTab === "preferences" && (
              <PreferencesPanel
                preferences={preferences}
                voices={voices}
                isCallActive={isCallActive}
                onChange={handleUpdatePreferences}
              />
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
