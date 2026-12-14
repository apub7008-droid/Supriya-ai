import { useEffect, useRef, type MutableRefObject } from "react";
import type { CompanionMood, ConnectionState } from "../types/supriya";

interface JarvisOrbCanvasProps {
  connectionState: ConnectionState;
  mood: CompanionMood;
  isMuted: boolean;
  isSupriyaSpeaking: boolean;
  echoShieldActive: boolean;
  inputLevelRef: MutableRefObject<number>;
  outputLevelRef: MutableRefObject<number>;
  outputAnalyserRef: MutableRefObject<AnalyserNode | null>;
}

const MOOD_ACCENTS: Record<
  CompanionMood,
  { primary: string; secondary: string; glow: string }
> = {
  focused: {
    primary: "#06B6D4",
    secondary: "#38BDF8",
    glow: "rgba(6, 182, 212, 0.22)",
  },
  affectionate: {
    primary: "#06B6D4",
    secondary: "#FB7185",
    glow: "rgba(251, 113, 133, 0.22)",
  },
  playful: {
    primary: "#06B6D4",
    secondary: "#F59E0B",
    glow: "rgba(245, 158, 11, 0.22)",
  },
  caring: {
    primary: "#2DD4BF",
    secondary: "#F472B6",
    glow: "rgba(45, 212, 191, 0.2)",
  },
};

