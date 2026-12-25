import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import {
  Check,
  Flag,
  Maximize2,
  Pause,
  Play,
  Power,
  RotateCcw,
  RotateCw,
  Scissors,
  Sun,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import ColorGradeFilter from "./ColorGradeFilter";
import { LightTableAudio } from "../lightTableAudio";
import {
  FILM_REBATE_PREVIEW_PRESETS,
  FilmFormat,
  FilmRebateSpec,
  formatFrameRebateLabels,
  resolveFilmRebateSpec,
} from "../data/filmRebates";
import { hasColorEdits, parsePhotoEdit, PhotoItem, RollSummary } from "../types";

export interface LightTableModalProps {
  roll: RollSummary;
  photos: PhotoItem[];
  initialPhotoIds?: string[];
  externalModalOpen?: boolean;
  onClose: () => void;
  onTogglePick?: (photo: PhotoItem) => void;
  onOpenSingle?: (photo: PhotoItem) => void;
}

type StageMode = "cut" | "table";
type BrightnessLevel = 1 | 2 | 3;

const BRIGHTNESS_LEVELS: Record<
  BrightnessLevel,
  {
    code: string;
    label: string;
    surfaceBg: string;
    glowShadow: string;
    imageFilter: string;
    sprocketBg: string;
  }
> = {
  1: {
    code: "I",
    label: "柔和",
    surfaceBg: "#D4D0C8",
    glowShadow: "0 0 42px rgba(212,208,200,0.22), inset 0 0 36px rgba(255,250,240,0.4)",
    imageFilter: "brightness(0.84) contrast(1.01)",
    sprocketBg: "#E5E1D8",
  },
  2: {
    code: "II",
    label: "标准",
    surfaceBg: "#F4F4F0",
    glowShadow: "0 0 68px rgba(244,244,240,0.34), inset 0 0 48px rgba(255,255,252,0.7)",
    imageFilter: "brightness(1.0) contrast(1.0)",
    sprocketBg: "#FAFAF6",
  },
  3: {
    code: "III",
    label: "明亮",
    surfaceBg: "#FFFFFF",
    glowShadow: "0 0 96px rgba(255,255,255,0.48), inset 0 0 56px rgba(255,255,255,0.92)",
    imageFilter: "brightness(1.08) contrast(1.04)",
    sprocketBg: "#FFFFFF",
  },
};

function detectDefaultFormat(roll: RollSummary): FilmFormat {
  const hay = `${roll.filmStock} ${roll.camera} ${roll.title}`.toLowerCase();
  if (/(120|6x6|6×6|6x7|6×7|6x4\.5|645|hasselblad|rollei|mamiya|pentax 67|makina|bronica)/.test(hay)) {
    return "120";
  }
  return "135";
}

const FILM_135_STRIP_H_MM = 35.0;
const FILM_135_FRAME_W_MM = 36.0;
const FILM_135_FRAME_H_MM = 24.0;
const FILM_135_SEPTUM_MM = 2.0;
const FILM_135_CELL_W_MM = FILM_135_FRAME_W_MM + FILM_135_SEPTUM_MM; // 38.0mm = 8 × 4.75mm
const FILM_135_BAND_H_MM = 5.5;
const FILM_135_PERF_W_MM = 1.98;
const FILM_135_PERF_H_MM = 2.8;
const FILM_135_PERF_PITCH_MM = 4.75;
const FILM_135_PERF_EDGE_MM = 1.15;

const FILM_120_STRIP_H_MM = 61.5;
const FILM_120_FRAME_W_MM = 56.0;
const FILM_120_FRAME_H_MM = 56.0;
const FILM_120_CELL_W_MM = 60.0;
const FILM_120_BAND_H_MM = (FILM_120_STRIP_H_MM - FILM_120_FRAME_H_MM) / 2; // 2.75mm

const BRIDGE_LOUPE_SIZE = 284;
const BRIDGE_LOUPE_OUTER_PATH =
  "M 1,1 C 14,5 28,5 46,4 Q 142,-1 246,5 C 266,6 277,12 279,28 Q 285,142 279,256 C 277,272 269,278 252,279 Q 142,285 32,279 C 16,278 7,270 5,252 Q -1,142 4,46 C 5,28 5,14 1,1 Z";
const BRIDGE_LOUPE_INNER_PATH =
  "M 42,10 Q 142,5 242,10 C 262,11 273,22 274,42 Q 279,142 274,242 C 273,262 262,273 242,274 Q 142,279 42,274 C 22,273 11,262 10,242 Q 5,142 10,42 C 11,22 22,11 42,10 Z";
const LOUPE_ZOOM_STEPS = [2.5, 4, 6, 8];

interface ActiveTableLoupe {
  photo: PhotoItem;
  src: string;
  rect: { left: number; top: number; width: number; height: number };
  initClientX: number;
  initClientY: number;
  isPortraitScan: boolean;
}

function FilmFrameStrip({
  photo,
  format,
  rebateSpec,
  compact = false,
  illuminated = true,
  brightnessFilter,
  sprocketColor,
  onImagePointerDown,
  onTogglePick,
  onOpenSingle,
  onHoverChange,
  className = "",
}: {
  photo: PhotoItem;
  format: FilmFormat;
  rebateSpec: FilmRebateSpec;
  compact?: boolean;
  illuminated?: boolean;
  brightnessFilter?: string;
  sprocketColor?: string;
  onImagePointerDown?: (e: React.PointerEvent<HTMLDivElement>, photo: PhotoItem, src: string) => void;
  onTogglePick?: (photo: PhotoItem) => void;
  onOpenSingle?: (photo: PhotoItem) => void;
  onHoverChange?: (photo: PhotoItem | null) => void;
  className?: string;
}) {
  const src = photo.previewPath
    ? convertFileSrc(photo.previewPath)
    : photo.thumbPath
    ? convertFileSrc(photo.thumbPath)
    : null;
  const edit = parsePhotoEdit(photo.editJson);
  const usingRenderedThumbFallback =
    !photo.previewPath && Boolean(src && src.includes("rendered_thumb"));
  const graded = hasColorEdits(edit) && !usingRenderedThumbFallback;
  const filterId = `lt-grade-${compact ? "c" : "m"}-${photo.id}`;
  const frameLabels = formatFrameRebateLabels(rebateSpec, photo.frameIndex);
  const isPicked = photo.pickStatus === "picked";
  const [isPortraitScan, setIsPortraitScan] = useState(false);

  const rebateTextColor = rebateSpec.textColorHex;
  const rebateTextOpacity = illuminated ? rebateSpec.textOpacity : rebateSpec.textOpacity * 0.28;
  const rebateFontWeight = rebateSpec.fontWeight === "bold" ? 700 : 600;

  const combinedImgFilter = [
    graded ? `url(#${filterId})` : "",
    illuminated ? brightnessFilter ?? "" : "brightness(0.18) saturate(0.45)",
  ]
    .filter(Boolean)
    .join(" ");

  const holeBg = illuminated ? sprocketColor ?? "#F4F4F0" : "#18181D";

  const renderOverlayControls = () =>
    compact && illuminated ? (
      <div className="pointer-events-none absolute inset-x-1.5 top-1.5 z-10 flex items-center justify-between opacity-0 transition-opacity duration-150 group-hover/frame:opacity-100">
        {onTogglePick ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePick(photo);
            }}
            title={isPicked ? "取消精选 (P)" : "标记精选 (P)"}
            className={`pointer-events-auto flex h-6 items-center gap-1 rounded-md px-1.5 text-[10px] font-medium shadow-md transition ${
              isPicked
                ? "bg-[#30D158] text-[#0B0B0D]"
                : "bg-black/75 text-white/90 hover:bg-black/90"
            }`}
          >
            <Flag className="h-3 w-3" />
            {isPicked ? "精选" : ""}
          </button>
        ) : (
          <span />
        )}
        {onOpenSingle && (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              onOpenSingle(photo);
            }}
            title="进入单图精修（双击底片）"
            className="pointer-events-auto flex h-6 w-6 items-center justify-center rounded-md bg-black/75 text-white/90 shadow-md transition hover:bg-black/90"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
        )}
      </div>
    ) : null;

  const renderPersistentPickBadge = () =>
    compact && isPicked ? (
      <span
        className={`pointer-events-none absolute right-1.5 bottom-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full bg-[#30D158] text-[#0B0B0D] shadow transition-opacity duration-300 ${
          illuminated ? "opacity-100" : "opacity-35"
        }`}
      >
        <Check className="h-2.5 w-2.5" strokeWidth={3} />
      </span>
    ) : null;

  if (format === "120") {
    const frameTopPct = (FILM_120_BAND_H_MM / FILM_120_STRIP_H_MM) * 100;
    const frameHeightPct = (FILM_120_FRAME_H_MM / FILM_120_STRIP_H_MM) * 100;
    const frameWidthPct = (FILM_120_FRAME_W_MM / FILM_120_CELL_W_MM) * 100;
    const frameLeftPct = ((FILM_120_CELL_W_MM - FILM_120_FRAME_W_MM) / 2 / FILM_120_CELL_W_MM) * 100;

    return (
      <div
        onMouseEnter={() => onHoverChange?.(photo)}
        onMouseLeave={() => onHoverChange?.(null)}
        onDoubleClick={() => {
          if (compact && illuminated) onOpenSingle?.(photo);
        }}
        style={{
          aspectRatio: `${FILM_120_CELL_W_MM} / ${FILM_120_STRIP_H_MM}`,
          backgroundColor: rebateSpec.rebateBgHex,
        }}
        className={`group/frame relative w-full overflow-hidden rounded-[2px] border transition-all duration-500 ${
          illuminated
            ? "border-black/25 shadow-[0_6px_18px_rgba(0,0,0,0.32)]"
            : "border-white/[0.08] shadow-xl"
        } ${className}`}
      >
        {!rebateSpec.blankRebate && rebateSpec.topText && (
          <div
            style={{
              top: "1.1%",
              left: `${frameLeftPct}%`,
              right: `${frameLeftPct}%`,
              color: rebateTextColor,
              opacity: rebateTextOpacity,
              fontWeight: rebateFontWeight,
              fontFamily: "FliminiMono, monospace",
            }}
            className={`pointer-events-none absolute flex items-center justify-between tracking-[0.14em] uppercase leading-none transition-opacity duration-500 ${
              compact ? "text-[6.5px]" : "text-[9px]"
            }`}
          >
            <span className="truncate">{rebateSpec.topText}</span>
            {frameLabels.secondary && <span className="shrink-0 opacity-85">{frameLabels.secondary}</span>}
          </div>
        )}

        <div
          onPointerDown={(e) => {
            if (src && onImagePointerDown) onImagePointerDown(e, photo, src);
          }}
          style={{
            top: `${frameTopPct}%`,
            left: `${frameLeftPct}%`,
            width: `${frameWidthPct}%`,
            height: `${frameHeightPct}%`,
          }}
          className={`absolute overflow-hidden bg-[#08080A] ${
            compact && illuminated ? "cursor-zoom-in" : ""
          }`}
        >
          {graded && <ColorGradeFilter id={filterId} edit={edit} />}
          {src ? (
            <img
              src={src}
              alt={photo.fileName}
              draggable={false}
              style={{
                filter: combinedImgFilter || undefined,
              }}
              className="h-full w-full object-cover transition-[filter] duration-500"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center font-mono text-[11px] text-white/35">
              #{photo.frameIndex}
            </div>
          )}
          {renderOverlayControls()}
          {renderPersistentPickBadge()}
        </div>

        {!rebateSpec.blankRebate && frameLabels.primary && (
          <div
            style={{
              bottom: "1.1%",
              left: `${frameLeftPct}%`,
              right: `${frameLeftPct}%`,
              color: rebateTextColor,
              opacity: rebateTextOpacity,
              fontWeight: rebateFontWeight,
              fontFamily: "FliminiMono, monospace",
            }}
            className={`pointer-events-none absolute flex items-center justify-between tracking-[0.14em] uppercase leading-none transition-opacity duration-500 ${
              compact ? "text-[6px]" : "text-[8.5px]"
            }`}
          >
            <span>{frameLabels.primary}</span>
            <span>{frameLabels.secondary}</span>
          </div>
        )}
      </div>
    );
  }

  const holeW = (FILM_135_PERF_W_MM / FILM_135_CELL_W_MM) * 100;
  const holeH = (FILM_135_PERF_H_MM / FILM_135_STRIP_H_MM) * 100;
  const holeEdge = (FILM_135_PERF_EDGE_MM / FILM_135_STRIP_H_MM) * 100;
  const frameTopPct = (FILM_135_BAND_H_MM / FILM_135_STRIP_H_MM) * 100;
  const frameHeightPct = (FILM_135_FRAME_H_MM / FILM_135_STRIP_H_MM) * 100;
  const frameWidthPct = (FILM_135_FRAME_W_MM / FILM_135_CELL_W_MM) * 100;
  const frameLeftPct = ((FILM_135_SEPTUM_MM * 0.5) / FILM_135_CELL_W_MM) * 100;
  const topTextPct =
    ((FILM_135_PERF_EDGE_MM + FILM_135_PERF_H_MM + 0.18) / FILM_135_STRIP_H_MM) * 100;
  const botTextPct =
    ((FILM_135_BAND_H_MM + FILM_135_FRAME_H_MM + 0.18) / FILM_135_STRIP_H_MM) * 100;

  // ISO 1007: 38.0mm single frame = exactly 8 perforations spaced at 4.75mm
  const holeCentersMm = Array.from(
    { length: 8 },
    (_, i) => FILM_135_PERF_PITCH_MM * 0.5 + i * FILM_135_PERF_PITCH_MM
  );

  return (
    <div
      onMouseEnter={() => onHoverChange?.(photo)}
      onMouseLeave={() => onHoverChange?.(null)}
      onDoubleClick={() => {
        if (compact && illuminated) onOpenSingle?.(photo);
      }}
      style={{
        aspectRatio: `${FILM_135_CELL_W_MM} / ${FILM_135_STRIP_H_MM}`,
        backgroundColor: rebateSpec.rebateBgHex,
      }}
      className={`group/frame relative w-full overflow-hidden rounded-[1.5px] border transition-all duration-500 ${
        illuminated
          ? "border-black/25 shadow-[0_6px_18px_rgba(0,0,0,0.32)]"
          : "border-white/[0.08] shadow-xl"
      } ${className}`}
    >
      {/* 日本原厂富士 Superia X-Tra 400 上边缘红实线 + 绿短虚线 */}
      {rebateSpec.stripePreset === "fuji_superia_400" && (
        <div
          style={{ top: "1.1%", opacity: illuminated ? 0.92 : 0.25 }}
          className="pointer-events-none absolute inset-x-0 flex flex-col gap-[1px] transition-opacity duration-500"
        >
          <span className="h-[1.5px] w-full bg-[#C93B30]" />
          <span
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, #34A853 0px, #34A853 6px, transparent 6px, transparent 11px)",
            }}
            className="h-[1.2px] w-full"
          />
        </div>
      )}

      {holeCentersMm.map((cxMm, i) => {
        const leftPct = ((cxMm - FILM_135_PERF_W_MM * 0.5) / FILM_135_CELL_W_MM) * 100;
        return (
          <span key={i}>
            <span
              style={{
                position: "absolute",
                top: `${holeEdge}%`,
                left: `${leftPct}%`,
                width: `${holeW}%`,
                height: `${holeH}%`,
                borderRadius: "18%",
                backgroundColor: holeBg,
              }}
              className="pointer-events-none shadow-[inset_0_0.5px_1.5px_rgba(0,0,0,0.45)] transition-colors duration-500"
            />
            <span
              style={{
                position: "absolute",
                bottom: `${holeEdge}%`,
                left: `${leftPct}%`,
                width: `${holeW}%`,
                height: `${holeH}%`,
                borderRadius: "18%",
                backgroundColor: holeBg,
              }}
              className="pointer-events-none shadow-[inset_0_0.5px_1.5px_rgba(0,0,0,0.45)] transition-colors duration-500"
            />
          </span>
        );
      })}

      {!rebateSpec.blankRebate && rebateSpec.topText && (
        <div
          style={{
            top: `${topTextPct - 0.6}%`,
            left: `${frameLeftPct}%`,
            width: `${frameWidthPct}%`,
            color: rebateTextColor,
            opacity: rebateTextOpacity,
            fontWeight: rebateFontWeight,
            fontFamily: "FliminiMono, monospace",
          }}
          className={`pointer-events-none absolute flex items-center justify-between tracking-[0.12em] uppercase leading-none transition-opacity duration-500 ${
            compact ? "text-[6.5px]" : "text-[9px]"
          }`}
        >
          <span className="truncate">{rebateSpec.topText}</span>
          {rebateSpec.emulsionCode && (
            <span className="shrink-0 opacity-85">{rebateSpec.emulsionCode}</span>
          )}
        </div>
      )}

      <div
        onPointerDown={(e) => {
          if (src && onImagePointerDown) onImagePointerDown(e, photo, src);
        }}
        style={{
          top: `${frameTopPct}%`,
          left: `${frameLeftPct}%`,
          width: `${frameWidthPct}%`,
          height: `${frameHeightPct}%`,
        }}
        className={`absolute overflow-hidden bg-[#08080A] ${
          compact && illuminated ? "cursor-zoom-in" : ""
        }`}
      >
        {graded && <ColorGradeFilter id={filterId} edit={edit} />}
        {src ? (
          <img
            src={src}
            alt={photo.fileName}
            draggable={false}
            onLoad={(e) => {
              const img = e.currentTarget;
              setIsPortraitScan(img.naturalHeight > img.naturalWidth * 1.05);
            }}
            style={
              isPortraitScan
                ? {
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: "66.6667%",
                    height: "150%",
                    maxWidth: "none",
                    maxHeight: "none",
                    transform: "translate(-50%, -50%) rotate(-90deg)",
                    filter: combinedImgFilter || undefined,
                  }
                : {
                    filter: combinedImgFilter || undefined,
                  }
            }
            className={
              isPortraitScan
                ? "object-cover transition-[filter] duration-500"
                : "h-full w-full object-cover transition-[filter] duration-500"
            }
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-mono text-[11px] text-white/35">
            #{photo.frameIndex}
          </div>
        )}
        {renderOverlayControls()}
        {renderPersistentPickBadge()}
      </div>

      {!rebateSpec.blankRebate && (frameLabels.primary || frameLabels.secondary) && (
        <div
          style={{
            top: `${botTextPct - 0.3}%`,
            left: `${frameLeftPct}%`,
            width: `${frameWidthPct}%`,
            color: rebateTextColor,
            opacity: rebateTextOpacity,
            fontWeight: rebateFontWeight,
            fontFamily: "FliminiMono, monospace",
          }}
          className={`pointer-events-none absolute flex items-center justify-between tracking-[0.1em] uppercase leading-none transition-opacity duration-500 ${
            compact ? "text-[6.5px]" : "text-[9px]"
          }`}
        >
          <span>{frameLabels.primary}</span>
          <span>{frameLabels.secondary}</span>
        </div>
      )}

      {/* 日本原厂富士 C200（1 绿实线 + 2 红虚线）与 Superia 400（1 红实线 + 1 绿短虚线）下边缘标志边线 */}
      {rebateSpec.stripePreset === "fuji_c200" && (
        <div
          style={{ bottom: "0.7%", opacity: illuminated ? 0.92 : 0.25 }}
          className="pointer-events-none absolute inset-x-0 flex flex-col gap-[0.8px] transition-opacity duration-500"
        >
          <span className="h-[1.3px] w-full bg-[#34A853]" />
          <span
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, #D9453A 0px, #D9453A 7px, transparent 7px, transparent 11px)",
            }}
            className="h-[1px] w-full"
          />
          <span
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, #D9453A 0px, #D9453A 7px, transparent 7px, transparent 11px)",
            }}
            className="h-[1px] w-full"
          />
        </div>
      )}

      {rebateSpec.stripePreset === "fuji_superia_400" && (
        <div
          style={{ bottom: "0.7%", opacity: illuminated ? 0.92 : 0.25 }}
          className="pointer-events-none absolute inset-x-0 flex flex-col gap-[1px] transition-opacity duration-500"
        >
          <span className="h-[1.5px] w-full bg-[#C93B30]" />
          <span
            style={{
              backgroundImage:
                "repeating-linear-gradient(90deg, #34A853 0px, #34A853 6px, transparent 6px, transparent 11px)",
            }}
            className="h-[1.2px] w-full"
          />
        </div>
      )}

      {/* 真实 ISO 1007 DX / Keykode 光学条码：严格位于下排齿孔外侧的最底边缘 */}
      {(rebateSpec.hasDxBarcode || rebateSpec.hasKeykodeBar) &&
        rebateSpec.stripePreset === "none" && (
          <div
            style={{
              bottom: "0.6%",
              left: `${frameLeftPct}%`,
              width: `${frameWidthPct}%`,
              color: rebateTextColor,
              opacity: illuminated ? rebateSpec.textOpacity * 0.72 : 0.16,
            }}
            className="pointer-events-none absolute flex items-center justify-between transition-opacity duration-500"
            aria-hidden="true"
          >
            {[0, 1].map((seg) => (
              <span key={seg} className="flex items-center gap-[1.5px]">
                <span className={`inline-block bg-current ${compact ? "h-[2px] w-[5px]" : "h-[2.6px] w-[7px]"}`} />
                <span className={`inline-block bg-current ${compact ? "h-[2px] w-[1.5px]" : "h-[2.6px] w-[2px]"}`} />
                <span className={`inline-block bg-current ${compact ? "h-[2px] w-[3px]" : "h-[2.6px] w-[4px]"}`} />
                <span className={`inline-block bg-current ${compact ? "h-[2px] w-[1.5px]" : "h-[2.6px] w-[2px]"}`} />
                <span className={`inline-block bg-current ${compact ? "h-[2px] w-[4px]" : "h-[2.6px] w-[5.5px]"}`} />
                <span className={`inline-block bg-current ${compact ? "h-[2px] w-[2px]" : "h-[2.6px] w-[2.5px]"}`} />
                <span className={`inline-block bg-current ${compact ? "h-[2px] w-[3.5px]" : "h-[2.6px] w-[4.5px]"}`} />
              </span>
            ))}
          </div>
        )}
    </div>
  );
}

