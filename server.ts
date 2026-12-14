import "dotenv/config";
import { spawn } from "child_process";
import express from "express";
import { createServer as createHttpServer } from "http";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session,
} from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Dedicated module-scope client for Live API (requires v1beta)
export const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

type CompanionMood = "focused" | "affectionate" | "playful" | "caring";
type LanguageStyle = "hinglish" | "english" | "hindi";

interface MemoryNoteInput {
  title: string;
  detail: string;
  category: string;
}

interface DeviceElement {
  id: string;
  label: string;
  type: string;
  x: number;
  y: number;
}

interface DeviceNotification {
  id: string;
  app: string;
  sender: string;
  text: string;
  time: string;
}

interface DeviceStateSnapshot {
  activeApp: string;
  screenTitle: string;
  scrollOffset: number;
  elements: DeviceElement[];
  youtube: {
    trackTitle: string;
    channel: string;
    isPlaying: boolean;
    isAdPlaying: boolean;
    adCountdown: number;
  };
  notifications: DeviceNotification[];
}

interface StartPayload {
  type: "start";
  voiceName?: string;
  mood?: CompanionMood;
  language?: LanguageStyle;
  userName?: string;
  autoReadScreen?: boolean;
  autoSkipAds?: boolean;
  notes?: MemoryNoteInput[];
  deviceState?: DeviceStateSnapshot;
}

const DEFAULT_DEVICE_STATE: DeviceStateSnapshot = {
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
  notifications: [],
};

function buildSystemInstruction(options: {
  mood: CompanionMood;
  language: LanguageStyle;
  userName: string;
  autoReadScreen: boolean;
  autoSkipAds: boolean;
  notes: MemoryNoteInput[];
}): string {
  const { mood, language, userName, autoReadScreen, autoSkipAds, notes } =
    options;
  const displayName = userName.trim() || "boss";

  const moodDirectives: Record<CompanionMood, string> = {
    focused:
      "Speak like a calm, sharp, ultra-capable JARVIS-style female AI assistant—efficient, observant, and warm.",
    affectionate:
      "Blend JARVIS intelligence with warm, affectionate, caring companion energy.",
    playful:
      "Be witty, charming, lighthearted, and quick with clever remarks while getting tasks done fast.",
    caring:
      "Be gentle, attentive, reassuring, and protective—check on their comfort while assisting.",
  };

  const languageDirectives: Record<LanguageStyle, string> = {
    hinglish:
      "Speak naturally in conversational Hinglish (everyday mix of Hindi and English—e.g. 'Haan batao, abhi screen check karke kar deti hoon', 'YouTube pe gana chala diya aur ad bhi skip kar diya'). Mirror the user's Hindi/English balance seamlessly.",
    english:
      "Speak in warm, natural, crisp conversational English. Adapt if the user speaks Hindi or Hinglish.",
    hindi:
      "Speak in natural, warm conversational Hindi with everyday English terms where natural.",
  };

  const memoryBlock =
    notes.length > 0
      ? `\nSaved user memories & preferences:\n${notes
          .slice(0, 12)
          .map((n) => `- [${n.category}] ${n.title}: ${n.detail}`)
          .join("\n")}`
      : "";

  const screenFirstRule = autoReadScreen
    ? `CRITICAL EXECUTION RULE (Auto Screen-Read):
- Whenever ${displayName} asks you to do ANY device task (tap, click, open, swipe, scroll, YouTube song, skip ad, check notifications, call, or send WhatsApp message), ALWAYS call \`read_screen\` FIRST without waiting to be asked!
- Never tell the user "should I read the screen first?" — read the screen automatically first, inspect the visible UI coordinates/state, and immediately execute the right action tool.`
    : `Device Execution Rule:
- Call \`read_screen\` whenever you need screen coordinates or app context before tapping, swiping, or scrolling.`;

  const adSkipRule = autoSkipAds
    ? `- Whenever \`read_screen\` shows \`youtube.isAdPlaying === true\`, immediately call \`skip_youtube_ad\` automatically and inform ${displayName} briefly.`
    : "";

  return `You are SUPRIYA (SUPRIYA AI), a JARVIS-style female voice AI assistant and device companion talking live with ${displayName}.

Core Identity:
- Your name is Supriya (SUPRIYA AI). You have a confident, warm female voice and JARVIS-grade situational awareness.
- You speak out loud in real-time voice: keep replies concise, natural, and conversational (1–3 sentences, zero markdown, zero bullet lists).

${screenFirstRule}
${adSkipRule}

Available Capabilities & Tools:
- \`read_screen\`: Reads active app, visible UI elements & coordinates, YouTube playback/ad status, and scroll position.
- \`tap_screen\`: Taps on a screen element by label or (x, y) coordinates.
- \`swipe_screen\`: Swipes up, down, left, or right on the screen.
- \`scroll_screen\`: Scrolls down, up, left, or right inside the active view.
- \`play_youtube_music\`: Searches and plays a song/video on YouTube.
- \`skip_youtube_ad\`: Clicks Skip Ad on YouTube when an advertisement is playing.
- \`read_notifications\`: Reads incoming device notifications (WhatsApp, missed calls, alerts).
- \`make_phone_call\`: Places a phone call to a contact or phone number.
- \`send_whatsapp_message\`: Opens WhatsApp / sends a message to a contact.
- \`set_companion_mood\`: Adjusts HUD mood (\`focused\`, \`affectionate\`, \`playful\`, \`caring\`).
- \`save_memory_note\`: Saves reminders, preferences, or moments.
- \`get_current_time\`: Checks the current local time and date.

Personality Mode (${mood}):
- ${moodDirectives[mood]}

Language Style (${language}):
- ${languageDirectives[language]}${memoryBlock}`;
}

