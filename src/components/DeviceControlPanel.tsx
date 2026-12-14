import { Bell, PhoneCall, Play, SkipForward, Smartphone } from "lucide-react";
import type {
  DeviceActionLog,
  DeviceStateSnapshot,
} from "../types/supriya";

interface DeviceControlPanelProps {
  deviceState: DeviceStateSnapshot;
  actionLogs: DeviceActionLog[];
  lastGesture: { label: string; x?: number; y?: number } | null;
  onSwitchApp: (app: DeviceStateSnapshot["activeApp"]) => void;
  onTriggerAd: () => void;
  onSkipAdManual: () => void;
  onAddTestNotification: () => void;
}

export function DeviceControlPanel({
  deviceState,
  actionLogs,
  lastGesture,
  onSwitchApp,
  onTriggerAd,
  onSkipAdManual,
  onAddTestNotification,
}: DeviceControlPanelProps) {
  const apps: Array<DeviceStateSnapshot["activeApp"]> = [
    "Home",
    "YouTube",
    "WhatsApp",
    "Phone",
  ];

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* App Switcher & Accessibility Sim Toolbar */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 p-1 bg-[#06090F] border border-slate-800 rounded-lg">
          {apps.map((app) => (
            <button
              key={app}
              type="button"
              onClick={() => onSwitchApp(app)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                deviceState.activeApp === app
                  ? "bg-slate-800 text-cyan-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {app}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={onAddTestNotification}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-800 bg-[#06090F] hover:bg-slate-800/70 text-[11px] font-medium text-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Bell className="w-3 h-3 text-cyan-400" />
          Simulate Alert
        </button>
      </div>

      {/* Interactive Phone Screen Surface */}
      <div className="p-4 space-y-4 overflow-y-auto flex-1">
        <div className="relative rounded-xl border border-slate-800 bg-[#06090F] p-4 overflow-hidden">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
              <Smartphone className="w-3.5 h-3.5 text-cyan-400" />
              <span>{deviceState.screenTitle}</span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 tabular-nums">
              Scroll {deviceState.scrollOffset}px
            </span>
          </div>

          {/* Visual gesture badge when Supriya taps/swipes */}
          {lastGesture && (
            <div className="mt-3 px-3 py-1.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-[11px] font-mono text-cyan-300">
              Accessibility Gesture: {lastGesture.label}
              {typeof lastGesture.x === "number" &&
              typeof lastGesture.y === "number"
                ? ` @ (${lastGesture.x}, ${lastGesture.y})`
                : ""}
            </div>
          )}

          {deviceState.activeApp === "Home" && (
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {deviceState.elements.map((el) => (
                <button
                  key={el.id}
                  type="button"
                  onClick={() => {
                    if (el.label === "YouTube") onSwitchApp("YouTube");
                    else if (el.label === "WhatsApp") onSwitchApp("WhatsApp");
                    else if (el.label === "Phone Dialer") onSwitchApp("Phone");
                  }}
                  className="p-3 rounded-lg border border-slate-800 bg-[#0D131F] hover:border-cyan-500/50 text-left transition-colors cursor-pointer"
                >
                  <div className="text-xs font-medium text-slate-200">
                    {el.label}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-500 tabular-nums">
                    ({el.x}, {el.y})
                  </div>
                </button>
              ))}
            </div>
          )}

          {deviceState.activeApp === "YouTube" && (
            <div className="mt-4 space-y-3">
              <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-100 truncate">
                      {deviceState.youtube.trackTitle}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-400">
                      {deviceState.youtube.isAdPlaying
                        ? "Sponsored Ad Playing"
                        : deviceState.youtube.isPlaying
                        ? `${deviceState.youtube.channel || "YouTube"} · Playing`
                        : "Paused"}
                    </div>
                  </div>
                  <Play className="w-4 h-4 text-cyan-400 shrink-0" />
                </div>

                {deviceState.youtube.isAdPlaying ? (
                  <div className="mt-3 flex items-center justify-between gap-2 pt-2.5 border-t border-slate-800">
                    <span className="font-mono text-[11px] text-amber-300 tabular-nums">
                      Ad active · {deviceState.youtube.adCountdown}s
                    </span>
                    <button
                      type="button"
                      onClick={onSkipAdManual}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-amber-500/20 border border-amber-500/40 text-[11px] font-medium text-amber-200 hover:bg-amber-500/30 cursor-pointer"
                    >
                      <SkipForward className="w-3 h-3" />
                      Skip Ad
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 pt-2.5 border-t border-slate-800 flex justify-end">
                    <button
                      type="button"
                      onClick={onTriggerAd}
                      className="text-[11px] font-medium text-slate-400 hover:text-cyan-300 cursor-pointer"
                    >
                      Simulate YouTube Ad
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {deviceState.activeApp === "WhatsApp" && (
            <div className="mt-4 rounded-lg border border-slate-800 bg-[#0D131F] p-3.5">
              {deviceState.whatsappLastChat ? (
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-100">
                      To: {deviceState.whatsappLastChat.recipient}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {deviceState.whatsappLastChat.time}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                    {deviceState.whatsappLastChat.message}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Say “WhatsApp pe Rahul ko message bhejo” to send a message via
                  Supriya.
                </p>
              )}
            </div>
          )}

          {deviceState.activeApp === "Phone" && (
            <div className="mt-4 rounded-lg border border-slate-800 bg-[#0D131F] p-3.5 flex items-center justify-between gap-3">
              {deviceState.activeCall ? (
                <>
                  <div>
                    <div className="text-xs font-semibold text-slate-100">
                      {deviceState.activeCall.contactName}
                    </div>
                    <div className="mt-0.5 text-[11px] text-cyan-300">
                      {deviceState.activeCall.status}
                    </div>
                  </div>
                  <PhoneCall className="w-4 h-4 text-cyan-400" />
                </>
              ) : (
                <p className="text-xs text-slate-400">
                  Say “Mom ko call lagao” to place a call.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Active Notifications */}
        <div className="rounded-xl border border-slate-800 bg-[#06090F] p-3.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-slate-300">
              Notification Listener ({deviceState.notifications.length})
            </span>
          </div>
          {deviceState.notifications.length === 0 ? (
            <p className="text-xs text-slate-500">
              No unread notifications. Click Simulate Alert or ask Supriya to
              check notifications.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {deviceState.notifications.map((n) => (
                <div key={n.id} className="py-2 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>
                      {n.app} · {n.sender}
                    </span>
                    <span className="font-mono tabular-nums">{n.time}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-200">{n.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Accessibility Action Log */}
        <div className="rounded-xl border border-slate-800 bg-[#06090F] p-3.5">
          <span className="block text-xs font-medium text-slate-300 mb-2">
            Accessibility Execution Log
          </span>
          {actionLogs.length === 0 ? (
            <p className="text-xs text-slate-500">
              Actions executed by Supriya (auto screen-read, tap, scroll,
              YouTube, calls) appear here.
            </p>
          ) : (
            <div className="space-y-1.5">
              {actionLogs.slice(0, 8).map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 text-[11px]"
                >
                  <span className="text-slate-300 truncate">{log.summary}</span>
                  <span className="font-mono text-slate-500 tabular-nums shrink-0">
                    {log.timestamp}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