export function JarvisOrbCanvas({
  connectionState,
  mood,
  isMuted,
  isSupriyaSpeaking,
  echoShieldActive,
  inputLevelRef,
  outputLevelRef,
  outputAnalyserRef,
}: JarvisOrbCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef({
    connectionState,
    mood,
    isMuted,
    isSupriyaSpeaking,
  });

  useEffect(() => {
    stateRef.current = {
      connectionState,
      mood,
      isMuted,
      isSupriyaSpeaking,
    };
  }, [connectionState, mood, isMuted, isSupriyaSpeaking]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    let animId = 0;
    let smoothedInput = 0;
    let smoothedOutput = 0;
    let freqData: Uint8Array<ArrayBuffer> | null = null;

    const handleResize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const size = Math.min(parent.clientWidth, parent.clientHeight, 440);
      canvas.width = size * dpr;
      canvas.height = size * dpr;
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    const draw = (time: number) => {
      const {
        connectionState: conn,
        mood: currentMood,
        isMuted: muted,
        isSupriyaSpeaking: speaking,
      } = stateRef.current;

      const palette = MOOD_ACCENTS[currentMood];
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      const cx = width / 2;
      const cy = height / 2;
      const maxR = Math.min(cx, cy) - 18;

      ctx.clearRect(0, 0, width, height);

      const targetIn = muted || conn !== "live" ? 0 : inputLevelRef.current;
      smoothedInput += (targetIn - smoothedInput) * 0.22;

      let liveOutput = outputLevelRef.current;
      const analyser = outputAnalyserRef.current;
      if (analyser && conn === "live") {
        if (!freqData || freqData.length !== analyser.frequencyBinCount) {
          freqData = new Uint8Array(
            new ArrayBuffer(analyser.frequencyBinCount)
          );
        }
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        const bins = Math.min(32, freqData.length);
        for (let i = 0; i < bins; i++) sum += freqData[i];
        liveOutput = Math.max(liveOutput, sum / (bins * 255));
      }
      smoothedOutput += (liveOutput - smoothedOutput) * 0.25;

      const t = prefersReducedMotion ? 0 : time * 0.001;
      const isLive = conn === "live";
      const isConnecting = conn === "connecting";

      const ambientR =
        maxR * (0.62 + smoothedOutput * 0.22 + smoothedInput * 0.12);
      const grad = ctx.createRadialGradient(cx, cy, 8, cx, cy, ambientR);
      grad.addColorStop(
        0,
        speaking || smoothedOutput > 0.06
          ? palette.glow
          : "rgba(6, 182, 212, 0.10)"
      );
      grad.addColorStop(0.65, "rgba(6, 182, 212, 0.03)");
      grad.addColorStop(1, "rgba(6, 9, 15, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, ambientR, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, maxR, 0, Math.PI * 2);
      ctx.stroke();

      const tickCount = 72;
      for (let i = 0; i < tickCount; i++) {
        const angle = (i / tickCount) * Math.PI * 2;
        const isMajor = i % 6 === 0;
        const inner = maxR - (isMajor ? 8 : 4);
        const outer = maxR;
        ctx.strokeStyle = isMajor
          ? "rgba(148, 163, 184, 0.38)"
          : "rgba(148, 163, 184, 0.14)";
        ctx.lineWidth = isMajor ? 1.25 : 0.75;
        ctx.beginPath();
        ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
        ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
        ctx.stroke();
      }

      const speedFactor = isConnecting ? 1.8 : isLive ? 0.45 : 0.12;
      const rot1 = t * speedFactor;
      const rot2 = -t * speedFactor * 0.7;

      ctx.strokeStyle = isLive
        ? palette.primary
        : "rgba(148, 163, 184, 0.28)";
      ctx.lineWidth = 1.75;
      for (let s = 0; s < 3; s++) {
        const start = rot1 + (s * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, maxR * 0.86, start, start + Math.PI * 0.42);
        ctx.stroke();
      }

      ctx.strokeStyle =
        speaking || smoothedOutput > 0.05
          ? palette.secondary
          : "rgba(6, 182, 212, 0.35)";
      ctx.lineWidth = 1.5;
      for (let s = 0; s < 4; s++) {
        const start = rot2 + (s * Math.PI * 2) / 4;
        ctx.beginPath();
        ctx.arc(0, 0, maxR * 0.75, start, start + Math.PI * 0.28);
        ctx.stroke();
      }

      const wavePoints = 96;
      const baseWaveR = maxR * 0.56;
      const activeAmp = Math.max(smoothedOutput * 26, smoothedInput * 20);
      const idlePulse = isLive
        ? Math.sin(t * 2.2) * 2
        : isConnecting
        ? Math.sin(t * 5) * 4
        : Math.sin(t * 1.1) * 1.2;

      ctx.beginPath();
      for (let i = 0; i <= wavePoints; i++) {
        const angle = (i / wavePoints) * Math.PI * 2;
        let harmonic = 0;
        if (freqData && smoothedOutput > 0.03) {
          const binIndex = Math.floor(
            ((i % (wavePoints / 2)) / (wavePoints / 2)) * 28
          );
          harmonic = (freqData[binIndex] / 255) * 24;
        } else {
          harmonic =
            Math.sin(angle * 6 + t * 4.5) * activeAmp * 0.55 +
            Math.cos(angle * 3 - t * 3) * activeAmp * 0.45;
        }
        const r = baseWaveR + idlePulse + harmonic;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle =
        speaking || smoothedOutput > 0.06
          ? palette.secondary
          : isLive
          ? palette.primary
          : "rgba(148, 163, 184, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();

      const innerR =
        maxR * 0.34 + smoothedOutput * 10 + smoothedInput * 7 + idlePulse * 0.4;
      ctx.fillStyle = "rgba(13, 19, 31, 0.85)";
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle =
        speaking || smoothedOutput > 0.06
          ? palette.secondary
          : isLive
          ? palette.primary
          : "rgba(148, 163, 184, 0.3)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, innerR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
      ctx.lineWidth = 1;
      const axisLen = innerR * 0.72;
      ctx.beginPath();
      ctx.moveTo(-axisLen, 0);
      ctx.lineTo(-innerR * 0.35, 0);
      ctx.moveTo(innerR * 0.35, 0);
      ctx.lineTo(axisLen, 0);
      ctx.moveTo(0, -axisLen);
      ctx.lineTo(0, -innerR * 0.35);
      ctx.moveTo(0, innerR * 0.35);
      ctx.lineTo(0, axisLen);
      ctx.stroke();

      ctx.restore();

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
    };
  }, [inputLevelRef, outputLevelRef, outputAnalyserRef]);

  const statusLabel =
    connectionState === "connecting"
      ? "Connecting"
      : connectionState === "error"
      ? "Disconnected"
      : connectionState === "standby"
      ? "Standby"
      : isSupriyaSpeaking
      ? echoShieldActive
        ? "Speaking · Echo Shield"
        : "Speaking"
      : isMuted
      ? "Mic Muted"
      : "Listening";

  return (
    <div className="relative flex items-center justify-center w-full h-[300px] sm:h-[360px] select-none">
      <canvas
        ref={canvasRef}
        aria-label="SUPRIYA AI live acoustic core visualizer"
        className="block"
      />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-lg sm:text-xl font-semibold tracking-wider text-slate-100">
          SUPRIYA AI
        </span>
        <span className="mt-1 font-mono text-[11px] tracking-wider text-slate-400">
          {statusLabel}
        </span>
      </div>
    </div>
  );
}
