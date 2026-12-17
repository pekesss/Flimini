import React, { useCallback, useEffect, useRef, useState } from "react";
import { DEMO_FRAMES, FilmSceneArtwork } from "./SampleScenes";
import { ViewfinderCorners } from "./Viewfinder";
import { CopyBundle, Lang } from "../i18n";

interface KeyCapDef {
  id: string;
  label: string;
  descKey: string;
  wide?: boolean;
}

const KEY_CAPS: KeyCapDef[] = [
  { id: "P", label: "P", descKey: "P" },
  { id: "X", label: "X", descKey: "X" },
  { id: "U", label: "U", descKey: "U" },
  { id: "1", label: "1", descKey: "1-5" },
  { id: "2", label: "2", descKey: "1-5" },
  { id: "3", label: "3", descKey: "1-5" },
  { id: "4", label: "4", descKey: "1-5" },
  { id: "5", label: "5", descKey: "1-5" },
  { id: "ArrowLeft", label: "←", descKey: "nav" },
  { id: "ArrowRight", label: "→", descKey: "nav" },
  { id: "C", label: "C", descKey: "C" },
  { id: "Space", label: "Space", descKey: "Space", wide: true },
];

export const KeyboardCullingDemo: React.FC<{
  lang: Lang;
  copy: CopyBundle["workflow"]["keyboard"];
}> = ({ lang, copy }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isVisibleRef = useRef(false);
  const flashTimerRef = useRef<number | null>(null);

  const [frames, setFrames] = useState(DEMO_FRAMES);
  const [activeIdx, setActiveIdx] = useState(0);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [compareActive, setCompareActive] = useState(false);
  const [loupeActive, setLoupeActive] = useState(false);

  const triggerKey = useCallback((keyId: string) => {
    setActiveKey(keyId);
    if (flashTimerRef.current) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setActiveKey(null);
    }, 180);

    if (keyId === "ArrowRight") {
      setActiveIdx((i) => (i + 1) % DEMO_FRAMES.length);
      return;
    }
    if (keyId === "ArrowLeft") {
      setActiveIdx((i) => (i - 1 + DEMO_FRAMES.length) % DEMO_FRAMES.length);
      return;
    }
    if (keyId === "C") {
      setCompareActive((v) => !v);
      return;
    }
    if (keyId === "Space") {
      setLoupeActive((v) => !v);
      return;
    }

    if (keyId === "P" || keyId === "X" || keyId === "U") {
      const nextStatus =
        keyId === "P" ? "picked" : keyId === "X" ? "rejected" : "unflagged";
      setFrames((prev) =>
        prev.map((f, idx) =>
          idx === activeIdx
            ? {
                ...f,
                status:
                  keyId === "U"
                    ? "unflagged"
                    : f.status === nextStatus
                    ? "unflagged"
                    : nextStatus,
              }
            : f
        )
      );
      return;
    }

    if (["1", "2", "3", "4", "5"].includes(keyId)) {
      const rating = Number(keyId);
      setFrames((prev) =>
        prev.map((f, idx) =>
          idx === activeIdx
            ? { ...f, rating: f.rating === rating ? 0 : rating }
            : f
        )
      );
    }
  }, [activeIdx]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        isVisibleRef.current = entries[0]?.isIntersecting ?? false;
      },
      { threshold: 0.35 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isVisibleRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      let mapped: string | null = null;
      if (e.code === "Space") {
        e.preventDefault();
        mapped = "Space";
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        mapped = e.key;
      } else {
        const upper = e.key.toUpperCase();
        if (["P", "X", "U", "C", "1", "2", "3", "4", "5"].includes(upper)) {
          mapped = upper;
        }
      }

      if (mapped) {
        triggerKey(mapped);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (flashTimerRef.current) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, [triggerKey]);

  const active = frames[activeIdx];
  const nextFrame = frames[(activeIdx + 1) % frames.length];

  const statusText =
    active.status === "picked"
      ? lang === "zh"
        ? "精选"
        : "PICKED"
      : active.status === "rejected"
      ? lang === "zh"
        ? "未选"
        : "REJECTED"
      : lang === "zh"
      ? "待选"
      : "UNFLAGGED";

  const statusColor =
    active.status === "picked"
      ? "text-[#34C759]"
      : active.status === "rejected"
      ? "text-[#FF6961]"
      : "text-[#A1A1AA]";

  const starsStr = "★".repeat(active.rating) + "☆".repeat(5 - active.rating);

  return (
    <div ref={containerRef} className="relative p-2.5">
      <ViewfinderCorners />
      <div className="border border-white/[0.1] bg-[#0E0E12] p-4 sm:p-5">
        {/* Mini preview frame */}
        <div className="relative aspect-[16/10] overflow-hidden border border-white/[0.08] bg-[#060608]">
          {compareActive ? (
            <div className="grid h-full w-full grid-cols-2 gap-1 bg-black p-1">
              <div className="relative overflow-hidden">
                <FilmSceneArtwork scene={active.scene} src={active.src} />
                <span className="absolute top-2 left-2 bg-black/70 px-1.5 py-0.5 font-mono-tech text-[10px] text-[#E8A849]">
                  {active.frameNo}
                </span>
              </div>
              <div className="relative overflow-hidden">
                <FilmSceneArtwork scene={nextFrame.scene} src={nextFrame.src} />
                <span className="absolute top-2 left-2 bg-black/70 px-1.5 py-0.5 font-mono-tech text-[10px] text-[#A1A1AA]">
                  {nextFrame.frameNo}
                </span>
              </div>
            </div>
          ) : (
            <div
              key={active.id}
              className="animate-slide-advance relative h-full w-full overflow-hidden"
            >
              <div
                className={`h-full w-full transition-transform duration-300 ${
                  loupeActive ? "scale-[1.75]" : "scale-100"
                }`}
              >
                <FilmSceneArtwork scene={active.scene} src={active.src} />
              </div>
              {loupeActive && (
                <div className="pointer-events-none absolute top-2.5 right-2.5 border border-[#E8A849]/50 bg-black/75 px-2 py-0.5 font-mono-tech text-[10px] text-[#E8A849]">
                  {lang === "zh" ? "放大镜 2.5×" : "LOUPE 2.5×"}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Status readout */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-3 font-mono-tech text-[11px] tracking-wider">
          <div className="flex items-center gap-2 text-[#D4D4D8]">
            <span>
              FRAME {active.frameNo}/0{frames.length}
            </span>
            <span className="text-white/25">·</span>
            <span className={statusColor}>{statusText}</span>
            <span className="text-white/25">·</span>
            <span className="text-[#E8A849]">{starsStr}</span>
          </div>
          <span className="text-[10px] text-[#71717A]">{copy.title}</span>
        </div>

        {/* Keycap row */}
        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {KEY_CAPS.map((cap) => {
            const isHighlighted =
              activeKey === cap.id ||
              (cap.id === "C" && compareActive) ||
              (cap.id === "Space" && loupeActive);
            return (
              <button
                key={cap.id}
                type="button"
                onClick={() => triggerKey(cap.id)}
                className={`flex flex-col items-center justify-center rounded-md border px-2 py-1.5 transition-all duration-150 ${
                  cap.wide ? "min-w-[68px]" : "min-w-[38px]"
                } ${
                  isHighlighted
                    ? "border-[#E8A849] bg-[#E8A849]/15 text-[#E8A849] shadow-[0_0_14px_rgba(232,168,73,0.3)]"
                    : "border-white/[0.12] bg-[#16161C] text-[#E4E4E7] hover:border-white/30 hover:bg-[#1E1E26]"
                }`}
              >
                <span className="font-mono-tech text-[11.5px] leading-none font-medium">
                  {cap.label}
                </span>
                <span className="mt-1 text-[9.5px] leading-none text-[#71717A]">
                  {copy.labels[cap.descKey] ?? ""}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
