import { useEffect, useRef } from "react";
import type { TranscriptEntry } from "../types/supriya";

interface TranscriptFeedProps {
  entries: TranscriptEntry[];
  userName: string;
}

export function TranscriptFeed({ entries, userName }: TranscriptFeedProps) {
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [entries]);

  if (entries.length === 0) {
    return (
      <div className="flex flex-col justify-center h-full px-6 py-10 text-center">
        <p className="font-display text-base font-medium text-slate-200">
          Supriya AI is ready for your command
        </p>
        <p className="mt-2 text-sm text-slate-400 max-w-sm mx-auto leading-relaxed">
          Start a live voice call in Hinglish, Hindi, or English. Supriya
          automatically reads your active screen first before tapping,
          scrolling, playing YouTube, or messaging.
        </p>
        <div className="mt-6 space-y-2 text-xs text-slate-400 font-mono">
          <p>“Supriya, YouTube pe Kesariya song chalao”</p>
          <p>“Meri notifications padho aur WhatsApp reply karo”</p>
          <p>“Screen scroll down karo aur ad skip kar do”</p>
        </div>
      </div>
    );
  }

  const displayUser = userName.trim() || "You";

  return (
    <div className="h-full overflow-y-auto px-5 py-4 space-y-4">
      {entries.map((entry) => {
        const isSupriya = entry.speaker === "supriya";
        return (
          <div
            key={entry.id}
            className="pb-4 border-b border-slate-800/70 last:border-b-0"
          >
            <div className="flex items-center justify-between gap-4 mb-1.5">
              <span
                className={`text-xs font-medium tracking-wide ${
                  isSupriya ? "text-cyan-300" : "text-slate-300"
                }`}
              >
                {isSupriya ? "Supriya AI" : displayUser}
              </span>
              <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                {entry.timestamp}
              </span>
            </div>
            <p className="text-[15px] leading-relaxed text-slate-200 whitespace-pre-wrap">
              {entry.text}
            </p>
          </div>
        );
      })}
      <div ref={bottomRef} />
    </div>
  );
}
