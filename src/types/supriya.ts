export type CompanionMood = "focused" | "affectionate" | "playful" | "caring";

export type LanguageStyle = "hinglish" | "english" | "hindi";

export type ConnectionState = "standby" | "connecting" | "live" | "error";

export interface VoiceOption {
  id: string;
  display_name: string;
  description: string;
  gender: string;
  accent: string;
}

export interface TranscriptEntry {
  id: string;
  speaker: "user" | "supriya";
  text: string;
  timestamp: string;
  isStreaming?: boolean;
}

export interface MemoryNote {
  id: string;
  title: string;
  detail: string;
  category: "reminder" | "moment" | "preference" | string;
  createdAt: string;
}

export interface CompanionPreferences {
  userName: string;
  voiceName: string;
  mood: CompanionMood;
  language: LanguageStyle;
  echoShield: boolean;
  autoReadScreen: boolean;
  autoSkipAds: boolean;
}

export interface DeviceElement {
  id: string;
  label: string;
  type: string;
  x: number;
  y: number;
}

export interface DeviceNotification {
  id: string;
  app: string;
  sender: string;
  text: string;
  time: string;
}

export interface DeviceStateSnapshot {
  activeApp: "Home" | "YouTube" | "WhatsApp" | "Phone";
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
  whatsappLastChat?: {
    recipient: string;
    message: string;
    time: string;
  };
  activeCall?: {
    contactName: string;
    phoneNumber: string;
    status: string;
  };
  notifications: DeviceNotification[];
}

export interface DeviceActionLog {
  id: string;
  action: string;
  summary: string;
  timestamp: string;
}
