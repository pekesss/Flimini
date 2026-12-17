import React, { useRef, useState } from "react";
import { ChevronRight, MoveHorizontal, Volume2, VolumeX } from "lucide-react";
import { DEMO_FRAMES, FilmSceneArtwork } from "./SampleScenes";
import { ViewfinderCorners } from "./Viewfinder";
import { CopyBundle } from "../i18n";

type ProjectorMode = "135" | "hasselblad" | "rollei";

/** Crisp, zero-hiss mechanical slide projector click via Web Audio API */
function playMechanicalSlideClick(mode: ProjectorMode) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const clickPulse = (time: number, freq: number, gainPeak: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, time);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.32, time + dur);
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(gainPeak, time + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(time);
      osc.stop(time + dur + 0.01);
    };

    if (mode === "135") {
      clickPulse(now, 1450, 0.16, 0.028);
      clickPulse(now + 0.055, 920, 0.12, 0.036);
      clickPulse(now + 0.105, 1980, 0.14, 0.022);
    } else if (mode === "hasselblad") {
      clickPulse(now, 880, 0.18, 0.042);
      clickPulse(now + 0.072, 620, 0.14, 0.048);
      clickPulse(now + 0.135, 1320, 0.13, 0.028);
    } else {
      clickPulse(now, 1180, 0.16, 0.032);
      clickPulse(now + 0.062, 1650, 0.14, 0.025);
    }

    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 350);
  } catch {
    // Ignore autoplay or WebAudio restrictions
  }
}

