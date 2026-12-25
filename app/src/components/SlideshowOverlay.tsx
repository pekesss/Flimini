import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronLeft,
  ChevronRight,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import ColorGradeFilter from "./ColorGradeFilter";
import { ProjectorStyle, SlideProjectorAudio } from "../projectorAudio";
import { loadAppSettings, saveAppSettings } from "../settings";
import { hasColorEdits, parsePhotoEdit, PhotoItem } from "../types";

interface SlideshowOverlayProps {
  photos: PhotoItem[];
  initialIndex: number;
  title: string;
  externalModalOpen?: boolean;
  onClose: () => void;
  onPhotoResolved?: (photoId: string, previewPath: string) => void;
}

const STYLE_OPTIONS: { id: ProjectorStyle; label: string; hint: string }[] = [
  { id: "carousel", label: "经典 135 转盘", hint: "机械快门遮光 · 咔嗒转盘声" },
  { id: "rollei", label: "禄来双镜叠化", hint: "双灯丝滑叠化 · 德系轻柔阻尼" },
  { id: "hasselblad", label: "哈苏中画幅", hint: "精密厚重片门 · 沉稳金属落位" },
];

type GatePhase = "idle" | "eject" | "drop";

export default function SlideshowOverlay({
  photos,
  initialIndex,
  title,
  externalModalOpen = false,
  onClose,
  onPhotoResolved,
}: SlideshowOverlayProps) {
  const initialSettings = useMemo(() => loadAppSettings(), []);
  const [style, setStyle] = useState<ProjectorStyle>(initialSettings.projectorStyle);
  const [muted, setMuted] = useState<boolean>(!initialSettings.projectorSound);
  const [playing, setPlaying] = useState<boolean>(false);
  const [intervalSec] = useState<number>(initialSettings.slideshowIntervalSec);
  const [osFullscreen, setOsFullscreen] = useState<boolean>(false);

  const clampedInit = Math.min(Math.max(0, initialIndex), Math.max(0, photos.length - 1));
  const [index, setIndex] = useState<number>(clampedInit);
  const [prevIndex, setPrevIndex] = useState<number | null>(null);
  const [dissolveActive, setDissolveActive] = useState<boolean>(false);
  const [gatePhase, setGatePhase] = useState<GatePhase>("idle");
  const [bootPhase, setBootPhase] = useState<"power" | "warming" | "feeding" | "ready">("power");

  const [resolvedMap, setResolvedMap] = useState<Record<string, string>>({});
  const [naturalSizes, setNaturalSizes] = useState<Record<string, { w: number; h: number }>>({});
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 960, h: 560 });
  const stageAreaRef = useRef<HTMLDivElement | null>(null);
  const requestedRef = useRef<Set<string>>(new Set());
  const lastWheelRef = useRef<number>(0);
  const feedTimersRef = useRef<number[]>([]);
  const audioRef = useRef<SlideProjectorAudio | null>(null);
  const activeTrayRef = useRef<HTMLButtonElement | null>(null);

  const current = photos[index] ?? null;
  const previous = prevIndex !== null ? photos[prevIndex] ?? null : null;
  const currentEdit = useMemo(() => parsePhotoEdit(current?.editJson), [current?.editJson]);
  const prevEdit = useMemo(() => parsePhotoEdit(previous?.editJson), [previous?.editJson]);

  const getSrc = (p: PhotoItem | null | undefined): string | null => {
    if (!p) return null;
    const path = resolvedMap[p.id] || p.previewPath || p.thumbPath;
    return path ? convertFileSrc(path) : null;
  };

  useEffect(() => {
    const audio = new SlideProjectorAudio();
    audioRef.current = audio;
    audio.setMuted(!initialSettings.projectorSound);
    audio.startFan(initialSettings.projectorStyle);

    const bootT0 = window.setTimeout(() => setBootPhase("warming"), 180);
    const bootT1 = window.setTimeout(() => setBootPhase("feeding"), 780);
    const bootT2 = window.setTimeout(() => setBootPhase("ready"), 1120);

    return () => {
      window.clearTimeout(bootT0);
      window.clearTimeout(bootT1);
      window.clearTimeout(bootT2);
      feedTimersRef.current.forEach((t) => window.clearTimeout(t));
      audio.dispose();
      audioRef.current = null;
      getCurrentWindow().setFullscreen(false).catch(() => {});
    };
  }, [initialSettings.projectorSound, initialSettings.projectorStyle]);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
    const cur = loadAppSettings();
    saveAppSettings({ ...cur, projectorSound: !muted });
  }, [muted]);

  const handleStyleChange = (nextStyle: ProjectorStyle) => {
    setStyle(nextStyle);
    const cur = loadAppSettings();
    saveAppSettings({ ...cur, projectorStyle: nextStyle });
  };

  const toggleFullscreen = useCallback(async () => {
    const win = getCurrentWindow();
    const next = !osFullscreen;
    try {
      await win.setFullscreen(next);
      setOsFullscreen(next);
    } catch {
      setOsFullscreen(false);
    }
  }, [osFullscreen]);

  const feedSlide = useCallback(
    (targetIdx: number) => {
      if (photos.length === 0) return;
      if (bootPhase !== "ready") setBootPhase("ready");
      const normalized = ((targetIdx % photos.length) + photos.length) % photos.length;
      if (normalized === index) return;

      feedTimersRef.current.forEach((t) => window.clearTimeout(t));
      feedTimersRef.current = [];

      audioRef.current?.playSlideFeed(style);

      if (style === "rollei") {
        setPrevIndex(index);
        setIndex(normalized);
        setDissolveActive(false);
        const t1 = window.setTimeout(() => setDissolveActive(true), 24);
        const t2 = window.setTimeout(() => {
          setPrevIndex(null);
          setDissolveActive(false);
        }, 760);
        feedTimersRef.current = [t1, t2];
        return;
      }

      const blackoutMs = style === "hasselblad" ? 185 : 145;
      setGatePhase("eject");
      const t1 = window.setTimeout(() => {
        setIndex(normalized);
        setGatePhase("drop");
      }, blackoutMs);
      const t2 = window.setTimeout(() => {
        setGatePhase("idle");
      }, blackoutMs + 220);
      feedTimersRef.current = [t1, t2];
    },
    [index, photos.length, style]
  );

  useEffect(() => {
    activeTrayRef.current?.scrollIntoView({
      inline: "center",
      block: "nearest",
      behavior: "smooth",
    });
  }, [index]);

  useEffect(() => {
    const indices = [
      index,
      (index + 1) % Math.max(photos.length, 1),
      (index + 2) % Math.max(photos.length, 1),
      (index - 1 + photos.length) % Math.max(photos.length, 1),
    ];
    for (const idx of indices) {
      const p = photos[idx];
      if (!p) continue;
      const readyPath = resolvedMap[p.id] || p.previewPath;
      if (readyPath) {
        const preload = new Image();
        preload.src = convertFileSrc(readyPath);
        preload.decode?.().catch(() => {});
        continue;
      }
      if (requestedRef.current.has(p.id)) continue;
      requestedRef.current.add(p.id);
      invoke<string>("get_photo_cached_path", { photoId: p.id, tier: "preview" })
        .then((path) => {
          setResolvedMap((prev) => ({ ...prev, [p.id]: path }));
          onPhotoResolved?.(p.id, path);
          const preload = new Image();
          preload.src = convertFileSrc(path);
          preload.decode?.().catch(() => {});
        })
        .catch(() => {});
    }
  }, [index, photos, resolvedMap, onPhotoResolved]);

  useEffect(() => {
    if (!playing || photos.length <= 1) return;
    const timer = window.setInterval(() => {
      feedSlide(index + 1);
    }, intervalSec * 1000);
    return () => window.clearInterval(timer);
  }, [playing, intervalSec, photos.length, index, feedSlide]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (externalModalOpen) return;
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl &&
        (targetEl.tagName === "INPUT" ||
          targetEl.tagName === "TEXTAREA" ||
          targetEl.tagName === "SELECT" ||
          targetEl.isContentEditable)
      ) {
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        if (osFullscreen) {
          toggleFullscreen();
        } else {
          onClose();
        }
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        feedSlide(index + 1);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        feedSlide(index - 1);
      } else if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMuted((m) => !m);
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [externalModalOpen, index, feedSlide, onClose, osFullscreen, toggleFullscreen]);

  const handleWheel = (e: React.WheelEvent) => {
    const now = performance.now();
    if (now - lastWheelRef.current < 180) return;
    lastWheelRef.current = now;
    if (e.deltaY > 0) feedSlide(index + 1);
    else if (e.deltaY < 0) feedSlide(index - 1);
  };

  useEffect(() => {
    const el = stageAreaRef.current;
    if (!el) return;
    const measure = () => {
      const padX = osFullscreen ? 24 : 112;
      const padY = osFullscreen ? 24 : 44;
      setStageSize({
        w: Math.max(240, el.clientWidth - padX),
        h: Math.max(180, el.clientHeight - padY),
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [osFullscreen]);

  const computeFrameBox = (photo: PhotoItem | null) => {
    if (!photo) return { gateW: 0, gateH: 0, imgW: 0, imgH: 0, isQuarter: false };
    const isQuarter = Math.abs(photo.rotation) % 180 === 90;
    const nat = naturalSizes[photo.id] ?? { w: 3, h: 2 };
    const visW0 = isQuarter ? nat.h : nat.w;
    const visH0 = isQuarter ? nat.w : nat.h;
    const scale = Math.min(stageSize.w / Math.max(1, visW0), stageSize.h / Math.max(1, visH0));
    const gateW = Math.max(80, Math.round(visW0 * scale));
    const gateH = Math.max(80, Math.round(visH0 * scale));
    return {
      gateW,
      gateH,
      imgW: isQuarter ? gateH : gateW,
      imgH: isQuarter ? gateW : gateH,
      isQuarter,
    };
  };

  const currBox = computeFrameBox(current);
  const prevBox = computeFrameBox(previous);

  const emptyGateRatio = style === "hasselblad" ? 1 : 3 / 2;
  const emptyScale = Math.min(stageSize.w / emptyGateRatio, stageSize.h);
  const emptyGateW = Math.max(160, Math.round(emptyGateRatio * emptyScale));
  const emptyGateH = Math.max(120, Math.round(emptyScale));
  const isBootEmpty = bootPhase === "power" || bootPhase === "warming";
  const displayGateW = isBootEmpty ? emptyGateW : currBox.gateW;
  const displayGateH = isBootEmpty ? emptyGateH : currBox.gateH;

  const src = getSrc(current);
  const prevSrc = getSrc(previous);
  const activeGraded = hasColorEdits(currentEdit);
  const prevGraded = hasColorEdits(prevEdit);

  const gateAnimClass =
    style === "rollei"
      ? ""
      : gatePhase === "eject"
        ? "opacity-0 -translate-y-4 scale-[0.985]"
        : "opacity-100 translate-y-0 scale-100";

  return (
    <div
      onWheel={handleWheel}
      onContextMenu={(e) => {
        e.preventDefault();
        if (osFullscreen) toggleFullscreen();
        else onClose();
      }}
      style={{
        background:
          "radial-gradient(circle at 50% 42%, #141312 0%, #09090B 58%, #040405 100%)",
      }}
      className={`fixed inset-0 z-50 flex flex-col select-none text-[#F2F0EC] ${
        osFullscreen ? "cursor-none" : ""
      }`}
    >
      {!osFullscreen && (
        <header className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#0B0B0D]/90 px-4 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-[#E8A849] shadow-[0_0_8px_#E8A849]" />
            <span className="truncate text-[13px] font-semibold text-[#F2F0EC]">{title}</span>
            <span className="rounded border border-white/[0.1] bg-white/[0.05] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#E8A849]">
              SLIDE {String(index + 1).padStart(2, "0")} / {String(photos.length).padStart(2, "0")}
            </span>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.09] bg-black/50 p-0.5">
            {STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                title={opt.hint}
                onClick={() => handleStyleChange(opt.id)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                  style === opt.id
                    ? "bg-white/[0.14] text-white shadow-sm"
                    : "text-[#8E8E93] hover:text-[#E5E5EA]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              title={playing ? "暂停自动过片 (Space)" : "自动定时过片 (Space)"}
              className={`flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11.5px] transition ${
                playing
                  ? "border-[#E8A849]/50 bg-[#E8A849]/15 text-[#E8A849]"
                  : "border-white/[0.08] bg-white/[0.04] text-[#D1D1D6] hover:bg-white/[0.09]"
              }`}
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? "自动中" : "自动过片"}
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              title={muted ? "开启幻灯机音效 (M)" : "静音 (M)"}
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-[#D1D1D6] transition hover:bg-white/[0.09]"
            >
              {muted ? <VolumeX className="h-3.5 w-3.5 text-[#8E8E93]" /> : <Volume2 className="h-3.5 w-3.5 text-[#E8A849]" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="切换纯幕布全屏 (F)"
              className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-[#D1D1D6] transition hover:bg-white/[0.09]"
            >
              {osFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              title="关闭幻灯机 (Esc)"
              className="ml-1 flex h-7 w-7 items-center justify-center rounded-full text-[#8E8E93] transition hover:bg-white/[0.1] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
      )}

      <div
        ref={stageAreaRef}
        onClick={() => feedSlide(index + 1)}
        className="relative flex flex-1 items-center justify-center overflow-hidden px-12 py-5"
      >
        <div
          style={{
            width: displayGateW || undefined,
            height: displayGateH || undefined,
            boxShadow:
              style === "hasselblad"
                ? "0 0 90px 14px rgba(255, 236, 200, 0.085), 0 24px 64px rgba(0,0,0,0.85)"
                : "0 0 80px 12px rgba(255, 224, 175, 0.075), 0 22px 60px rgba(0,0,0,0.8)",
          }}
          className="relative flex shrink-0 items-center justify-center overflow-hidden rounded-[6px] bg-black ring-1 ring-white/[0.08]"
        >
          {(bootPhase === "power" || bootPhase === "warming") && (
            <div
              style={{
                background:
                  "radial-gradient(ellipse at 50% 50%, rgba(255,244,218,0.92) 0%, rgba(255,214,145,0.68) 52%, rgba(168,108,42,0.32) 100%)",
                opacity: bootPhase === "warming" ? 1 : 0,
                transition: "opacity 420ms cubic-bezier(0.22, 1, 0.36, 1)",
                willChange: "opacity",
              }}
              className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2"
            >
              <span className="font-mono text-[11px] tracking-[0.26em] text-[#3A2812]/75 uppercase">
                150W HALOGEN · LOADING SLIDE 01
              </span>
            </div>
          )}

          {activeGraded && !src?.includes("rendered_thumb") && (
            <ColorGradeFilter id="projector-grade-curr" edit={currentEdit} />
          )}
          {prevGraded && !prevSrc?.includes("rendered_thumb") && (
            <ColorGradeFilter id="projector-grade-prev" edit={prevEdit} />
          )}

          {style === "rollei" && prevSrc && previous && (
            <img
              key={`prev-${previous.id}`}
              src={prevSrc}
              alt=""
              draggable={false}
              style={{
                width: prevBox.imgW || undefined,
                height: prevBox.imgH || undefined,
                maxWidth: "none",
                maxHeight: "none",
                transform: `rotate(${previous.rotation}deg)`,
                filter: prevGraded ? "url(#projector-grade-prev)" : undefined,
                opacity: dissolveActive ? 0 : 1,
                transition: "opacity 720ms ease-in-out",
              }}
              className="pointer-events-none absolute object-contain"
            />
          )}

          {src && current && (
            <img
              key={`curr-${current.id}`}
              src={src}
              alt=""
              draggable={false}
              onLoad={(e) => {
                const el = e.currentTarget;
                if (el.naturalWidth > 0 && el.naturalHeight > 0) {
                  setNaturalSizes((prev) => {
                    const existing = prev[current.id];
                    if (
                      existing &&
                      existing.w === el.naturalWidth &&
                      existing.h === el.naturalHeight
                    ) {
                      return prev;
                    }
                    return {
                      ...prev,
                      [current.id]: { w: el.naturalWidth, h: el.naturalHeight },
                    };
                  });
                }
              }}
              style={{
                width: currBox.imgW || undefined,
                height: currBox.imgH || undefined,
                maxWidth: "none",
                maxHeight: "none",
                transform: `translate3d(0, ${
                  bootPhase === "power" || bootPhase === "warming" ? "-22px" : "0px"
                }, 0) rotate(${current.rotation}deg)`,
                filter: activeGraded ? "url(#projector-grade-curr)" : undefined,
                opacity:
                  bootPhase === "power" || bootPhase === "warming"
                    ? 0
                    : style === "rollei" && prevSrc
                      ? dissolveActive
                        ? 1
                        : 0
                      : undefined,
                transition:
                  style === "rollei"
                    ? "opacity 620ms cubic-bezier(0.22, 1, 0.36, 1)"
                    : "opacity 160ms cubic-bezier(0.22, 1, 0.36, 1), transform 190ms cubic-bezier(0.22, 1, 0.36, 1)",
                willChange: "transform, opacity",
              }}
              className={`object-contain ${gateAnimClass}`}
            />
          )}

          <div
            style={{
              background:
                "radial-gradient(ellipse at center, transparent 62%, rgba(0,0,0,0.34) 100%)",
            }}
            className="pointer-events-none absolute inset-0 rounded-[6px]"
          />
        </div>

        {!osFullscreen && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                feedSlide(index - 1);
              }}
              title="退回上一张 (←)"
              className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/[0.08] bg-black/50 text-[#D1D1D6] backdrop-blur-md transition hover:bg-white/[0.14] hover:text-white"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                feedSlide(index + 1);
              }}
              title="送入下一张 (→)"
              className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/[0.08] bg-black/50 text-[#D1D1D6] backdrop-blur-md transition hover:bg-white/[0.14] hover:text-white"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>

      {!osFullscreen && (
        <div className="relative flex shrink-0 flex-col border-t border-white/[0.08] bg-[#0E0E11]/95 px-4 pt-3 pb-3">
          <div className="pointer-events-none mb-2 flex items-center justify-center gap-1.5 text-[11px] tracking-[0.14em] text-[#8E8E93] uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-[#E8A849]" />
            片门过片槽 · 点击任意幻灯片送入片门
          </div>

          <div className="flex items-end gap-3 overflow-x-auto px-4 pt-4 pb-1.5">
            {photos.map((p, idx) => {
              const isCurrent = idx === index;
              const thumbSrc = p.thumbPath ? convertFileSrc(p.thumbPath) : null;
              return (
                <button
                  key={p.id}
                  ref={isCurrent ? activeTrayRef : null}
                  type="button"
                  onClick={() => feedSlide(idx)}
                  className={`group relative flex h-[84px] w-[80px] shrink-0 flex-col items-center justify-between rounded-[5px] border px-2 py-1.5 transition-all duration-300 ease-out ${
                    isCurrent && (bootPhase === "feeding" || bootPhase === "ready")
                      ? "-translate-y-2.5 scale-[1.05] border-[#E8A849] bg-[#EFECE3] shadow-[0_12px_26px_rgba(232,168,73,0.26)]"
                      : "border-[#C8C3B6]/40 bg-[#DFDBD0]/90 opacity-75 hover:-translate-y-1 hover:opacity-100"
                  }`}
                >
                  <div className="flex w-full items-center justify-between font-mono text-[8.5px] leading-none font-semibold text-[#5A564D]">
                    <span>{String(p.frameIndex).padStart(2, "0")}</span>
                    <span>{style === "hasselblad" ? "6×6" : "35"}</span>
                  </div>
                  <div className="relative my-0.5 flex h-[48px] w-[48px] items-center justify-center overflow-hidden rounded-[2px] bg-[#0B0B0D] ring-1 ring-black/25">
                    {thumbSrc && (
                      <img
                        src={thumbSrc}
                        alt=""
                        loading="lazy"
                        style={{ transform: `rotate(${p.rotation}deg)` }}
                        className="h-full w-full object-contain"
                      />
                    )}
                  </div>
                  <div className="h-[3px] w-6 rounded-full bg-[#B8B2A4]/70" />
                  {isCurrent && (
                    <span className="pointer-events-none absolute -bottom-2.5 left-1/2 h-1 w-8 -translate-x-1/2 rounded-full bg-[#E8A849] shadow-[0_0_8px_#E8A849]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