export default function LightTableModal({
  roll,
  photos: allRollPhotos,
  initialPhotoIds,
  externalModalOpen = false,
  onClose,
  onTogglePick,
  onOpenSingle,
}: LightTableModalProps) {
  const [sessionPhotoIds] = useState<string[]>(() =>
    initialPhotoIds && initialPhotoIds.length > 0
      ? initialPhotoIds
      : allRollPhotos.map((p) => p.id)
  );
  const photos = useMemo(() => {
    const map = new Map(allRollPhotos.map((p) => [p.id, p]));
    return sessionPhotoIds
      .map((id) => map.get(id))
      .filter((p): p is PhotoItem => Boolean(p));
  }, [allRollPhotos, sessionPhotoIds]);
  const [format, setFormat] = useState<FilmFormat>(() => detectDefaultFormat(roll));
  const [previewFilmStock, setPreviewFilmStock] = useState<string>("");
  const [stageMode, setStageMode] = useState<StageMode>("cut");
  const [muted, setMuted] = useState(false);

  const [cutIndex, setCutIndex] = useState(0);
  const [bladeDown, setBladeDown] = useState(false);
  const [cutterAtBottom, setCutterAtBottom] = useState(false);
  const [cutPhase, setCutPhase] = useState<"idle" | "separated" | "stowing">("idle");
  const [stageRotation, setStageRotation] = useState(0);
  const [autoCutting, setAutoCutting] = useState(false);
  const [onTableIds, setOnTableIds] = useState<string[]>([]);
  const [lightOn, setLightOn] = useState(false);
  const [brightnessLevel, setBrightnessLevel] = useState<BrightnessLevel>(2);
  const [activeLoupe, setActiveLoupe] = useState<ActiveTableLoupe | null>(null);
  const [loupeZoom, setLoupeZoom] = useState<number>(4);

  const cuttingLockRef = useRef(false);
  const cutTimersRef = useRef<number[]>([]);
  const hoveredPhotoIdRef = useRef<string | null>(null);
  const audioRef = useRef<LightTableAudio | null>(null);

  const loupeRootRef = useRef<HTMLDivElement | null>(null);
  const loupeFrameSvgRef = useRef<SVGSVGElement | null>(null);
  const loupeImgWrapRef = useRef<HTMLDivElement | null>(null);
  const loupeBadgeRef = useRef<HTMLSpanElement | null>(null);
  const loupePointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const loupeRafRef = useRef<number | null>(null);
  const loupeZoomRef = useRef<number>(4);
  loupeZoomRef.current = loupeZoom;

  if (!audioRef.current) {
    audioRef.current = new LightTableAudio();
  }

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  const rebateSpec = useMemo(
    () => resolveFilmRebateSpec(previewFilmStock || roll.filmStock, format),
    [previewFilmStock, roll.filmStock, format]
  );

  const cutPhotos = useMemo(() => photos.slice(0, cutIndex), [photos, cutIndex]);
  const currentPhoto = photos[cutIndex] ?? null;
  const nextPhoto = photos[cutIndex + 1] ?? null;
  const nextPhoto2 = photos[cutIndex + 2] ?? null;
  const nextPhoto3 = photos[cutIndex + 3] ?? null;
  const remainingCount = Math.max(0, photos.length - cutIndex);
  const allCut = cutIndex >= photos.length && photos.length > 0;

  const clearTimers = useCallback(() => {
    for (const id of cutTimersRef.current) window.clearTimeout(id);
    cutTimersRef.current = [];
  }, []);

  const stopAutoCutSafely = useCallback(() => {
    clearTimers();
    cuttingLockRef.current = false;
    setAutoCutting(false);
    setBladeDown(false);
    setCutPhase((prev) => {
      if (prev === "stowing") {
        setCutIndex((idx) => Math.min(photos.length, idx + 1));
        setStageRotation(0);
        return "idle";
      }
      return prev;
    });
  }, [clearTimers, photos.length]);

  useEffect(() => {
    return () => clearTimers();
  }, [clearTimers]);

  const stowCurrentCut = useCallback(() => {
    if (cuttingLockRef.current || cutPhase !== "separated") return;
    cuttingLockRef.current = true;
    setCutPhase("stowing");
    audioRef.current?.playTrayDrop();

    const t = window.setTimeout(() => {
      const nextIdx = cutIndex + 1;
      setCutIndex(nextIdx);
      setCutPhase("idle");
      setStageRotation(0);
      cuttingLockRef.current = false;
      if (nextIdx < photos.length) {
        audioRef.current?.playFilmAdvance();
      } else {
        setAutoCutting(false);
      }
    }, 210);

    cutTimersRef.current.push(t);
  }, [cutIndex, cutPhase, photos.length]);

  const performOneCut = useCallback(
    (autoStow = false) => {
      if (cuttingLockRef.current || cutIndex >= photos.length) return;
      if (cutPhase === "separated") {
        stowCurrentCut();
        return;
      }
      cuttingLockRef.current = true;
      setBladeDown(true);
      setCutterAtBottom((prev) => !prev);
      audioRef.current?.playGuillotineCut();

      const t1 = window.setTimeout(() => {
        setCutPhase("separated");
      }, 115);

      const t2 = window.setTimeout(() => {
        setBladeDown(false);
        if (!autoStow) {
          cuttingLockRef.current = false;
        }
      }, 190);

      cutTimersRef.current.push(t1, t2);

      if (autoStow) {
        const t3 = window.setTimeout(() => {
          setCutPhase("stowing");
          audioRef.current?.playTrayDrop();
        }, 640);

        const t4 = window.setTimeout(() => {
          const nextIdx = cutIndex + 1;
          setCutIndex(nextIdx);
          setCutPhase("idle");
          setStageRotation(0);
          cuttingLockRef.current = false;
          if (nextIdx < photos.length) {
            audioRef.current?.playFilmAdvance();
          } else {
            setAutoCutting(false);
          }
        }, 860);

        cutTimersRef.current.push(t3, t4);
      }
    },
    [cutIndex, cutPhase, photos.length, stowCurrentCut]
  );

  useEffect(() => {
    if (stageMode !== "cut") {
      stopAutoCutSafely();
    }
  }, [stageMode, stopAutoCutSafely]);

  useEffect(() => {
    if (!autoCutting || stageMode !== "cut") return;
    if (cutIndex >= photos.length) {
      setAutoCutting(false);
      return;
    }
    const id = window.setTimeout(() => {
      if (cutPhase === "separated") {
        stowCurrentCut();
      } else {
        performOneCut(true);
      }
    }, cutIndex === 0 ? 180 : 680);
    return () => window.clearTimeout(id);
  }, [autoCutting, stageMode, cutIndex, cutPhase, photos.length, performOneCut, stowCurrentCut]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (externalModalOpen) return;
      const targetEl = e.target as HTMLElement | null;
      const isFormEl =
        targetEl &&
        (targetEl.tagName === "INPUT" ||
          targetEl.tagName === "TEXTAREA" ||
          targetEl.tagName === "SELECT" ||
          targetEl.isContentEditable);

      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (isFormEl) {
          targetEl.blur();
          return;
        }
        stopAutoCutSafely();
        onClose();
        return;
      }
      if (isFormEl) return;
      if (stageMode === "cut" && !allCut) {
        if (e.code === "Space") {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) performOneCut(false);
          return;
        }
        if ((e.key === "Enter" || e.key === "ArrowRight") && cutPhase === "separated") {
          e.preventDefault();
          e.stopPropagation();
          stowCurrentCut();
          return;
        }
        if (cutPhase === "separated" && (e.key === "[" || e.key === "q" || e.key === "Q")) {
          e.preventDefault();
          e.stopPropagation();
          setStageRotation((r) => r - 90);
          return;
        }
        if (cutPhase === "separated" && (e.key === "]" || e.key === "e" || e.key === "E" || e.key === "r" || e.key === "R")) {
          e.preventDefault();
          e.stopPropagation();
          setStageRotation((r) => r + 90);
          return;
        }
      }
      if (stageMode === "table" && lightOn && (e.key === "p" || e.key === "P")) {
        const hoveredId = hoveredPhotoIdRef.current;
        const target = hoveredId ? photos.find((p) => p.id === hoveredId) ?? null : null;
        if (target && onTogglePick) {
          e.preventDefault();
          e.stopPropagation();
          onTogglePick(target);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    externalModalOpen,
    stageMode,
    allCut,
    cutPhase,
    lightOn,
    photos,
    performOneCut,
    stowCurrentCut,
    stopAutoCutSafely,
    onTogglePick,
    onClose,
  ]);

  const applyLoupeDomPosition = useCallback(
    (clientX: number, clientY: number, rect: ActiveTableLoupe["rect"], zoom: number) => {
      const root = loupeRootRef.current;
      const imgWrap = loupeImgWrapRef.current;
      if (!root || !imgWrap) return;

      const clampedX = Math.min(rect.left + rect.width, Math.max(rect.left, clientX));
      const clampedY = Math.min(rect.top + rect.height, Math.max(rect.top, clientY));
      const nx = rect.width > 0 ? (clampedX - rect.left) / rect.width : 0.5;
      const ny = rect.height > 0 ? (clampedY - rect.top) / rect.height : 0.5;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 12;
      const topSafe = 54;
      const size = BRIDGE_LOUPE_SIZE;
      const flipX = clampedX + size + margin > vw;
      const flipY = clampedY + size + margin > vh;

      const rawLeft = flipX ? clampedX - size : clampedX;
      const rawTop = flipY ? clampedY - size : clampedY;
      const left = Math.min(vw - size - margin, Math.max(margin, rawLeft));
      const top = Math.min(vh - size - margin, Math.max(topSafe, rawTop));

      root.style.transform = `translate3d(${left}px, ${top}px, 0)`;

      if (loupeFrameSvgRef.current) {
        loupeFrameSvgRef.current.style.transform = `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`;
      }

      const shiftX = -(nx - 0.5) * rect.width * zoom;
      const shiftY = -(ny - 0.5) * rect.height * zoom;
      imgWrap.style.transform = `translate3d(${shiftX}px, ${shiftY}px, 0)`;

      if (loupeBadgeRef.current) {
        loupeBadgeRef.current.style.top = flipY ? "14px" : "auto";
        loupeBadgeRef.current.style.bottom = flipY ? "auto" : "14px";
        loupeBadgeRef.current.style.left = flipX ? "14px" : "auto";
        loupeBadgeRef.current.style.right = flipX ? "auto" : "14px";
      }
    },
    []
  );

  useEffect(() => {
    if (!activeLoupe) return;

    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = "none";

    loupePointerRef.current = {
      x: activeLoupe.initClientX,
      y: activeLoupe.initClientY,
    };
    applyLoupeDomPosition(
      activeLoupe.initClientX,
      activeLoupe.initClientY,
      activeLoupe.rect,
      loupeZoomRef.current
    );

    const scheduleUpdate = () => {
      if (loupeRafRef.current !== null) return;
      loupeRafRef.current = window.requestAnimationFrame(() => {
        loupeRafRef.current = null;
        applyLoupeDomPosition(
          loupePointerRef.current.x,
          loupePointerRef.current.y,
          activeLoupe.rect,
          loupeZoomRef.current
        );
      });
    };

    const onPointerMove = (e: PointerEvent) => {
      loupePointerRef.current = { x: e.clientX, y: e.clientY };
      scheduleUpdate();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const idx = LOUPE_ZOOM_STEPS.indexOf(loupeZoomRef.current);
      const curIdx = idx >= 0 ? idx : 1;
      const nextIdx =
        e.deltaY < 0
          ? Math.min(LOUPE_ZOOM_STEPS.length - 1, curIdx + 1)
          : Math.max(0, curIdx - 1);
      const nextZoom = LOUPE_ZOOM_STEPS[nextIdx];
      loupeZoomRef.current = nextZoom;
      setLoupeZoom(nextZoom);
      scheduleUpdate();
    };

    const stopLoupe = () => setActiveLoupe(null);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", stopLoupe);
    window.addEventListener("pointercancel", stopLoupe);
    window.addEventListener("blur", stopLoupe);
    window.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      document.body.style.cursor = prevCursor;
      if (loupeRafRef.current !== null) {
        window.cancelAnimationFrame(loupeRafRef.current);
        loupeRafRef.current = null;
      }
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", stopLoupe);
      window.removeEventListener("pointercancel", stopLoupe);
      window.removeEventListener("blur", stopLoupe);
      window.removeEventListener("wheel", onWheel);
    };
  }, [activeLoupe, applyLoupeDomPosition]);

  const handleFrameImagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, photo: PhotoItem, src: string) => {
      if (e.button !== 0 || stageMode !== "table" || !lightOn) return;
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const imgEl = e.currentTarget.querySelector("img");
      const isPortraitScan =
        format === "135" &&
        Boolean(imgEl && imgEl.naturalHeight > imgEl.naturalWidth * 1.05);
      setActiveLoupe({
        photo,
        src,
        rect: { left: r.left, top: r.top, width: r.width, height: r.height },
        initClientX: e.clientX,
        initClientY: e.clientY,
        isPortraitScan,
      });
    },
    [stageMode, lightOn, format]
  );

  const toggleOnTable = useCallback((photoId: string) => {
    audioRef.current?.playTrayDrop();
    setOnTableIds((prev) =>
      prev.includes(photoId) ? prev.filter((id) => id !== photoId) : [...prev, photoId]
    );
  }, []);

  const handleTogglePower = useCallback(() => {
    setLightOn((prev) => {
      const next = !prev;
      audioRef.current?.playPowerSwitch(next);
      return next;
    });
  }, []);

  const handleSelectBrightness = useCallback((level: BrightnessLevel) => {
    setBrightnessLevel(level);
    audioRef.current?.playDimmerStep(level);
    setLightOn((prev) => {
      if (!prev) {
        audioRef.current?.playPowerSwitch(true);
        return true;
      }
      return prev;
    });
  }, []);

  const handlePutAllOnTable = useCallback(() => {
    setOnTableIds(cutPhotos.map((p) => p.id));
  }, [cutPhotos]);

  const handleClearTable = useCallback(() => {
    setOnTableIds([]);
  }, []);

  const handleResetCut = useCallback(() => {
    clearTimers();
    cuttingLockRef.current = false;
    setAutoCutting(false);
    setBladeDown(false);
    setCutterAtBottom(false);
    setCutPhase("idle");
    setStageRotation(0);
    setCutIndex(0);
    setOnTableIds([]);
    setStageMode("cut");
  }, [clearTimers]);

  const tablePhotos = useMemo(() => {
    const map = new Map(cutPhotos.map((p) => [p.id, p]));
    return onTableIds.map((id) => map.get(id)).filter((p): p is PhotoItem => Boolean(p));
  }, [cutPhotos, onTableIds]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#0A0A0D] text-[#F2F2F5] select-none">
      <style>{`
        .lt-cut-stage {
          --lt-frame-w: clamp(210px, 21vw, 300px);
          --lt-pad-size: clamp(340px, 35vw, 500px);
          --lt-sep-x: calc((var(--lt-pad-size) - var(--lt-frame-w)) / 2 - 4px);
        }
        @keyframes ltFilmFeedSlide {
          from { transform: translate3d(calc(var(--lt-frame-w) * -1), 0, 0); }
          to { transform: translate3d(0, 0, 0); }
        }
        .lt-film-feed {
          animation: ltFilmFeedSlide 520ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
      `}</style>
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#111115] px-5">
        <div className="flex min-w-0 items-center gap-3">
          <Scissors className="h-4 w-4 shrink-0 text-[#E8A849]" strokeWidth={1.7} />
          <span className="truncate text-[13.5px] font-semibold tracking-tight text-[#F2F2F5]">
            观片台 · {roll.title}
          </span>
          <span className="rounded-md border border-white/[0.09] bg-white/[0.04] px-2 py-[3px] font-mono text-[11px] leading-tight text-[#A1A1AA] tabular-nums">
            已剪 {cutIndex} / {photos.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-0.5 text-[11.5px]">
            {(
              [
                { id: "cut", label: "裁切台" },
                { id: "table", label: `观片台 (${tablePhotos.length})` },
              ] as { id: StageMode; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  stopAutoCutSafely();
                  setStageMode(tab.id);
                }}
                className={`rounded-md px-3 py-1 font-medium transition ${
                  stageMode === tab.id
                    ? "bg-white/[0.14] text-white"
                    : "text-[#8E8E93] hover:text-white"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={previewFilmStock}
            onChange={(e) => setPreviewFilmStock(e.target.value)}
            title="切换底片边码样式预览（默认跟随当前项目胶卷）"
            className="h-7 max-w-[168px] truncate rounded-lg border border-white/[0.09] bg-[#0B0B0E] px-2 text-[11px] text-[#D1D1D6] outline-none transition hover:border-white/[0.2] focus:border-[#E8A849]/60"
          >
            {FILM_REBATE_PREVIEW_PRESETS.map((preset) => (
              <option key={preset.label} value={preset.filmStock} className="bg-[#141418] text-[#F2F2F5]">
                {preset.filmStock === ""
                  ? `胶卷：${roll.filmStock || "默认"}`
                  : preset.label}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#0B0B0E] p-0.5 text-[11px]">
            {(["135", "120"] as FilmFormat[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`rounded-md px-2.5 py-1 font-mono font-medium transition ${
                  format === f
                    ? "bg-[#E8A849]/20 text-[#E8A849]"
                    : "text-[#8E8E93] hover:text-white"
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            title={muted ? "开启音效" : "静音"}
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-[#D1D1D6] transition hover:bg-white/[0.1]"
          >
            {muted ? (
              <VolumeX className="h-3.5 w-3.5 text-[#8E8E93]" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-[#E8A849]" />
            )}
          </button>

          {cutIndex > 0 && (
            <button
              type="button"
              onClick={handleResetCut}
              title="重新裁切整卷"
              className="flex h-7 items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 text-[11.5px] text-[#A1A1AA] transition hover:bg-white/[0.1] hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              重剪
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              stopAutoCutSafely();
              onClose();
            }}
            title="关闭 (Esc)"
            className="ml-1 flex h-7 w-7 items-center justify-center rounded-full text-[#8E8E93] transition hover:bg-white/[0.1] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="relative flex min-w-0 flex-1 flex-col items-center justify-center overflow-hidden bg-[#09090C] p-4">
          {stageMode === "cut" ? (
            <div className="flex h-full w-full flex-col items-center gap-3.5">
              <div className="flex shrink-0 items-center gap-2 text-[12px] text-[#9A9AA2]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#E8A849]" />
                {allCut
                  ? "整卷底片已裁切完毕，前往观片台挑片开灯"
                  : cutPhase === "separated"
                  ? `第 ${currentPhoto?.frameIndex ?? 0} 帧已剪下 · 细看后点击底片或「放入右侧」收纳，再进下一帧`
                  : `待裁切：第 ${currentPhoto?.frameIndex ?? 0} 帧 · 点击片缝刀片或按空格裁剪`}
              </div>

              {/* 暗房工作台面：左侧未亮灯长胶卷 → 片缝微刀片 → 右侧方形亮灯观片台 */}
              <div className="lt-cut-stage relative flex w-full flex-1 items-center justify-center overflow-hidden rounded-2xl border border-white/[0.09] bg-[#0F0F13] px-5 py-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
                {currentPhoto ? (
                  <div className="relative z-10 flex w-full items-center justify-center">
                    {/* 左侧未亮灯的连续长条胶卷（2~3 张相连，推进时整条从左侧同步向右滑进一格） */}
                    <div className="relative z-10 flex min-w-0 flex-1 max-w-[600px] items-center justify-end overflow-hidden py-6">
                      <div
                        key={`left-strip-${cutIndex}`}
                        className={`flex shrink-0 items-center ${cutIndex > 0 ? "lt-film-feed" : ""}`}
                      >
                        {nextPhoto3 && (
                          <div style={{ width: "var(--lt-frame-w)" }} className="shrink-0 opacity-55">
                            <FilmFrameStrip
                              photo={nextPhoto3}
                              format={format}
                              rebateSpec={rebateSpec}
                              illuminated={false}
                              className="rounded-none border-r-0"
                            />
                          </div>
                        )}
                        {nextPhoto2 && (
                          <div style={{ width: "var(--lt-frame-w)" }} className="shrink-0 opacity-75">
                            <FilmFrameStrip
                              photo={nextPhoto2}
                              format={format}
                              rebateSpec={rebateSpec}
                              illuminated={false}
                              className="rounded-none border-x-0"
                            />
                          </div>
                        )}
                        {nextPhoto ? (
                          <div style={{ width: "var(--lt-frame-w)" }} className="shrink-0 opacity-90">
                            <FilmFrameStrip
                              photo={nextPhoto}
                              format={format}
                              rebateSpec={rebateSpec}
                              illuminated={false}
                              className="rounded-none border-r-0 border-l-0"
                            />
                          </div>
                        ) : (
                          <div
                            style={{
                              width: "var(--lt-frame-w)",
                              aspectRatio:
                                format === "120"
                                  ? `${FILM_120_CELL_W_MM} / ${FILM_120_STRIP_H_MM}`
                                  : `${FILM_135_CELL_W_MM} / ${FILM_135_STRIP_H_MM}`,
                            }}
                            className="flex shrink-0 items-center justify-end border border-r-0 border-white/[0.08] bg-[#111114] pr-5 font-mono text-[10px] tracking-[0.18em] text-[#C9963B]/35 uppercase"
                          >
                            FILM TAIL · END
                          </div>
                        )}
                      </div>
                      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-20 bg-gradient-to-r from-[#0F0F13] via-[#0F0F13]/85 to-transparent" />
                    </div>

                    {/* 片缝正中：0 占位宽度的极简滚轮式上下滑动微刀片（覆盖 135 与 120 完整高度） */}
                    <div
                      style={{ height: "var(--lt-pad-size)" }}
                      className="relative z-30 flex w-0 shrink-0 items-center justify-center"
                    >
                      <button
                        type="button"
                        disabled={allCut}
                        onClick={() => performOneCut(false)}
                        title="点击沿片缝上下滑动裁切（空格键）"
                        className="group/blade relative flex h-[396px] max-h-[86%] w-[44px] shrink-0 cursor-pointer flex-col items-center justify-center focus:outline-none disabled:cursor-not-allowed"
                      >
                        <div className="pointer-events-none absolute top-3 bottom-3 w-[2px] rounded-full bg-white/[0.14]" />

                        <div
                          className={`pointer-events-none absolute top-3 bottom-3 w-[1.5px] rounded-full transition-all duration-150 ${
                            bladeDown
                              ? "bg-[#FFF0C2] shadow-[0_0_16px_#E8A849,0_0_6px_#FFFFFF] opacity-100"
                              : "bg-gradient-to-b from-transparent via-[#E8A849]/65 to-transparent opacity-65 group-hover/blade:opacity-100"
                          }`}
                        />

                        <div
                          style={{
                            transform: cutterAtBottom
                              ? "translate3d(0, 160px, 0)"
                              : "translate3d(0, -160px, 0)",
                            transition: "transform 160ms cubic-bezier(0.22, 1, 0.36, 1)",
                          }}
                          className="relative z-10 flex items-center justify-center drop-shadow-[0_4px_10px_rgba(0,0,0,0.75)] transition-transform group-hover/blade:scale-110"
                        >
                          <svg
                            width="22"
                            height="30"
                            viewBox="0 0 20 28"
                            style={{
                              transform: cutterAtBottom ? "scaleY(-1)" : "scaleY(1)",
                              transition: "transform 140ms ease",
                            }}
                            aria-hidden="true"
                          >
                            <defs>
                              <linearGradient id="lt-mini-blade" x1="0%" y1="0%" x2="100%" y2="0%">
                                <stop offset="0%" stopColor="#FFFFFF" />
                                <stop offset="32%" stopColor="#D4D4DC" />
                                <stop offset="70%" stopColor="#7C7C88" />
                                <stop offset="100%" stopColor="#484852" />
                              </linearGradient>
                            </defs>
                            <path
                              d="M 5,2 L 15,2 C 16.2,2 17,2.8 17,4 L 17,18 L 10,26 L 3,18 L 3,4 C 3,2.8 3.8,2 5,2 Z"
                              fill="url(#lt-mini-blade)"
                              stroke="rgba(255,255,255,0.45)"
                              strokeWidth="0.9"
                            />
                            <line
                              x1="10"
                              y1="4"
                              x2="10"
                              y2="25"
                              stroke="#FFFFFF"
                              strokeWidth="1"
                              opacity="0.8"
                            />
                            <circle cx="10" cy="8" r="1.8" fill="#18181F" stroke="#E8A849" strokeWidth="0.9" />
                          </svg>
                        </div>
                      </button>
                    </div>

                    {/* 右侧大方正实体亮灯观片台（响应式，宽屏 500×500，窄屏自适应缩容不挤没左侧胶卷） */}
                    <div
                      style={{ width: "var(--lt-pad-size)", height: "var(--lt-pad-size)" }}
                      className="relative z-10 flex shrink-0 items-center justify-start rounded-r-2xl rounded-l-[6px] border-2 border-[#2C2C34] bg-[#1C1C22] py-4 pr-4 pl-0 shadow-[0_24px_64px_rgba(0,0,0,0.8)]"
                    >
                      <div
                        style={{
                          backgroundColor: "#F4F4F0",
                          boxShadow:
                            "0 0 58px rgba(244,244,240,0.32), inset 0 0 40px rgba(255,255,252,0.88)",
                        }}
                        className="pointer-events-none absolute inset-y-4 right-4 left-1 rounded-xl border border-white/80"
                      />

                      <div
                        className={`relative z-20 flex h-full w-full items-center justify-start ${
                          cutPhase === "idle" ? "overflow-hidden" : "overflow-visible"
                        }`}
                      >
                        <div
                          key={`cur-frame-${currentPhoto.id}`}
                          style={{ width: "var(--lt-frame-w)" }}
                          className={`shrink-0 ${
                            cutIndex > 0 && cutPhase === "idle" ? "lt-film-feed" : ""
                          }`}
                        >
                          <div
                            onClick={() => {
                              if (cutPhase === "separated") stowCurrentCut();
                            }}
                            title={cutPhase === "separated" ? "点击放入右侧已剪底片网格" : undefined}
                            style={
                              cutPhase === "separated"
                                ? {
                                    transform: `translate3d(var(--lt-sep-x), -4px, 0) scale(1.04) rotate(${stageRotation}deg)`,
                                  }
                                : cutPhase === "stowing"
                                ? {
                                    transform: `translate3d(270px, -20px, 0) scale(0.75) rotate(${stageRotation}deg)`,
                                    opacity: 0,
                                  }
                                : {
                                    transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)",
                                  }
                            }
                            className={`w-full transition-all duration-300 ease-out ${
                              cutPhase === "separated"
                                ? "cursor-pointer shadow-[0_20px_42px_rgba(0,0,0,0.3)]"
                                : ""
                            }`}
                          >
                            <FilmFrameStrip
                              photo={currentPhoto}
                              format={format}
                              rebateSpec={rebateSpec}
                              illuminated
                              sprocketColor="#F4F4F0"
                              className={
                                cutPhase === "idle" ? "rounded-none border-l-0" : "rounded-[2px]"
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="relative z-10 flex flex-col items-center py-10 text-center">
                    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#E8A849]/35 bg-[#E8A849]/14 text-[#E8A849]">
                      <Check className="h-6 w-6" />
                    </div>
                    <div className="text-[15px] font-semibold text-[#F2F2F5]">
                      {photos.length} 张底片全部裁切完成
                    </div>
                    <p className="mt-1.5 text-[12px] text-[#8E8E93]">
                      去右侧网格选择要摆上观片台的底片，或直接进入观片台开灯看片
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (onTableIds.length === 0) handlePutAllOnTable();
                        setStageMode("table");
                      }}
                      className="mt-5 flex h-9 items-center gap-2 rounded-full bg-[#E8A849] px-5 text-[12.5px] font-semibold text-[#0B0B0D] shadow-md transition hover:bg-[#F2BA63]"
                    >
                      <Sun className="h-4 w-4" />
                      进入观片台
                    </button>
                  </div>
                )}
              </div>

              {/* 裁切台底部精简控制条 */}
              <div className="flex w-full shrink-0 items-center justify-between gap-4 rounded-2xl border border-white/[0.09] bg-[#121217] px-4 py-2.5">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="truncate text-[12px] font-medium text-[#E5E5EA]">
                    {roll.filmStock || roll.title}
                  </span>
                  <div className="h-1.5 w-36 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      style={{
                        width: `${
                          photos.length > 0 ? Math.round((cutIndex / photos.length) * 100) : 0
                        }%`,
                      }}
                      className="h-full bg-[#E8A849] transition-all duration-300"
                    />
                  </div>
                  <span className="font-mono text-[11px] text-[#8E8E93] tabular-nums">
                    剩余 {remainingCount} 帧
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {cutPhase === "separated" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setStageRotation((r) => r - 90)}
                        title="在观片台上逆时针旋转 90° ([)"
                        className="flex h-8 items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 text-[11.5px] font-medium text-[#E5E5EA] transition hover:bg-white/[0.12] active:scale-[0.97]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        左旋
                      </button>
                      <button
                        type="button"
                        onClick={() => setStageRotation((r) => r + 90)}
                        title="在观片台上顺时针旋转 90° (] 或 R)"
                        className="flex h-8 items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.05] px-2.5 text-[11.5px] font-medium text-[#E5E5EA] transition hover:bg-white/[0.12] active:scale-[0.97]"
                      >
                        <RotateCw className="h-3.5 w-3.5" />
                        右旋
                      </button>
                      <button
                        type="button"
                        onClick={stowCurrentCut}
                        className="flex h-8 items-center gap-1.5 rounded-lg bg-[#E8A849] px-3.5 text-[12px] font-semibold text-[#0B0B0D] transition hover:bg-[#F2BA63] active:scale-[0.98]"
                      >
                        放入右侧（Enter / →）
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={allCut}
                      onClick={() => performOneCut(false)}
                      className="flex h-8 items-center gap-1.5 rounded-lg bg-[#E8A849] px-3.5 text-[12px] font-semibold text-[#0B0B0D] transition hover:bg-[#F2BA63] active:scale-[0.98] disabled:opacity-40"
                    >
                      <Scissors className="h-3.5 w-3.5" />
                      裁剪（空格）
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={allCut}
                    onClick={() => {
                      if (autoCutting) {
                        stopAutoCutSafely();
                      } else {
                        setAutoCutting(true);
                      }
                    }}
                    className={`flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[11.5px] font-medium transition disabled:opacity-40 ${
                      autoCutting
                        ? "border-[#E8A849]/55 bg-[#E8A849]/16 text-[#E8A849]"
                        : "border-white/[0.1] bg-white/[0.04] text-[#D1D1D6] hover:bg-white/[0.09]"
                    }`}
                  >
                    {autoCutting ? (
                      <>
                        <Pause className="h-3.5 w-3.5" />
                        暂停
                      </>
                    ) : (
                      <>
                        <Play className="h-3.5 w-3.5" />
                        自动裁剪
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-4">
              <div
                style={{
                  backgroundColor: lightOn
                    ? BRIGHTNESS_LEVELS[brightnessLevel].surfaceBg
                    : "#141418",
                  boxShadow: lightOn
                    ? BRIGHTNESS_LEVELS[brightnessLevel].glowShadow
                    : "0 24px 64px rgba(0,0,0,0.85), inset 0 1px 0 rgba(255,255,255,0.06)",
                }}
                className={`relative flex w-full max-w-[960px] flex-1 flex-col overflow-hidden rounded-2xl border p-5 transition-all duration-500 ${
                  lightOn ? "border-white/75" : "border-white/[0.12]"
                }`}
              >
                {tablePhotos.length === 0 ? (
                  <div
                    className={`flex flex-1 flex-col items-center justify-center text-center transition-colors duration-500 ${
                      lightOn ? "text-[#52525B]" : "text-[#8E8E93]"
                    }`}
                  >
                    <Sun className="mb-3 h-7 w-7 opacity-40" />
                    <div
                      className={`text-[13.5px] font-medium ${
                        lightOn ? "text-[#18181B]" : "text-[#D1D1D6]"
                      }`}
                    >
                      观片台台面还是空的
                    </div>
                    <p className="mt-1 text-[12px]">
                      请在右侧网格中点击已剪好的底片放上观片台，或点击「全部放上」
                    </p>
                  </div>
                ) : (
                  <div
                    className={`grid flex-1 auto-rows-max overflow-y-auto p-4 ${
                      format === "120"
                        ? "grid-cols-2 gap-6 sm:grid-cols-3"
                        : "grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4"
                    }`}
                  >
                    {tablePhotos.map((p) => (
                      <FilmFrameStrip
                        key={p.id}
                        photo={p}
                        format={format}
                        rebateSpec={rebateSpec}
                        compact
                        illuminated={lightOn}
                        brightnessFilter={BRIGHTNESS_LEVELS[brightnessLevel].imageFilter}
                        sprocketColor={BRIGHTNESS_LEVELS[brightnessLevel].sprocketBg}
                        onImagePointerDown={handleFrameImagePointerDown}
                        onTogglePick={onTogglePick}
                        onOpenSingle={onOpenSingle}
                        onHoverChange={(hovered) => {
                          hoveredPhotoIdRef.current = hovered?.id ?? null;
                        }}
                      />
                    ))}
                  </div>
                )}

                {!lightOn && tablePhotos.length > 0 && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                    <span className="rounded-full border border-white/[0.14] bg-black/75 px-3.5 py-1.5 text-[11.5px] text-[#E5E5EA] shadow-lg">
                      底片已摆好 · 点击下方电源开关点亮观片台
                    </span>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 flex-wrap items-center justify-center gap-3 rounded-2xl border border-white/[0.1] bg-[#131318] px-4 py-2.5 shadow-[0_12px_36px_rgba(0,0,0,0.65)]">
                <button
                  type="button"
                  onClick={handleTogglePower}
                  className={`flex h-9 items-center gap-2 rounded-xl border px-4 text-[12.5px] font-semibold transition active:scale-[0.98] ${
                    lightOn
                      ? "border-[#E8A849]/70 bg-[#E8A849] text-[#0B0B0D] shadow-[0_0_20px_rgba(232,168,73,0.45)]"
                      : "border-white/[0.14] bg-[#1C1C24] text-[#E5E5EA] hover:border-white/[0.28] hover:bg-[#24242E]"
                  }`}
                >
                  <Power className="h-3.5 w-3.5" strokeWidth={2.2} />
                  <span>{lightOn ? "关闭观片台" : "开启观片台"}</span>
                  <span
                    className={`h-2 w-2 rounded-full transition-all ${
                      lightOn
                        ? "bg-[#0B0B0D] ring-2 ring-white/50"
                        : "bg-[#636366]"
                    }`}
                  />
                </button>

                <div className="h-5 w-px bg-white/[0.1]" />

                <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0B0B0E] p-1">
                  {([1, 2, 3] as BrightnessLevel[]).map((lvl) => {
                    const active = lightOn && brightnessLevel === lvl;
                    const cfg = BRIGHTNESS_LEVELS[lvl];
                    return (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => handleSelectBrightness(lvl)}
                        className={`flex h-7 items-center gap-1.5 rounded-lg px-3 text-[11.5px] font-medium transition ${
                          active
                            ? "bg-white text-[#0B0B0D] shadow-sm"
                            : "text-[#8E8E93] hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        <span className="font-mono text-[10.5px] font-bold">{cfg.code}</span>
                        <span>{cfg.label}</span>
                      </button>
                    );
                  })}
                </div>

                {lightOn && tablePhotos.length > 0 && (
                  <>
                    <div className="hidden h-5 w-px bg-white/[0.1] sm:block" />
                    <span className="hidden text-[11px] text-[#8E8E93] sm:inline">
                      长按左键放大（滚轮调倍） · P 精选 · 双击编辑
                    </span>
                  </>
                )}
              </div>
            </div>
          )}
        </main>

        <aside className="flex w-[276px] shrink-0 flex-col border-l border-white/[0.08] bg-[#101014]">
          <div className="flex items-center justify-between border-b border-white/[0.08] px-3.5 py-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-semibold text-[#F2F2F5]">已剪底片</span>
              <span className="rounded-full bg-white/[0.07] px-2 py-0.5 font-mono text-[10.5px] text-[#A1A1AA] tabular-nums">
                {cutPhotos.length}
              </span>
            </div>
            <div className="flex items-center gap-1 text-[11px]">
              <button
                type="button"
                disabled={cutPhotos.length === 0}
                onClick={handlePutAllOnTable}
                className="rounded px-2 py-0.5 text-[#E8A849] transition hover:bg-white/[0.07] disabled:opacity-35"
              >
                全部放上
              </button>
              <button
                type="button"
                disabled={onTableIds.length === 0}
                onClick={handleClearTable}
                className="rounded px-1.5 py-0.5 text-[#8E8E93] transition hover:bg-white/[0.07] hover:text-white disabled:opacity-35"
              >
                清空
              </button>
            </div>
          </div>

          <div className="border-b border-white/[0.06] bg-white/[0.02] px-3.5 py-2 text-[11px] text-[#8E8E93]">
            点击网格中的底片，自由挑选放入观片台（已选 {onTableIds.length} 张）
          </div>

          <div className="flex-1 overflow-y-auto p-2.5">
            {cutPhotos.length === 0 ? (
              <div className="flex h-full items-center justify-center px-4 text-center text-[12px] text-[#636366]">
                点击片缝微刀片裁切后，单张底片会整齐收录到这里
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {cutPhotos.map((p) => {
                  const thumbSrc = p.thumbPath ? convertFileSrc(p.thumbPath) : null;
                  const onTable = onTableIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleOnTable(p.id)}
                      className={`group relative flex flex-col overflow-hidden rounded-lg border p-1 text-left transition ${
                        onTable
                          ? "border-[#E8A849] bg-[#E8A849]/12 shadow-[0_0_12px_rgba(232,168,73,0.2)]"
                          : "border-white/[0.08] bg-[#16161C] hover:border-white/[0.22]"
                      }`}
                    >
                      <div className="relative aspect-[3/2] w-full overflow-hidden rounded-[4px] bg-[#08080A]">
                        {thumbSrc && (
                          <img
                            src={thumbSrc}
                            alt=""
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        )}
                        <span className="absolute top-1 left-1 rounded bg-black/70 px-1 py-0.5 font-mono text-[9.5px] leading-none text-[#E8A849]">
                          {String(p.frameIndex).padStart(2, "0")}
                        </span>
                        {onTable && (
                          <span className="absolute top-1 right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#E8A849] text-[#0B0B0D]">
                            <Check className="h-2.5 w-2.5" strokeWidth={3} />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {cutPhotos.length > 0 && stageMode === "cut" && (
            <div className="border-t border-white/[0.08] p-3">
              <button
                type="button"
                onClick={() => {
                  stopAutoCutSafely();
                  if (onTableIds.length === 0) handlePutAllOnTable();
                  setStageMode("table");
                }}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-[#E8A849] text-[12px] font-semibold text-[#0B0B0D] transition hover:bg-[#F2BA63]"
              >
                <Sun className="h-3.5 w-3.5" />
                前往观片台 ({onTableIds.length > 0 ? onTableIds.length : cutPhotos.length})
              </button>
            </div>
          )}
        </aside>
      </div>

      {activeLoupe &&
        (() => {
          const { photo, src, rect, isPortraitScan } = activeLoupe;
          const edit = parsePhotoEdit(photo.editJson);
          const usingRenderedThumbFallback =
            !photo.previewPath && Boolean(src && src.includes("rendered_thumb"));
          const graded = hasColorEdits(edit) && !usingRenderedThumbFallback;
          const filterId = `lt-loupe-grade-${photo.id}`;
          const clipId = `lt-bridge-loupe-clip-${photo.id}`;
          const imgW = (isPortraitScan ? rect.height : rect.width) * loupeZoom;
          const imgH = (isPortraitScan ? rect.width : rect.height) * loupeZoom;
          const half = BRIDGE_LOUPE_SIZE / 2;
          const combinedFilter = [
            graded ? `url(#${filterId})` : "",
            BRIGHTNESS_LEVELS[brightnessLevel].imageFilter,
          ]
            .filter(Boolean)
            .join(" ");

          return (
            <div
              ref={loupeRootRef}
              style={{
                left: 0,
                top: 0,
                width: BRIDGE_LOUPE_SIZE,
                height: BRIDGE_LOUPE_SIZE,
                willChange: "transform",
              }}
              className="pointer-events-none fixed z-[70]"
            >
              {graded && <ColorGradeFilter id={filterId} edit={edit} />}

              <svg
                ref={loupeFrameSvgRef}
                width={BRIDGE_LOUPE_SIZE}
                height={BRIDGE_LOUPE_SIZE}
                viewBox={`0 0 ${BRIDGE_LOUPE_SIZE} ${BRIDGE_LOUPE_SIZE}`}
                style={{ willChange: "transform" }}
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                <defs>
                  <clipPath id={clipId}>
                    <path d={BRIDGE_LOUPE_INNER_PATH} />
                  </clipPath>
                </defs>
                <path
                  d={BRIDGE_LOUPE_OUTER_PATH}
                  fill="rgba(0,0,0,0.32)"
                  transform="translate(0, 5)"
                />
                <path d={BRIDGE_LOUPE_OUTER_PATH} fill="#08080A" />
              </svg>

              <div
                style={{
                  clipPath: `url(#${clipId})`,
                  WebkitClipPath: `url(#${clipId})`,
                }}
                className="absolute inset-0 overflow-hidden bg-[#0A0A0C]"
              >
                <div
                  ref={loupeImgWrapRef}
                  style={{
                    position: "absolute",
                    left: half,
                    top: half,
                    willChange: "transform",
                  }}
                >
                  <img
                    src={src}
                    alt=""
                    draggable={false}
                    style={{
                      width: imgW,
                      height: imgH,
                      maxWidth: "none",
                      maxHeight: "none",
                      objectFit: "cover",
                      transform: `translate(-50%, -50%) ${
                        isPortraitScan ? "rotate(-90deg) " : ""
                      }scale(${edit.flipH ? -1 : 1}, ${edit.flipV ? -1 : 1})`,
                      filter: combinedFilter || undefined,
                    }}
                  />
                </div>

                <div
                  style={{
                    background:
                      "radial-gradient(ellipse 72% 72% at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.22) 86%, rgba(0,0,0,0.48) 100%)",
                  }}
                  className="pointer-events-none absolute inset-0"
                />
              </div>

              <svg
                width={BRIDGE_LOUPE_SIZE}
                height={BRIDGE_LOUPE_SIZE}
                viewBox={`0 0 ${BRIDGE_LOUPE_SIZE} ${BRIDGE_LOUPE_SIZE}`}
                className="pointer-events-none absolute inset-0"
                aria-hidden="true"
              >
                <g clipPath={`url(#${clipId})`}>
                  <path
                    d={BRIDGE_LOUPE_INNER_PATH}
                    fill="none"
                    stroke="rgba(0,0,0,0.08)"
                    strokeWidth="22"
                  />
                  <path
                    d={BRIDGE_LOUPE_INNER_PATH}
                    fill="none"
                    stroke="rgba(0,0,0,0.12)"
                    strokeWidth="14"
                  />
                  <path
                    d={BRIDGE_LOUPE_INNER_PATH}
                    fill="none"
                    stroke="rgba(0,0,0,0.18)"
                    strokeWidth="7"
                  />
                  <path
                    d={BRIDGE_LOUPE_INNER_PATH}
                    fill="none"
                    stroke="rgba(0,0,0,0.38)"
                    strokeWidth="2.5"
                  />
                </g>
              </svg>

              <span
                ref={loupeBadgeRef}
                className="pointer-events-none absolute rounded-md bg-black/75 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-[#E8A849]"
              >
                {loupeZoom.toFixed(1)}×
              </span>
            </div>
          );
        })()}
    </div>
  );
}