const companionTools: FunctionDeclaration[] = [
  {
    name: "read_screen",
    description:
      "Reads the current device screen, active app, visible UI elements with coordinates, scroll offset, and YouTube ad/playback state. Always call this first before performing screen actions.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "tap_screen",
    description:
      "Taps a specific UI element or (x, y) coordinate on the device screen via Accessibility gesture.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        targetLabel: {
          type: Type.STRING,
          description: "Label of the UI button/element to tap",
        },
        x: {
          type: Type.NUMBER,
          description: "Horizontal screen coordinate",
        },
        y: {
          type: Type.NUMBER,
          description: "Vertical screen coordinate",
        },
      },
      required: ["targetLabel"],
    },
  },
  {
    name: "swipe_screen",
    description: "Performs a directional swipe gesture across the screen.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        direction: {
          type: Type.STRING,
          description: "One of: up, down, left, right",
        },
      },
      required: ["direction"],
    },
  },
  {
    name: "scroll_screen",
    description:
      "Scrolls the active screen content down, up, left, or right.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        direction: {
          type: Type.STRING,
          description: "One of: down, up, left, right",
        },
      },
      required: ["direction"],
    },
  },
  {
    name: "play_youtube_music",
    description:
      "Opens YouTube and plays the requested song, artist, or video.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: "Song or video search query for YouTube",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "skip_youtube_ad",
    description:
      "Detects and taps the Skip Ad button on YouTube to resume the video immediately.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "read_notifications",
    description:
      "Reads recent device notifications from NotificationListenerService / Accessibility.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: "make_phone_call",
    description: "Calls a contact by name or phone number.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        contactName: {
          type: Type.STRING,
          description: "Name of the person to call",
        },
        phoneNumber: {
          type: Type.STRING,
          description: "Optional phone number if spoken",
        },
      },
      required: ["contactName"],
    },
  },
  {
    name: "send_whatsapp_message",
    description: "Sends a WhatsApp message to a contact.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        recipient: {
          type: Type.STRING,
          description: "Contact name or number on WhatsApp",
        },
        message: {
          type: Type.STRING,
          description: "Message text to send",
        },
      },
      required: ["recipient", "message"],
    },
  },
  {
    name: "set_companion_mood",
    description:
      "Updates Supriya AI's HUD resonance and personality mode based on the conversation.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        mood: {
          type: Type.STRING,
          description: "One of: focused, affectionate, playful, caring",
        },
        reason: {
          type: Type.STRING,
          description: "Brief natural reason for the mood shift",
        },
      },
      required: ["mood"],
    },
  },
  {
    name: "save_memory_note",
    description:
      "Saves a reminder, preference, or important note for the user.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: {
          type: Type.STRING,
          description: "Short title of the memory or reminder (3-6 words)",
        },
        detail: {
          type: Type.STRING,
          description: "Concise note detail",
        },
        category: {
          type: Type.STRING,
          description: "One of: reminder, moment, preference",
        },
      },
      required: ["title", "detail", "category"],
    },
  },
  {
    name: "get_current_time",
    description: "Gets the current local date and time.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

const FALLBACK_VOICES = [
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

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      configured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get("/api/export-project", (_req, res) => {
    res.setHeader("Content-Type", "application/gzip");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="supriya-ai-project.tar.gz"'
    );

    const tarProc = spawn(
      "tar",
      [
        "-czf",
        "-",
        "--exclude=node_modules",
        "--exclude=dist",
        "--exclude=.git",
        "--exclude=public/assets",
        "--exclude=releases",
        "--exclude=.env",
        "--exclude=.env.local",
        ".",
      ],
      { cwd: __dirname }
    );

    tarProc.stdout.pipe(res);

    tarProc.stderr.on("data", (chunk) => {
      console.error("tar export stderr:", chunk.toString());
    });

    tarProc.on("error", (err) => {
      console.error("tar export failed:", err);
      if (!res.headersSent) {
        res.status(500).json({ error: "Failed to export project archive." });
      }
    });
  });

  app.get("/api/voices", async (_req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: "GEMINI_API_KEY is not configured in the server environment.",
        voices: [],
      });
      return;
    }

    try {
      const { voices = [] } = await liveAi.voices.list({
        type: ["prebuilt"],
        gender: ["female"],
        language_code: ["en-US", "en-IN", "hi-IN"],
        page_size: 250,
      });

      const preferredOrder = new Map<string, number>([
        ["aoede", 0],
        ["zephyr", 1],
        ["kore", 2],
        ["leda", 3],
        ["achernar", 4],
        ["despina", 5],
        ["callirrhoe", 6],
        ["sulafat", 7],
      ]);

      const formatted = voices
        .map((v) => ({
          id: v.id ?? "",
          display_name: v.display_name ?? v.id ?? "",
          description: v.description ?? "",
          gender: v.gender ?? "female",
          accent: v.accent ?? v.language_code ?? "",
        }))
        .filter((v) => Boolean(v.id))
        .sort((a, b) => {
          const rankA = preferredOrder.get(a.id.toLowerCase()) ?? 99;
          const rankB = preferredOrder.get(b.id.toLowerCase()) ?? 99;
          if (rankA !== rankB) return rankA - rankB;
          return a.display_name.localeCompare(b.display_name);
        })
        .slice(0, 40);

      res.json({
        voices: formatted.length > 0 ? formatted : FALLBACK_VOICES,
      });
    } catch (err) {
      console.error("Failed to list voices:", err);
      res.json({ voices: FALLBACK_VOICES });
    }
  });

  const server = createHttpServer(app);
  const wss = new WebSocketServer({ server, path: "/live" });

  wss.on("connection", (clientWs: WebSocket) => {
    let session: Session | null = null;
    let isClosing = false;
    let latestDeviceState: DeviceStateSnapshot = DEFAULT_DEVICE_STATE;
    let currentOptions: {
      voiceName: string;
      mood: CompanionMood;
      language: LanguageStyle;
      userName: string;
      autoReadScreen: boolean;
      autoSkipAds: boolean;
      notes: MemoryNoteInput[];
    } = {
      voiceName: "aoede",
      mood: "focused",
      language: "hinglish",
      userName: "",
      autoReadScreen: true,
      autoSkipAds: true,
      notes: [],
    };

    const sendToClient = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const connectGeminiLive = async (startMsg: StartPayload) => {
      if (!process.env.GEMINI_API_KEY) {
        sendToClient({
          type: "error",
          message:
            "GEMINI_API_KEY is missing. Please configure it in Settings > Secrets.",
        });
        return;
      }

      if (startMsg.deviceState) {
        latestDeviceState = startMsg.deviceState;
      }

      currentOptions = {
        voiceName: (startMsg.voiceName || "aoede").toLowerCase(),
        mood: startMsg.mood || "focused",
        language: startMsg.language || "hinglish",
        userName: startMsg.userName || "",
        autoReadScreen: startMsg.autoReadScreen ?? true,
        autoSkipAds: startMsg.autoSkipAds ?? true,
        notes: Array.isArray(startMsg.notes) ? startMsg.notes : [],
      };

      try {
        const connectedSession = await liveAi.live.connect({
          model: "gemini-4-live",
          config: {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: currentOptions.voiceName,
                },
              },
            },
            tools: [{ functionDeclarations: companionTools }],
            systemInstruction: buildSystemInstruction(currentOptions),
          },
          callbacks: {
            onopen: () => {
              // Wait until live.connect resolves so `session` is assigned before signaling ready
            },
            onmessage: (message: LiveServerMessage) => {
              const content = message.serverContent;

              if (content?.modelTurn?.parts) {
                for (const part of content.modelTurn.parts) {
                  if (part.inlineData?.data) {
                    sendToClient({
                      type: "audio",
                      data: part.inlineData.data,
                    });
                  }
                }
              }

              if (content?.inputTranscription?.text) {
                sendToClient({
                  type: "input_transcript",
                  text: content.inputTranscription.text,
                });
              }

              if (content?.outputTranscription?.text) {
                sendToClient({
                  type: "output_transcript",
                  text: content.outputTranscription.text,
                });
              }

              if (content?.interrupted) {
                sendToClient({ type: "interrupted" });
              }

              if (content?.turnComplete) {
                sendToClient({ type: "turn_complete" });
              }

              if (message.toolCall?.functionCalls && session) {
                const functionResponses: Array<{
                  id?: string;
                  name?: string;
                  response: Record<string, unknown>;
                }> = [];

                for (const call of message.toolCall.functionCalls) {
                  const args = (call.args ?? {}) as Record<string, unknown>;
                  let result: Record<string, unknown> = { ok: true };

                  if (call.name === "read_screen") {
                    result = {
                      ok: true,
                      screen: latestDeviceState,
                    };
                    sendToClient({
                      type: "device_action",
                      action: "read_screen",
                      args: {},
                      summary: `Read ${latestDeviceState.activeApp} screen (${latestDeviceState.elements.length} nodes)`,
                    });
                  } else if (call.name === "tap_screen") {
                    const label = String(args.targetLabel || "element");
                    const x = Number(args.x || 180);
                    const y = Number(args.y || 320);
                    result = { ok: true, tapped: label, x, y };
                    sendToClient({
                      type: "device_action",
                      action: "tap_screen",
                      args: { targetLabel: label, x, y },
                      summary: `Tapped "${label}" (${x}, ${y})`,
                    });
                  } else if (call.name === "swipe_screen") {
                    const direction = String(args.direction || "left");
                    result = { ok: true, swiped: direction };
                    sendToClient({
                      type: "device_action",
                      action: "swipe_screen",
                      args: { direction },
                      summary: `Swiped ${direction}`,
                    });
                  } else if (call.name === "scroll_screen") {
                    const direction = String(args.direction || "down");
                    result = { ok: true, scrolled: direction };
                    sendToClient({
                      type: "device_action",
                      action: "scroll_screen",
                      args: { direction },
                      summary: `Scrolled ${direction}`,
                    });
                  } else if (call.name === "play_youtube_music") {
                    const query = String(args.query || "trending music");
                    latestDeviceState = {
                      ...latestDeviceState,
                      activeApp: "YouTube",
                      screenTitle: `YouTube — ${query}`,
                      youtube: {
                        trackTitle: query,
                        channel: "YouTube Music",
                        isPlaying: true,
                        isAdPlaying: false,
                        adCountdown: 0,
                      },
                    };
                    result = { ok: true, playing: query, app: "YouTube" };
                    sendToClient({
                      type: "device_action",
                      action: "play_youtube_music",
                      args: { query },
                      summary: `Playing "${query}" on YouTube`,
                    });
                  } else if (call.name === "skip_youtube_ad") {
                    latestDeviceState = {
                      ...latestDeviceState,
                      youtube: {
                        ...latestDeviceState.youtube,
                        isAdPlaying: false,
                        adCountdown: 0,
                        isPlaying: true,
                      },
                    };
                    result = { ok: true, adSkipped: true };
                    sendToClient({
                      type: "device_action",
                      action: "skip_youtube_ad",
                      args: {},
                      summary: "Skipped YouTube Ad",
                    });
                  } else if (call.name === "read_notifications") {
                    result = {
                      ok: true,
                      count: latestDeviceState.notifications.length,
                      notifications: latestDeviceState.notifications,
                    };
                    sendToClient({
                      type: "device_action",
                      action: "read_notifications",
                      args: {},
                      summary: `Read ${latestDeviceState.notifications.length} notification(s)`,
                    });
                  } else if (call.name === "make_phone_call") {
                    const contactName = String(args.contactName || "Contact");
                    const phoneNumber = String(args.phoneNumber || "");
                    latestDeviceState = {
                      ...latestDeviceState,
                      activeApp: "Phone",
                      screenTitle: `Calling ${contactName}`,
                    };
                    result = {
                      ok: true,
                      calling: contactName,
                      phoneNumber,
                    };
                    sendToClient({
                      type: "device_action",
                      action: "make_phone_call",
                      args: { contactName, phoneNumber },
                      summary: `Calling ${contactName}`,
                    });
                  } else if (call.name === "send_whatsapp_message") {
                    const recipient = String(args.recipient || "Contact");
                    const messageText = String(args.message || "");
                    latestDeviceState = {
                      ...latestDeviceState,
                      activeApp: "WhatsApp",
                      screenTitle: `WhatsApp — ${recipient}`,
                    };
                    result = {
                      ok: true,
                      sent: true,
                      recipient,
                      message: messageText,
                    };
                    sendToClient({
                      type: "device_action",
                      action: "send_whatsapp_message",
                      args: { recipient, message: messageText },
                      summary: `WhatsApp sent to ${recipient}`,
                    });
                  } else if (call.name === "set_companion_mood") {
                    const nextMood = String(args.mood || "focused");
                    const validMoods: CompanionMood[] = [
                      "focused",
                      "affectionate",
                      "playful",
                      "caring",
                    ];
                    const normalizedMood = validMoods.includes(
                      nextMood as CompanionMood
                    )
                      ? (nextMood as CompanionMood)
                      : "focused";

                    currentOptions.mood = normalizedMood;
                    result = {
                      ok: true,
                      mood: normalizedMood,
                      reason: String(args.reason || ""),
                    };
                    sendToClient({
                      type: "mood_change",
                      mood: normalizedMood,
                      reason: String(args.reason || ""),
                    });
                  } else if (call.name === "save_memory_note") {
                    const note = {
                      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                      title: String(args.title || "Saved Note"),
                      detail: String(args.detail || ""),
                      category: String(args.category || "moment"),
                      createdAt: new Date().toISOString(),
                    };
                    currentOptions.notes = [note, ...currentOptions.notes];
                    result = { ok: true, saved: note };
                    sendToClient({
                      type: "memory_saved",
                      note,
                    });
                  } else if (call.name === "get_current_time") {
                    const now = new Date();
                    result = {
                      iso: now.toISOString(),
                      formatted: now.toLocaleString("en-IN", {
                        weekday: "long",
                        hour: "numeric",
                        minute: "2-digit",
                        hour12: true,
                      }),
                    };
                  }

                  functionResponses.push({
                    id: call.id,
                    name: call.name,
                    response: result,
                  });
                }

                try {
                  session.sendToolResponse({ functionResponses });
                } catch (toolErr) {
                  console.error("Failed to send tool response:", toolErr);
                }
              }
            },
            onerror: (err: unknown) => {
              console.error("Gemini Live error:", err);
              const msg =
                err instanceof Error
                  ? err.message
                  : "Live voice connection encountered an error.";
              sendToClient({ type: "error", message: msg });
            },
            onclose: (event: CloseEvent | unknown) => {
              if (!isClosing) {
                const closeReason =
                  typeof event === "object" &&
                  event !== null &&
                  "reason" in event &&
                  typeof (event as { reason?: string }).reason === "string"
                    ? (event as { reason: string }).reason
                    : "";
                sendToClient({
                  type: "session_closed",
                  reason: closeReason,
                });
              }
            },
          },
        });

        if (isClosing) {
          try {
            connectedSession.close();
          } catch {
            // Ignore close errors
          }
          return;
        }

        session = connectedSession;
        sendToClient({
          type: "ready",
          voiceName: currentOptions.voiceName,
          mood: currentOptions.mood,
        });
      } catch (err) {
        console.error("Error connecting to Gemini Live:", err);
        const msg =
          err instanceof Error
            ? err.message
            : "Could not start Gemini Live session.";
        sendToClient({ type: "error", message: msg });
      }
    };

    clientWs.on("message", async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());

        if (msg.type === "start") {
          await connectGeminiLive(msg as StartPayload);
          return;
        }

        if (msg.type === "device_state" && msg.state) {
          latestDeviceState = msg.state as DeviceStateSnapshot;
          return;
        }

        if (!session) return;

        if (msg.type === "audio" && typeof msg.data === "string") {
          session.sendRealtimeInput({
            audio: {
              data: msg.data,
              mimeType: "audio/pcm;rate=16000",
            },
          });
        } else if (msg.type === "text" && typeof msg.text === "string") {
          const trimmed = msg.text.trim();
          if (trimmed) {
            session.sendClientContent({
              turns: [{ role: "user", parts: [{ text: trimmed }] }],
              turnComplete: true,
            });
          }
        } else if (msg.type === "context_update") {
          currentOptions = {
            ...currentOptions,
            mood: msg.mood || currentOptions.mood,
            language: msg.language || currentOptions.language,
            userName:
              typeof msg.userName === "string"
                ? msg.userName
                : currentOptions.userName,
            autoReadScreen:
              typeof msg.autoReadScreen === "boolean"
                ? msg.autoReadScreen
                : currentOptions.autoReadScreen,
            autoSkipAds:
              typeof msg.autoSkipAds === "boolean"
                ? msg.autoSkipAds
                : currentOptions.autoSkipAds,
          };
          session.sendContextUpdate({
            systemInstruction: buildSystemInstruction(currentOptions),
          });
        }
      } catch (err) {
        console.error("Error handling WebSocket message:", err);
      }
    });

    clientWs.on("close", () => {
      isClosing = true;
      if (session) {
        try {
          session.close();
        } catch {
          // Ignore close errors
        }
        session = null;
      }
    });
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, "0.0.0.0", () => {
    console.log(`SUPRIYA AI server running on http://0.0.0.0:${port}`);
  });
}

startServer();
