import { useState } from "react";
import { Download } from "lucide-react";
import type {
  CompanionMood,
  CompanionPreferences,
  LanguageStyle,
  VoiceOption,
} from "../types/supriya";

interface PreferencesPanelProps {
  preferences: CompanionPreferences;
  voices: VoiceOption[];
  isCallActive: boolean;
  onChange: (next: Partial<CompanionPreferences>) => void;
}

const MOOD_OPTIONS: Array<{
  id: CompanionMood;
  label: string;
  desc: string;
}> = [
  {
    id: "focused",
    label: "JARVIS Focus",
    desc: "Sharp, observant, efficient voice assistant",
  },
  {
    id: "affectionate",
    label: "Affectionate",
    desc: "Warm, caring companion presence",
  },
  {
    id: "playful",
    label: "Playful",
    desc: "Witty, lighthearted banter",
  },
  {
    id: "caring",
    label: "Caring",
    desc: "Gentle, attentive check-ins",
  },
];

const LANGUAGE_OPTIONS: Array<{ id: LanguageStyle; label: string }> = [
  { id: "hinglish", label: "Hinglish" },
  { id: "english", label: "English" },
  { id: "hindi", label: "Hindi" },
];

export function PreferencesPanel({
  preferences,
  voices,
  isCallActive,
  onChange,
}: PreferencesPanelProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleDownloadProject = async () => {
    setIsExporting(true);
    setExportError(null);
    try {
      const response = await fetch("/api/export-project");
      if (!response.ok) {
        throw new Error("Could not download project archive.");
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "supriya-ai-project.tar.gz";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : "Download failed."
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5">
      <div>
        <label
          htmlFor="user-nickname"
          className="block text-xs font-medium text-slate-300 mb-2"
        >
          What should Supriya call you?
        </label>
        <input
          id="user-nickname"
          type="text"
          value={preferences.userName}
          onChange={(e) => onChange({ userName: e.target.value })}
          placeholder="e.g. Boss, Rahul, Jaan"
          className="w-full bg-[#06090F] border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500/70"
        />
      </div>

      <div>
        <span className="block text-xs font-medium text-slate-300 mb-2">
          Conversation Language
        </span>
        <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#06090F] border border-slate-800 rounded-lg">
          {LANGUAGE_OPTIONS.map((lang) => {
            const active = preferences.language === lang.id;
            return (
              <button
                key={lang.id}
                type="button"
                onClick={() => onChange({ language: lang.id })}
                className={`px-3 py-2 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "bg-slate-800 text-cyan-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {lang.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <label
            htmlFor="voice-select"
            className="text-xs font-medium text-slate-300"
          >
            Supriya Gemini Live Female Voice
          </label>
          {isCallActive && (
            <span className="text-[11px] text-amber-400">
              Applies on next call
            </span>
          )}
        </div>
        <select
          id="voice-select"
          value={preferences.voiceName}
          onChange={(e) => onChange({ voiceName: e.target.value })}
          className="w-full bg-[#06090F] border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-slate-100 focus:outline-none focus:border-cyan-500/70"
        >
          {voices.map((v) => (
            <option key={v.id} value={v.id}>
              {v.display_name}
              {v.accent ? ` (${v.accent})` : ""}
              {v.description ? ` — ${v.description}` : ""}
            </option>
          ))}
        </select>
      </div>

      <div>
        <span className="block text-xs font-medium text-slate-300 mb-2">
          Personality Mode
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {MOOD_OPTIONS.map((m) => {
            const active = preferences.mood === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onChange({ mood: m.id })}
                className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? "bg-slate-800/70 border-cyan-500/60 text-slate-100"
                    : "bg-[#06090F] border-slate-800 text-slate-400 hover:border-slate-700 hover:text-slate-200"
                }`}
              >
                <div className="text-xs font-semibold text-slate-100">
                  {m.label}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {m.desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="pt-3 border-t border-slate-800/80 space-y-3">
        <span className="block text-xs font-medium text-slate-300">
          Voice & Accessibility Automation
        </span>

        <label className="flex items-start justify-between gap-4 p-3 rounded-lg bg-[#06090F] border border-slate-800 cursor-pointer">
          <div>
            <div className="text-xs font-semibold text-slate-100">
              Echo Shield (Prevent Self-Listening)
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Automatically gates microphone input while Supriya speaks so she
              never hears her own voice.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.echoShield}
            onChange={(e) => onChange({ echoShield: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-cyan-500 cursor-pointer"
          />
        </label>

        <label className="flex items-start justify-between gap-4 p-3 rounded-lg bg-[#06090F] border border-slate-800 cursor-pointer">
          <div>
            <div className="text-xs font-semibold text-slate-100">
              Auto Read Screen First
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Supriya reads the active screen before every tap, scroll, YouTube,
              or WhatsApp action without asking.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoReadScreen}
            onChange={(e) => onChange({ autoReadScreen: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-cyan-500 cursor-pointer"
          />
        </label>

        <label className="flex items-start justify-between gap-4 p-3 rounded-lg bg-[#06090F] border border-slate-800 cursor-pointer">
          <div>
            <div className="text-xs font-semibold text-slate-100">
              Auto-Skip YouTube Ads
            </div>
            <div className="mt-0.5 text-[11px] text-slate-400">
              Automatically detects and skips skippable YouTube video ads.
            </div>
          </div>
          <input
            type="checkbox"
            checked={preferences.autoSkipAds}
            onChange={(e) => onChange({ autoSkipAds: e.target.checked })}
            className="mt-0.5 h-4 w-4 accent-cyan-500 cursor-pointer"
          />
        </label>
      </div>

      <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
        <span className="block text-xs font-medium text-slate-300">
          Termux & Android Project Export
        </span>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Download the full project archive (including Android Kotlin source,
          Termux scripts, VERSION, and CHANGE.md) directly to your phone.
        </p>
        <button
          type="button"
          onClick={handleDownloadProject}
          disabled={isExporting}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-xs font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          {isExporting
            ? "Preparing Archive..."
            : "Download Project (.tar.gz)"}
        </button>
        {exportError && (
          <p className="text-[11px] text-rose-400">{exportError}</p>
        )}
      </div>
    </div>
  );
}
