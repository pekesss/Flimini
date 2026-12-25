import { useMemo, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  CheckCircle2,
  Download,
  FolderOpen,
  LayoutGrid,
  Maximize2,
  Minimize2,
  X,
} from "lucide-react";
import {
  formatFrameRebateLabels,
  resolveFilmRebateSpec,
} from "../data/filmRebates";
import { getBrandAccent, PhotoItem, RollSummary } from "../types";
import { loadAppSettings } from "../settings";

interface ContactSheetExportModalProps {
  roll: RollSummary;
  photos: PhotoItem[];
  libraryRoot: string | null;
  onClose: () => void;
}

const PAPER_THEMES = [
  { hex: "#111114", label: "黑色" },
  { hex: "#FFFFFF", label: "纯白" },
  { hex: "#F7F4EE", label: "米白" },
];

function safeSegment(raw: string): string {
  return raw.trim().replace(/[<>:"/\\|?*]+/g, "_") || "ContactSheet";
}

const FILM_STRIP_H_MM = 35.0;
const FILM_FRAME_W_MM = 36.0;
const FILM_FRAME_H_MM = 24.0;
const FILM_SEPTUM_MM = 2.0;
const FILM_BAND_H_MM = 5.5;
const FILM_PERF_W_MM = 1.98;
const FILM_PERF_H_MM = 2.8;
const FILM_PERF_PITCH_MM = 4.75;
const FILM_PERF_EDGE_MM = 1.15;
const FILM_PAD_X_MM = 3.0;
const FILM_SPEC_CARD_W_MM = 34.0;

function computeRowBuckets(total: number, mode: "auto_5rows" | "fixed", cols: number): number[] {
  if (total === 0) return [];
  if (mode === "auto_5rows" && total >= 10) {
    const rows = Math.min(5, total);
    const base = Math.floor(total / rows);
    const rem = total % rows;
    return Array.from({ length: rows }, (_, r) => base + (r < rem ? 1 : 0));
  }
  const c = Math.max(2, Math.min(12, cols));
  const out: number[] = [];
  let left = total;
  while (left > 0) {
    const take = Math.min(left, c);
    out.push(take);
    left -= take;
  }
  return out;
}

function ContactStripThumb({
  src,
  rotation,
  keepFilmOrientation,
}: {
  src: string;
  rotation: number;
  keepFilmOrientation: boolean;
}) {
  const [isPortraitScan, setIsPortraitScan] = useState(false);
  const normRot = ((rotation % 360) + 360) % 360;
  const isQuarterRot = !keepFilmOrientation && (normRot === 90 || normRot === 270);
  const laySideways = keepFilmOrientation && isPortraitScan;

  return (
    <img
      src={src}
      alt=""
      onLoad={(e) => {
        const img = e.currentTarget;
        setIsPortraitScan(img.naturalHeight > img.naturalWidth * 1.05);
      }}
      style={
        laySideways
          ? {
              position: "absolute",
              left: "50%",
              top: "50%",
              width: "66.6667%",
              height: "150%",
              maxWidth: "none",
              maxHeight: "none",
              transform: "translate(-50%, -50%) rotate(-90deg)",
            }
          : isQuarterRot
          ? {
              position: "absolute",
              left: "50%",
              top: "50%",
              width: "66.6667%",
              height: "150%",
              maxWidth: "none",
              maxHeight: "none",
              transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
            }
          : !keepFilmOrientation
          ? { transform: `rotate(${rotation}deg)` }
          : undefined
      }
      className={
        laySideways || isQuarterRot ? "object-contain" : "h-full w-full object-contain"
      }
    />
  );
}

export default function ContactSheetExportModal({
  roll,
  photos,
  libraryRoot,
  onClose,
}: ContactSheetExportModalProps) {
  const [layoutMode, setLayoutMode] = useState<"auto_5rows" | "fixed">("auto_5rows");
  const [columns, setColumns] = useState<number>(7);
  const [paperColor, setPaperColor] = useState<string>(
    () => loadAppSettings().defaultContactPaper
  );
  const [showHeader, setShowHeader] = useState(true);
  const [showFrameNumbers, setShowFrameNumbers] = useState(true);
  const [keepFilmOrientation, setKeepFilmOrientation] = useState(true);
  const [showLeaderAndCanister, setShowLeaderAndCanister] = useState(true);
  const filmAccent = useMemo(() => getBrandAccent(roll.filmStock), [roll.filmStock]);
  const rebateSpec = useMemo(
    () => resolveFilmRebateSpec(roll.filmStock, "135"),
    [roll.filmStock]
  );
  const [canvasWidth, setCanvasWidth] = useState<number>(3840);
  const [format, setFormat] = useState<"jpg" | "png">("jpg");
  const [maximized, setMaximized] = useState(false);
  const [outputDir, setOutputDir] = useState<string>(() => {
    const base = libraryRoot ? `${libraryRoot}\\Exports` : "D:\\FliminiLibrary\\Exports";
    return `${base}\\${safeSegment(roll.title)}`;
  });
  const [fileName, setFileName] = useState<string>(
    `${safeSegment(roll.title)}_ContactSheet`
  );
  const [exporting, setExporting] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const buckets = useMemo(
    () => computeRowBuckets(photos.length, layoutMode, columns),
    [photos.length, layoutMode, columns]
  );

  const rowsData = useMemo(() => {
    const rows: PhotoItem[][] = [];
    let cursor = 0;
    for (const count of buckets) {
      rows.push(photos.slice(cursor, cursor + count));
      cursor += count;
    }
    return rows;
  }, [buckets, photos]);

  const isDark = paperColor === "#111114";

  const handleChooseDir = async () => {
    const picked = await open({ directory: true, multiple: false, title: "选择导出目录" });
    if (picked && typeof picked === "string") setOutputDir(picked);
  };

  const handleExport = async () => {
    if (photos.length === 0) return;
    setExporting(true);
    setError(null);
    setSavedPath(null);
    try {
      const out = await invoke<string>("export_contact_sheet", {
        request: {
          rollId: roll.id,
          photoIds: photos.map((p) => p.id),
          outputDir,
          fileName,
          format,
          layoutMode,
          columns,
          paperColor,
          showHeader,
          showFrameNumbers,
          canvasWidth,
          keepFilmOrientation,
          showLeaderAndCanister,
          filmBadgeHex: filmAccent.color,
          rebateSpec,
        },
      });
      setSavedPath(out);
    } catch (err) {
      setError(String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md ${
        maximized ? "p-2" : "p-5"
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl transition-all duration-150 ${
          maximized ? "h-full w-full rounded-xl" : "h-[680px] w-full max-w-5xl rounded-2xl"
        }`}
      >
        <div className="flex h-13 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-6">
          <div className="flex items-center gap-2.5">
            <LayoutGrid className="h-4 w-4 text-[#E8A849]" />
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              导出接触印样（{photos.length} 帧 → {buckets.length} 行）
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              title={maximized ? "还原大小" : "最大化预览"}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              {maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div
            style={{
              backgroundColor: "#2A2A31",
              backgroundImage: "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
            className="flex w-[60%] items-center justify-center overflow-auto border-r border-[var(--border-subtle)] p-6"
          >
            <div
              style={{ backgroundColor: paperColor }}
              className="w-full max-w-[660px] rounded-[3px] p-5 ring-1 ring-white/15 shadow-[0_20px_54px_rgba(0,0,0,0.6)] transition-colors"
            >
              {showHeader && (
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <div
                    style={{
                      color: isDark ? "#F2F0EC" : "#1A1A1A",
                      fontFamily: "FliminiSans, sans-serif",
                      fontWeight: 600,
                    }}
                    className="truncate text-[11px] tracking-[0.06em] uppercase"
                  >
                    {roll.title}
                    {roll.filmStock ? `  ·  ${roll.filmStock}` : ""}
                  </div>
                  <div
                    style={{
                      color: isDark ? "#E5A93B" : "#6E6A62",
                      fontFamily: "FliminiMono, monospace",
                    }}
                    className="shrink-0 text-[8.5px] tracking-[0.08em] uppercase"
                  >
                    {[roll.camera, `${photos.length} FRAMES`].filter(Boolean).join(" · ")}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {(() => {
                  const maxCols = Math.max(...buckets, 1);
                  const maxFramesMm =
                    maxCols * FILM_FRAME_W_MM + Math.max(0, maxCols - 1) * FILM_SEPTUM_MM;
                  const maxStripMm = FILM_PAD_X_MM * 2 + maxFramesMm;

                  return rowsData.map((row, rIdx) => {
                    const isLast = rIdx === rowsData.length - 1;
                    const rowFramesMm =
                      row.length * FILM_FRAME_W_MM +
                      Math.max(0, row.length - 1) * FILM_SEPTUM_MM;
                    const stripMm = FILM_PAD_X_MM * 2 + rowFramesMm;
                    const widthPct = (stripMm / maxStripMm) * 100;
                    const availRightMm = maxStripMm - stripMm - 5.0;
                    const specCardMm =
                      isLast && showLeaderAndCanister && availRightMm >= 22
                        ? Math.min(FILM_SPEC_CARD_W_MM, availRightMm)
                        : 0;
                    const specCardWidthPct = (specCardMm / maxStripMm) * 100;

                    const numHoles = Math.ceil(stripMm / FILM_PERF_PITCH_MM) + 1;
                    const holeXsMm = Array.from(
                      { length: numHoles + 1 },
                      (_, i) => i * FILM_PERF_PITCH_MM
                    );
                    const holeBg = isDark ? "#ECEAE4" : paperColor;
                    const holeW = (FILM_PERF_W_MM / stripMm) * 100;
                    const holeH = (FILM_PERF_H_MM / FILM_STRIP_H_MM) * 100;
                    const holeEdge = (FILM_PERF_EDGE_MM / FILM_STRIP_H_MM) * 100;
                    const frameTopPct = (FILM_BAND_H_MM / FILM_STRIP_H_MM) * 100;
                    const frameHeightPct = (FILM_FRAME_H_MM / FILM_STRIP_H_MM) * 100;
                    const frameWidthPct = (FILM_FRAME_W_MM / stripMm) * 100;
                    const topTextPct =
                      ((FILM_PERF_EDGE_MM + FILM_PERF_H_MM + 0.15) / FILM_STRIP_H_MM) * 100;
                    const botTextPct =
                      ((FILM_BAND_H_MM + FILM_FRAME_H_MM + 0.15) / FILM_STRIP_H_MM) * 100;

                    return (
                      <div key={rIdx} className="relative flex items-stretch justify-start">
                        <div
                          style={{
                            width: `${widthPct}%`,
                            aspectRatio: `${stripMm} / ${FILM_STRIP_H_MM}`,
                            backgroundColor: rebateSpec.rebateBgHex,
                          }}
                          className="relative shrink-0 overflow-hidden rounded-[1px] shadow-sm"
                        >
                          {rebateSpec.stripePreset === "fuji_superia_400" && (
                            <div className="pointer-events-none absolute inset-x-0 top-[0.8%] flex flex-col gap-[0.5px]">
                              <span className="h-[1px] w-full bg-[#C93B30]" />
                              <span
                                style={{
                                  backgroundImage:
                                    "repeating-linear-gradient(90deg, #34A853 0px, #34A853 4px, transparent 4px, transparent 7px)",
                                }}
                                className="h-[0.8px] w-full"
                              />
                            </div>
                          )}

                          {holeXsMm.map((cxMm, i) => {
                            const x0Mm = cxMm - FILM_PERF_W_MM * 0.5;
                            if (x0Mm + FILM_PERF_W_MM <= 0 || x0Mm >= stripMm) return null;
                            const leftPct = (x0Mm / stripMm) * 100;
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
                                />
                              </span>
                            );
                          })}

                          {row.map((p, idx) => {
                            const fxMm =
                              FILM_PAD_X_MM + idx * (FILM_FRAME_W_MM + FILM_SEPTUM_MM);
                            const leftPct = (fxMm / stripMm) * 100;
                            const src = p.thumbPath ? convertFileSrc(p.thumbPath) : null;
                            const labels = formatFrameRebateLabels(rebateSpec, p.frameIndex);
                            return (
                              <div key={p.id}>
                                {showFrameNumbers &&
                                  !rebateSpec.blankRebate &&
                                  idx % 2 === 0 &&
                                  rebateSpec.topText && (
                                    <span
                                      style={{
                                        position: "absolute",
                                        top: `${topTextPct}%`,
                                        left: `${leftPct}%`,
                                        width: `${frameWidthPct * 1.4}%`,
                                        color: rebateSpec.textColorHex,
                                        opacity: rebateSpec.textOpacity * 0.85,
                                        fontWeight: rebateSpec.fontWeight === "bold" ? 700 : 500,
                                        fontFamily: "FliminiMono, monospace",
                                      }}
                                      className="truncate text-[4.5px] tracking-[0.1em] uppercase leading-none"
                                    >
                                      {rebateSpec.topText}
                                    </span>
                                  )}

                                <div
                                  style={{
                                    position: "absolute",
                                    top: `${frameTopPct}%`,
                                    left: `${leftPct}%`,
                                    width: `${frameWidthPct}%`,
                                    height: `${frameHeightPct}%`,
                                  }}
                                  className="overflow-hidden bg-[#08080A]"
                                >
                                  {src && (
                                    <ContactStripThumb
                                      src={src}
                                      rotation={p.rotation}
                                      keepFilmOrientation={keepFilmOrientation}
                                    />
                                  )}
                                </div>

                                {showFrameNumbers &&
                                  !rebateSpec.blankRebate &&
                                  (labels.primary || labels.secondary) && (
                                    <div
                                      style={{
                                        position: "absolute",
                                        top: `${botTextPct}%`,
                                        left: `${leftPct}%`,
                                        width: `${frameWidthPct}%`,
                                        color: rebateSpec.textColorHex,
                                        opacity: rebateSpec.textOpacity,
                                        fontWeight: rebateSpec.fontWeight === "bold" ? 700 : 500,
                                        fontFamily: "FliminiMono, monospace",
                                      }}
                                      className="flex items-center justify-between text-[4.6px] leading-none"
                                    >
                                      <span>{labels.primary}</span>
                                      <span>{labels.secondary}</span>
                                    </div>
                                  )}

                                {(rebateSpec.hasDxBarcode || rebateSpec.hasKeykodeBar) &&
                                  rebateSpec.stripePreset === "none" && (
                                    <div
                                      style={{
                                        position: "absolute",
                                        bottom: "0.5%",
                                        left: `${leftPct}%`,
                                        width: `${frameWidthPct}%`,
                                        color: rebateSpec.textColorHex,
                                        opacity: rebateSpec.textOpacity * 0.68,
                                      }}
                                      className="pointer-events-none flex items-center justify-between"
                                    >
                                      {[0, 1].map((seg) => (
                                        <span key={seg} className="flex items-center gap-[1px]">
                                          <span className="inline-block h-[1.2px] w-[3px] bg-current" />
                                          <span className="inline-block h-[1.2px] w-[1px] bg-current" />
                                          <span className="inline-block h-[1.2px] w-[2px] bg-current" />
                                          <span className="inline-block h-[1.2px] w-[1px] bg-current" />
                                          <span className="inline-block h-[1.2px] w-[2.5px] bg-current" />
                                        </span>
                                      ))}
                                    </div>
                                  )}
                              </div>
                            );
                          })}

                          {rebateSpec.stripePreset === "fuji_c200" && (
                            <div className="pointer-events-none absolute inset-x-0 bottom-[0.5%] flex flex-col gap-[0.5px]">
                              <span className="h-[1px] w-full bg-[#34A853]" />
                              <span
                                style={{
                                  backgroundImage:
                                    "repeating-linear-gradient(90deg, #D9453A 0px, #D9453A 4px, transparent 4px, transparent 7px)",
                                }}
                                className="h-[0.7px] w-full"
                              />
                              <span
                                style={{
                                  backgroundImage:
                                    "repeating-linear-gradient(90deg, #D9453A 0px, #D9453A 4px, transparent 4px, transparent 7px)",
                                }}
                                className="h-[0.7px] w-full"
                              />
                            </div>
                          )}
                          {rebateSpec.stripePreset === "fuji_superia_400" && (
                            <div className="pointer-events-none absolute inset-x-0 bottom-[0.5%] flex flex-col gap-[0.5px]">
                              <span className="h-[1px] w-full bg-[#C93B30]" />
                              <span
                                style={{
                                  backgroundImage:
                                    "repeating-linear-gradient(90deg, #34A853 0px, #34A853 4px, transparent 4px, transparent 7px)",
                                }}
                                className="h-[0.8px] w-full"
                              />
                            </div>
                          )}
                        </div>

                        {specCardMm > 0 && (
                          <div
                            style={{
                              width: `${specCardWidthPct}%`,
                              aspectRatio: `${specCardMm} / ${FILM_STRIP_H_MM}`,
                            }}
                            className="ml-auto flex shrink-0 flex-col overflow-hidden rounded-[2px] border border-white/15 bg-[#141418] shadow-sm"
                          >
                            <div
                              style={{ backgroundColor: filmAccent.color }}
                              className="h-[16%] w-full shrink-0"
                            />
                            <div className="flex flex-1 flex-col items-center justify-center px-1 text-center">
                              <span
                                style={{ fontFamily: "FliminiMono, monospace" }}
                                className="w-full truncate text-[6px] font-semibold text-[#F2F0EC] uppercase leading-tight"
                              >
                                {roll.filmStock || "35MM FILM"}
                              </span>
                              <span
                                style={{ fontFamily: "FliminiMono, monospace" }}
                                className="mt-0.5 text-[4.8px] text-[#A09D97] leading-none"
                              >
                                135 · {photos.length}EXP
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>

          <div className="flex w-[40%] flex-col justify-between overflow-y-auto p-5">
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
                  行列排布方式
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLayoutMode("auto_5rows")}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      layoutMode === "auto_5rows"
                        ? "border-[#0A84FF] bg-[#0A84FF]/16 text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                    }`}
                  >
                    <div className="text-[12px] font-medium">5 行均衡</div>
                    <div className="mt-0.5 text-[11px] opacity-75">
                      前排略多（如 {buckets.join("+")}）
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode("fixed")}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      layoutMode === "fixed"
                        ? "border-[#0A84FF] bg-[#0A84FF]/16 text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                    }`}
                  >
                    <div className="text-[12px] font-medium">固定每行列数</div>
                    <div className="mt-0.5 text-[11px] opacity-75">自定义每行 5～8 张</div>
                  </button>
                </div>

                {layoutMode === "fixed" && (
                  <div className="mt-2 flex items-center gap-1.5">
                    {[5, 6, 7, 8].map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setColumns(c)}
                        className={`flex-1 rounded-lg border py-1 text-[11.5px] font-medium tabular-nums transition ${
                          columns === c
                            ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                            : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {c} 列
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
                  印样纸底色
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {PAPER_THEMES.map((t) => (
                    <button
                      key={t.hex}
                      type="button"
                      onClick={() => setPaperColor(t.hex)}
                      className={`flex items-center justify-center gap-1.5 rounded-xl border py-1.5 text-[11.5px] transition ${
                        paperColor === t.hex
                          ? "border-[#0A84FF] bg-[#0A84FF]/16 text-white"
                          : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                      }`}
                    >
                      <span
                        style={{ backgroundColor: t.hex }}
                        className="h-3 w-3 rounded-full border border-white/25"
                      />
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={showHeader}
                    onChange={(e) => setShowHeader(e.target.checked)}
                    className="accent-[#0A84FF]"
                  />
                  顶部卷标
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={showFrameNumbers}
                    onChange={(e) => setShowFrameNumbers(e.target.checked)}
                    className="accent-[#0A84FF]"
                  />
                  片边编号
                </label>
                <label
                  title="保持 135 底片横向构图，铺满 3:2 画面"
                  className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--text-primary)]"
                >
                  <input
                    type="checkbox"
                    checked={keepFilmOrientation}
                    onChange={(e) => setKeepFilmOrientation(e.target.checked)}
                    className="accent-[#0A84FF]"
                  />
                  真实底片横排（竖图平躺）
                </label>
                <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--text-primary)]">
                  <input
                    type="checkbox"
                    checked={showLeaderAndCanister}
                    onChange={(e) => setShowLeaderAndCanister(e.target.checked)}
                    className="accent-[#0A84FF]"
                  />
                  右下角胶卷信息铭牌
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">成图宽度</label>
                  <div className="grid grid-cols-2 gap-1">
                    {[
                      { w: 2560, label: "2.5K" },
                      { w: 3840, label: "4K 超清" },
                    ].map((opt) => (
                      <button
                        key={opt.w}
                        type="button"
                        onClick={() => setCanvasWidth(opt.w)}
                        className={`rounded-lg border py-1.5 text-[11.5px] font-medium transition ${
                          canvasWidth === opt.w
                            ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                            : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-muted)]">格式</label>
                  <div className="grid grid-cols-2 gap-1">
                    {(["jpg", "png"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setFormat(fmt)}
                        className={`rounded-lg border py-1.5 text-[11.5px] font-medium uppercase transition ${
                          format === fmt
                            ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                            : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">文件名</label>
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  className="h-8 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[12px] text-[var(--text-muted)]">保存位置</span>
                  <button
                    type="button"
                    onClick={handleChooseDir}
                    className="flex items-center gap-1 text-[11.5px] text-[#0A84FF] hover:underline"
                  >
                    <FolderOpen className="h-3 w-3" />
                    更改
                  </button>
                </div>
                <input
                  type="text"
                  value={outputDir}
                  onChange={(e) => setOutputDir(e.target.value)}
                  className="h-8 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                />
              </div>
            </div>

            <div className="mt-4 space-y-2 border-t border-[var(--border-subtle)] pt-3">
              {savedPath && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#30D158]/15 px-3 py-2 text-[11.5px] text-[#30D158]">
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">已导出至 {savedPath}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => invoke("reveal_in_explorer", { path: savedPath }).catch(() => {})}
                    className="shrink-0 rounded-md border border-[#30D158]/40 bg-[#30D158]/10 px-2 py-0.5 text-[11px] font-medium text-[#30D158] transition hover:bg-[#30D158]/20"
                  >
                    显示文件
                  </button>
                </div>
              )}
              {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}
              <button
                type="button"
                disabled={exporting || photos.length === 0}
                onClick={handleExport}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#0A84FF] text-[13px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                {exporting ? "多核拼图生成中..." : `导出 ${format.toUpperCase()} 接触印样`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