export const SlideProjectorDemo: React.FC<{ copy: CopyBundle["features"]["projector"] }> = ({
  copy,
}) => {
  const [mode, setMode] = useState<ProjectorMode>("135");
  const [idx, setIdx] = useState(0);
  const [muted, setMuted] = useState(false);

  const frame = DEMO_FRAMES[idx];

  const advance = () => {
    if (!muted) playMechanicalSlideClick(mode);
    setIdx((prev) => (prev + 1) % DEMO_FRAMES.length);
  };

  return (
    <div id="projector-demo" className="relative p-2.5">
      <ViewfinderCorners />
      <div className="border border-white/[0.1] bg-[#0D0D11] p-4 sm:p-5">
        <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex w-full items-center gap-1 border border-white/[0.08] bg-[#08080A] p-1 sm:flex-1">
            {copy.modes.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMode(m.id)}
                className={`flex-1 whitespace-nowrap px-2 py-1 font-mono-tech text-[11px] transition ${
                  mode === m.id
                    ? "bg-white/[0.12] text-white"
                    : "text-[#8E8E93] hover:text-[#D4D4D8]"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="flex shrink-0 items-center justify-center gap-1.5 self-end border border-white/[0.08] bg-[#08080A] px-2.5 py-1.5 font-mono-tech text-[11px] text-[#A1A1AA] transition hover:text-white sm:self-auto"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#E8A849]" />
            )}
            <span>{muted ? copy.soundOff : copy.soundOn}</span>
          </button>
        </div>

        <div
          onClick={advance}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              advance();
            }
          }}
          className="group relative flex aspect-[16/10] cursor-pointer items-center justify-center overflow-hidden border border-white/[0.08] bg-[#050507] p-5"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(255,232,190,0.08),transparent_70%)]"
          />
          <div
            key={`${mode}-${frame.id}`}
            className={`animate-slide-advance relative overflow-hidden shadow-[0_14px_40px_rgba(0,0,0,0.9)] ${
              mode === "135"
                ? "aspect-[3/2] w-[82%] rounded-[4px] border-[7px] border-[#EAE6DC] bg-[#EAE6DC]"
                : mode === "hasselblad"
                ? "aspect-square h-[88%] rounded-[3px] border-[8px] border-[#1A1A1E] bg-[#1A1A1E] ring-1 ring-white/15"
                : "aspect-square h-[88%] rounded-[6px] border-[8px] border-[#242428] bg-[#242428] ring-1 ring-[#E8A849]/30"
            }`}
          >
            <FilmSceneArtwork scene={frame.scene} src={frame.src} />
            {mode === "hasselblad" && (
              <div className="pointer-events-none absolute top-1/2 left-0 h-2.5 w-1 -translate-y-1/2 rounded-r bg-[#1A1A1E]" />
            )}
          </div>

          <div className="absolute right-3 bottom-2.5 flex items-center gap-1 bg-black/75 px-2.5 py-1 font-mono-tech text-[11px] font-medium text-[#F4F4F6] backdrop-blur-md transition group-hover:bg-[#E8A849] group-hover:text-[#0B0B0D]">
            <span>{copy.nextBtn}</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </div>
          <div className="absolute bottom-2.5 left-3 font-mono-tech text-[10.5px] text-[#8E8E93]">
            SLIDE {frame.frameNo} / 0{DEMO_FRAMES.length}
          </div>
        </div>
      </div>
    </div>
  );
};

export const SplitGradingDemo: React.FC<{ copy: CopyBundle["features"]["grading"] }> = ({
  copy,
}) => {
  const [pos, setPos] = useState(52);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);
  const sampleFrame = DEMO_FRAMES[1];

  const updateFromClientX = (clientX: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPos(Math.min(92, Math.max(8, pct)));
  };

  return (
    <div className="relative p-2.5">
      <ViewfinderCorners />
      <div className="border border-white/[0.1] bg-[#0D0D11] p-4 sm:p-5">
        <div
          ref={boxRef}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!dragging.current) return;
            updateFromClientX(e.clientX);
          }}
          onPointerUp={() => {
            dragging.current = false;
          }}
          className="relative aspect-[16/10] cursor-ew-resize select-none overflow-hidden border border-white/[0.08] bg-[#09090B]"
        >
          {/* Right / After graded */}
          <div className="absolute inset-0">
            <FilmSceneArtwork scene={sampleFrame.scene} src={sampleFrame.src} />
          </div>

          {/* Left / Before flat scan */}
          <div
            className="absolute inset-0"
            style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
          >
            <FilmSceneArtwork scene={sampleFrame.scene} src={sampleFrame.src} rawMode />
          </div>

          {/* Labels */}
          <span className="pointer-events-none absolute top-3 left-3 bg-black/70 px-2 py-0.5 font-mono-tech text-[10.5px] text-[#D4D4D8] backdrop-blur-md">
            {copy.beforeLabel}
          </span>
          <span className="pointer-events-none absolute top-3 right-3 bg-[#E8A849]/90 px-2 py-0.5 font-mono-tech text-[10.5px] font-semibold text-[#0A0A0C]">
            {copy.afterLabel}
          </span>

          {/* Curtain handle */}
          <div
            style={{ left: `${pos}%` }}
            className="pointer-events-none absolute inset-y-0 w-px bg-white/85 shadow-[0_0_12px_rgba(0,0,0,0.9)]"
          >
            <div className="absolute top-1/2 left-1/2 flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 bg-[#141418]/90 text-white shadow-xl backdrop-blur-md">
              <MoveHorizontal className="h-4 w-4" />
            </div>
          </div>
        </div>

        <p className="mt-3 font-mono-tech text-[11px] tracking-[0.06em] text-[#71717A]">
          {copy.dragHint}
        </p>
      </div>
    </div>
  );
};

export const FilmTemplateShowcase: React.FC<{ copy: CopyBundle["features"]["templates"] }> = ({
  copy,
}) => {
  const [format, setFormat] = useState<"135" | "120">("135");

  return (
    <div className="relative p-2.5">
      <ViewfinderCorners />
      <div className="border border-white/[0.1] bg-[#0D0D11] p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 border border-white/[0.08] bg-[#08080A] p-1">
            <button
              type="button"
              onClick={() => setFormat("135")}
              className={`px-3 py-1 font-mono-tech text-[11px] transition ${
                format === "135"
                  ? "bg-white/[0.12] text-white"
                  : "text-[#8E8E93] hover:text-[#D4D4D8]"
              }`}
            >
              {copy.mode135}
            </button>
            <button
              type="button"
              onClick={() => setFormat("120")}
              className={`px-3 py-1 font-mono-tech text-[11px] transition ${
                format === "120"
                  ? "bg-white/[0.12] text-white"
                  : "text-[#8E8E93] hover:text-[#D4D4D8]"
              }`}
            >
              {copy.mode120}
            </button>
          </div>
          <span className="hidden font-mono-tech text-[10px] tracking-[0.12em] text-[#71717A] uppercase sm:inline">
            {format === "135" ? "ISO 1007" : "ISO 732"}
          </span>
        </div>

        <div className="overflow-hidden border border-white/[0.08] bg-[#060608] p-4 sm:p-5">
          {format === "135" ? (
            <div className="overflow-hidden rounded-[2px] bg-[#0E0D0C] shadow-[0_18px_50px_rgba(0,0,0,0.9)] ring-1 ring-white/[0.08]">
              {/* Top 35mm continuous sprockets (with half-sprockets at edges) */}
              <div className="flex items-center justify-between overflow-hidden px-0 pt-2 pb-1">
                {Array.from({ length: 15 }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-3 shrink-0 rounded-[1.5px] bg-[#F2F0EA]/90 ${
                      i === 0 || i === 14 ? "w-1.5 opacity-85" : "w-2.5"
                    }`}
                  />
                ))}
              </div>
              {/* Top film rebate markings */}
              <div className="flex items-center justify-between px-4 py-1 font-mono-tech text-[8.5px] tracking-[0.14em] text-[#E8A849]/85">
                <span>01 &nbsp; GOLD 200</span>
                <span>▶ 02</span>
                <span>03 &nbsp; FLIMINI 135</span>
              </div>
              {/* 3 continuous frames */}
              <div className="grid grid-cols-3 gap-2 px-3 py-1">
                {DEMO_FRAMES.slice(0, 3).map((f) => (
                  <div key={f.id} className="aspect-[3/2] overflow-hidden bg-black">
                    <FilmSceneArtwork scene={f.scene} src={f.src} />
                  </div>
                ))}
              </div>
              {/* Bottom rebate */}
              <div className="flex items-center justify-between px-4 py-1 font-mono-tech text-[8.5px] tracking-[0.14em] text-[#E8A849]/70">
                <span>01A</span>
                <span>02A</span>
                <span>03A</span>
              </div>
              {/* Bottom continuous sprockets */}
              <div className="flex items-center justify-between overflow-hidden px-0 pt-1 pb-2">
                {Array.from({ length: 15 }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-3 shrink-0 rounded-[1.5px] bg-[#F2F0EA]/90 ${
                      i === 0 || i === 14 ? "w-1.5 opacity-85" : "w-2.5"
                    }`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-md overflow-hidden rounded-[2px] bg-[#0D0D0D] px-4 py-3.5 shadow-[0_18px_50px_rgba(0,0,0,0.9)] ring-1 ring-white/[0.08]">
              <div className="mb-2 flex items-center justify-between font-mono-tech text-[9px] tracking-[0.16em] text-[#E8A849]/80">
                <span>120 · PORTRA 400</span>
                <span>▶ 01</span>
                <span>▶ 02</span>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {DEMO_FRAMES.slice(0, 2).map((f) => (
                  <div key={f.id} className="aspect-square overflow-hidden bg-black">
                    <FilmSceneArtwork scene={f.scene} src={f.src} />
                  </div>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between font-mono-tech text-[8.5px] tracking-[0.14em] text-[#E8A849]/65">
                <span>FLIMINI 120 SAFETY FILM</span>
                <span>6×6 CM</span>
              </div>
            </div>
          )}
        </div>

        <p className="mt-3 font-mono-tech text-[11px] tracking-[0.06em] text-[#71717A]">
          {format === "135" ? copy.spec135 : copy.spec120}
        </p>
      </div>
    </div>
  );
};
