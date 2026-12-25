import { useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  BookmarkPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FolderOpen,
  Frame,
  ImagePlus,
  Maximize2,
  Minimize2,
  Stamp,
  Trash2,
  X,
} from "lucide-react";
import ColorGradeFilter from "./ColorGradeFilter";
import { loadAppSettings } from "../settings";
import {
  formatFrameRebateLabels,
  resolveFilmRebateSpec,
} from "../data/filmRebates";
import {
  computeStraightenScale,
  getBrandAccent,
  hasColorEdits,
  parsePhotoEdit,
  PhotoItem,
  RollSummary,
} from "../types";

interface ExportModalProps {
  roll: RollSummary;
  allPhotos: PhotoItem[];
  filteredPhotos: PhotoItem[];
  selectedPhotos: PhotoItem[];
  libraryRoot: string | null;
  onClose: () => void;
}

interface ExportProgressEvent {
  done: number;
  total: number;
  currentFile: string;
  finished: boolean;
  outputDir: string;
  error: string | null;
}

type ExportScope = "selected" | "picked" | "filtered" | "all";
type BorderStyle = "uniform" | "polaroid" | "ratio_3_4" | "ratio_1_1" | "ratio_4_5";
type WatermarkStyle =
  | "split_bar"
  | "gallery"
  | "polaroid"
  | "film_rebate"
  | "sprocket_135"
  | "rebate_120"
  | "editorial";

interface BorderConfig {
  enabled: boolean;
  style: BorderStyle;
  color: string;
  paddingPct: number;
}

interface WatermarkConfig {
  enabled: boolean;
  style: WatermarkStyle;
  showCamera: boolean;
  showLens: boolean;
  showFilm: boolean;
  showAccentBar: boolean;
  filmBadgeHex: string;
  customNote: string;
  customEmblemPath: string | null;
  emblemAutoInvert: boolean;
}

interface CustomEmblemEntry {
  id: string;
  name: string;
  path: string;
}

interface ExportTemplate {
  id: string;
  name: string;
  format: "jpg" | "png";
  quality: number;
  maxLongEdge: number;
  namingRule: "roll_seq" | "original";
  writeExif: boolean;
  border: BorderConfig;
  watermark: Omit<WatermarkConfig, "filmBadgeHex">;
}

const BORDER_STYLES: { key: BorderStyle; label: string }[] = [
  { key: "uniform", label: "等宽边" },
  { key: "polaroid", label: "拍立得宽底" },
  { key: "ratio_3_4", label: "竖图 3:4" },
  { key: "ratio_1_1", label: "朋友圈 1:1" },
  { key: "ratio_4_5", label: "4:5" },
];

const WATERMARK_STYLES: { key: WatermarkStyle; label: string }[] = [
  { key: "split_bar", label: "极简双栏" },
  { key: "gallery", label: "留白卡纸" },
  { key: "polaroid", label: "拍立得宽底" },
  { key: "sprocket_135", label: "135 齿孔底片" },
  { key: "rebate_120", label: "120 中画幅底片" },
  { key: "film_rebate", label: "底片边码" },
  { key: "editorial", label: "杂志题注" },
];

const PAPER_COLORS: { hex: string; label: string }[] = [
  { hex: "#FFFFFF", label: "纯白" },
  { hex: "#F7F4EE", label: "米白" },
  { hex: "#121212", label: "黑色" },
];

function safeFolderSegment(raw: string): string {
  const cleaned = raw.trim().replace(/[<>:"/\\|?*]+/g, "_");
  return cleaned || "Roll";
}

function getPaperTokens(hex: string) {
  const clean = hex.trim().toLowerCase();
  const m = /^#([0-9a-f]{6})$/.exec(clean);
  if (m) {
    const r = parseInt(m[1].slice(0, 2), 16);
    const g = parseInt(m[1].slice(2, 4), 16);
    const b = parseInt(m[1].slice(4, 6), 16);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum < 90) {
      return {
        bg: `#${m[1]}`,
        primary: "#F2F0EC",
        secondary: "#A09D97",
        muted: "#73706B",
        isDark: true,
      };
    }
    if (r > 240 && b < 245 && r > b) {
      return {
        bg: `#${m[1]}`,
        primary: "#262320",
        secondary: "#6E6860",
        muted: "#8A837A",
        isDark: false,
      };
    }
    return {
      bg: `#${m[1]}`,
      primary: "#1A1A1A",
      secondary: "#666666",
      muted: "#8C8C8C",
      isDark: false,
    };
  }
  return {
    bg: "#FFFFFF",
    primary: "#1A1A1A",
    secondary: "#666666",
    muted: "#8C8C8C",
    isDark: false,
  };
}

function sanitizeSvgString(rawSvg: string): string {
  return rawSvg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript:/gi, "");
}

async function rasterizeFileToPngBase64(file: File): Promise<string> {
  const isSvg = file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");
  let dataUrl: string;

  if (isSvg) {
    const raw = await file.text();
    const safe = sanitizeSvgString(raw);
    const blob = new Blob([safe], { type: "image/svg+xml;charset=utf-8" });
    dataUrl = URL.createObjectURL(blob);
  } else {
    dataUrl = URL.createObjectURL(file);
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("无法解析该徽标图片文件"));
      el.src = dataUrl;
    });

    const maxDim = 512;
    const nw = img.naturalWidth || 256;
    const nh = img.naturalHeight || 256;
    const scale = Math.min(1, maxDim / Math.max(nw, nh));
    const cw = Math.max(16, Math.round(nw * scale));
    const ch = Math.max(16, Math.round(nh * scale));

    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 初始化失败");
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(dataUrl);
  }
}

export default function ExportModal({
  roll,
  allPhotos,
  filteredPhotos,
  selectedPhotos,
  libraryRoot,
  onClose,
}: ExportModalProps) {
  const pickedPhotos = useMemo(
    () => allPhotos.filter((p) => p.pickStatus === "picked"),
    [allPhotos]
  );
  const filmAccent = useMemo(() => getBrandAccent(roll.filmStock), [roll.filmStock]);

  const [scope, setScope] = useState<ExportScope>(
    selectedPhotos.length > 0
      ? "selected"
      : pickedPhotos.length > 0
      ? "picked"
      : "filtered"
  );
  const [format, setFormat] = useState<"jpg" | "png">(() => loadAppSettings().defaultExportFormat);
  const [quality, setQuality] = useState<number>(() => loadAppSettings().defaultExportQuality);
  const [maxLongEdge, setMaxLongEdge] = useState<number>(0);
  const [namingRule, setNamingRule] = useState<"roll_seq" | "original">("roll_seq");
  const [writeExif, setWriteExif] = useState<boolean>(() => loadAppSettings().defaultWriteExif);
  const [border, setBorder] = useState<BorderConfig>({
    enabled: false,
    style: "uniform",
    color: "#FFFFFF",
    paddingPct: 7,
  });
  const [watermark, setWatermark] = useState<WatermarkConfig>({
    enabled: false,
    style: "split_bar",
    showCamera: true,
    showLens: true,
    showFilm: true,
    showAccentBar: true,
    filmBadgeHex: filmAccent.color,
    customNote: "",
    customEmblemPath: null,
    emblemAutoInvert: true,
  });

  const [emblems, setEmblems] = useState<CustomEmblemEntry[]>([]);
  const [templates, setTemplates] = useState<ExportTemplate[]>([]);
  const [savingTpl, setSavingTpl] = useState(false);
  const [tplName, setTplName] = useState("");
  const emblemInputRef = useRef<HTMLInputElement>(null);

  const [outputDir, setOutputDir] = useState<string>(() => {
    const base = libraryRoot ? `${libraryRoot}\\Exports` : "D:\\FliminiLibrary\\Exports";
    return `${base}\\${safeFolderSegment(roll.title)}`;
  });
  const [previewIdx, setPreviewIdx] = useState(0);
  const [previewNat, setPreviewNat] = useState<{ w: number; h: number }>({ w: 1500, h: 1000 });
  const [previewBg, setPreviewBg] = useState<"studio" | "light">("studio");
  const [maximized, setMaximized] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgressEvent | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    invoke<CustomEmblemEntry[]>("list_custom_emblems")
      .then(setEmblems)
      .catch(() => {});
    invoke<string>("get_export_templates")
      .then((raw) => {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) setTemplates(parsed);
        } catch {
          setTemplates([]);
        }
      })
      .catch(() => {});
  }, []);

  const targetPhotos = useMemo(() => {
    if (scope === "selected") return selectedPhotos;
    if (scope === "picked") return pickedPhotos;
    if (scope === "filtered") return filteredPhotos;
    return allPhotos;
  }, [scope, selectedPhotos, pickedPhotos, filteredPhotos, allPhotos]);

  useEffect(() => {
    setPreviewIdx(0);
  }, [scope]);

  useEffect(() => {
    let unlisten: (() => void) | null = null;
    listen<ExportProgressEvent>("export-progress", (ev) => {
      setProgress(ev.payload);
      if (ev.payload.finished) {
        setExporting(false);
        if (ev.payload.error) {
          setError(ev.payload.error);
        }
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  const previewPhoto = targetPhotos[previewIdx] ?? null;
  const previewEdit = useMemo(
    () => parsePhotoEdit(previewPhoto?.editJson),
    [previewPhoto?.editJson]
  );
  const previewSrc = previewPhoto?.previewPath
    ? convertFileSrc(previewPhoto.previewPath)
    : previewPhoto?.thumbPath
    ? convertFileSrc(previewPhoto.thumbPath)
    : null;

  const rebate135Spec = useMemo(
    () => resolveFilmRebateSpec(watermark.showFilm ? roll.filmStock : "", "135"),
    [watermark.showFilm, roll.filmStock]
  );
  const rebate120Spec = useMemo(
    () => resolveFilmRebateSpec(watermark.showFilm ? roll.filmStock : "", "120"),
    [watermark.showFilm, roll.filmStock]
  );

  const activePaperHex =
    watermark.enabled && watermark.style === "sprocket_135"
      ? rebate135Spec.rebateBgHex
      : watermark.enabled && watermark.style === "rebate_120"
      ? rebate120Spec.rebateBgHex
      : watermark.enabled && watermark.style === "film_rebate"
      ? "#121212"
      : border.color;
  const paperTokens = useMemo(() => getPaperTokens(activePaperHex), [activePaperHex]);

  const previewLayout = useMemo(() => {
    if (!previewPhoto) return null;
    const isQuarter = previewPhoto.rotation % 180 !== 0;
    const dispW = isQuarter ? previewNat.h : previewNat.w;
    const dispH = isQuarter ? previewNat.w : previewNat.h;
    const pw = Math.max(10, dispW * previewEdit.cropW);
    const ph = Math.max(10, dispH * previewEdit.cropH);

    const longEdge = Math.max(pw, ph);
    const shortEdge = Math.min(pw, ph);
    const aspect = longEdge / Math.max(1, shortEdge);
    const scaleRef = aspect > 2.2 ? Math.min(longEdge, shortEdge * 1.8) : longEdge;
    const padPct = border.enabled ? border.paddingPct : 5;
    const basePad = Math.max(14, Math.round(scaleRef * (padPct / 100)));

    let canvasW = pw;
    let canvasH = ph;
    let ox = 0;
    let oy = 0;

    if (watermark.enabled) {
      if (watermark.style === "split_bar") {
        const side = border.enabled ? Math.round(basePad * 0.65) : 0;
        const footerH = Math.max(48, Math.round(scaleRef * 0.115));
        canvasW = pw + side * 2;
        canvasH = ph + side + footerH;
        ox = side;
        oy = side;
      } else if (watermark.style === "gallery") {
        const side = Math.max(basePad, Math.round(scaleRef * 0.08));
        const bottom = Math.max(Math.round(side * 1.9), Math.round(scaleRef * 0.145));
        canvasW = pw + side * 2;
        canvasH = ph + side + bottom;
        ox = side;
        oy = side;
      } else if (watermark.style === "polaroid") {
        const side = Math.max(24, Math.round(scaleRef * 0.065));
        const bottom = Math.max(80, Math.round(scaleRef * 0.22));
        canvasW = pw + side * 2;
        canvasH = ph + side + bottom;
        ox = side;
        oy = side;
      } else if (watermark.style === "film_rebate") {
        const side = Math.max(12, Math.round(scaleRef * 0.032));
        const top = Math.max(32, Math.round(scaleRef * 0.072));
        canvasW = pw + side * 2;
        canvasH = ph + top * 2;
        ox = side;
        oy = top;
      } else if (watermark.style === "sprocket_135") {
        const longLen = Math.max(pw, ph);
        const mm = longLen / 36.0;
        const side = Math.max(10, Math.round(mm * 1.0));
        const band = Math.max(48, Math.round(mm * 5.5));
        if (ph > pw) {
          canvasW = pw + band * 2;
          canvasH = ph + side * 2;
          ox = band;
          oy = side;
        } else {
          canvasW = pw + side * 2;
          canvasH = ph + band * 2;
          ox = side;
          oy = band;
        }
      } else if (watermark.style === "rebate_120") {
        const shortLen = Math.min(pw, ph);
        const side = Math.max(12, Math.round(shortLen * 0.028));
        const band = Math.max(32, Math.round(shortLen * 0.068));
        if (ph > pw) {
          canvasW = pw + band * 2;
          canvasH = ph + side * 2;
          ox = band;
          oy = side;
        } else {
          canvasW = pw + side * 2;
          canvasH = ph + band * 2;
          ox = side;
          oy = band;
        }
      } else if (watermark.style === "editorial") {
        const side = Math.max(basePad, Math.round(scaleRef * 0.06));
        const bottom = Math.max(56, Math.round(scaleRef * 0.14));
        canvasW = pw + side * 2;
        canvasH = ph + side + bottom;
        ox = side;
        oy = side;
      }
    } else if (border.enabled) {
      if (border.style === "polaroid") {
        canvasW = pw + basePad * 2;
        canvasH = ph + basePad + basePad * 2.8;
        ox = basePad;
        oy = basePad;
      } else if (
        border.style === "ratio_3_4" ||
        border.style === "ratio_1_1" ||
        border.style === "ratio_4_5"
      ) {
        const targetRatio =
          border.style === "ratio_3_4" ? 3 / 4 : border.style === "ratio_4_5" ? 4 / 5 : 1;
        const minW = pw + basePad * 2;
        const minH = ph + basePad * 2;
        if (minW / minH > targetRatio) {
          canvasW = minW;
          canvasH = minW / targetRatio;
        } else {
          canvasH = minH;
          canvasW = minH * targetRatio;
        }
        ox = (canvasW - pw) / 2;
        oy = (canvasH - ph) / 2;
      } else {
        canvasW = pw + basePad * 2;
        canvasH = ph + basePad * 2;
        ox = basePad;
        oy = basePad;
      }
    }

    const maxBoxW = maximized ? Math.max(520, window.innerWidth * 0.52) : 410;
    const maxBoxH = maximized ? Math.max(520, window.innerHeight - 190) : 440;
    const scale = Math.min(maxBoxW / canvasW, maxBoxH / canvasH);
    const fullDispW = dispW * scale;
    const fullDispH = dispH * scale;
    return {
      canvasW: Math.round(canvasW * scale),
      canvasH: Math.round(canvasH * scale),
      photoW: Math.round(pw * scale),
      photoH: Math.round(ph * scale),
      offsetX: Math.round(ox * scale),
      offsetY: Math.round(oy * scale),
      fullDispW,
      fullDispH,
      unrotW: isQuarter ? fullDispH : fullDispW,
      unrotH: isQuarter ? fullDispW : fullDispH,
      scaleRefPx: scaleRef * scale,
    };
  }, [previewPhoto, previewNat, previewEdit.cropW, previewEdit.cropH, border, watermark, maximized]);

  const sampleFileName = useMemo(() => {
    const ext = format === "png" ? "png" : "jpg";
    if (!previewPhoto) return `export.${ext}`;
    if (namingRule === "original") {
      const stem = previewPhoto.fileName.replace(/\.[^.]+$/, "");
      return `${stem}.${ext}`;
    }
    const ym = new Date().toISOString().slice(0, 7);
    const label = safeFolderSegment(roll.filmStock || roll.title).replace(/\s+/g, "_");
    return `${ym}_${label}_${String(previewIdx + 1).padStart(3, "0")}.${ext}`;
  }, [format, namingRule, previewPhoto, previewIdx, roll.filmStock, roll.title]);

  const handleChooseOutputDir = async () => {
    const picked = await open({
      directory: true,
      multiple: false,
      title: "选择导出目标文件夹",
    });
    if (picked && typeof picked === "string") {
      setOutputDir(picked);
    }
  };

  const handleImportEmblem = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      setError(null);
      const pngBase64 = await rasterizeFileToPngBase64(file);
      const label = file.name.replace(/\.[^.]+$/, "").slice(0, 24) || "自定义徽标";
      const created = await invoke<CustomEmblemEntry>("save_custom_emblem", {
        name: label,
        pngBase64,
      });
      setEmblems((prev) => [...prev, created]);
      setWatermark((w) => ({ ...w, customEmblemPath: created.path }));
    } catch (err) {
      setError(String(err));
    }
  };

  const handleDeleteEmblem = async (entry: CustomEmblemEntry) => {
    try {
      await invoke("delete_custom_emblem", { id: entry.id });
      setEmblems((prev) => prev.filter((x) => x.id !== entry.id));
      if (watermark.customEmblemPath === entry.path) {
        setWatermark((w) => ({ ...w, customEmblemPath: null }));
      }
    } catch (err) {
      setError(String(err));
    }
  };

  const handleSaveTemplate = async () => {
    const name = tplName.trim();
    if (!name) return;
    const { filmBadgeHex: _ignored, ...wmRest } = watermark;
    const next: ExportTemplate = {
      id: `${Date.now()}`,
      name,
      format,
      quality,
      maxLongEdge,
      namingRule,
      writeExif,
      border,
      watermark: wmRest,
    };
    const updated = [...templates, next];
    setTemplates(updated);
    setTplName("");
    setSavingTpl(false);
    await invoke("save_export_templates", { templatesJson: JSON.stringify(updated) }).catch(
      () => {}
    );
  };

  const handleApplyTemplate = (tpl: ExportTemplate) => {
    setFormat(tpl.format);
    setQuality(tpl.quality);
    setMaxLongEdge(tpl.maxLongEdge);
    setNamingRule(tpl.namingRule);
    setWriteExif(tpl.writeExif);
    setBorder(tpl.border);
    setWatermark({ ...tpl.watermark, filmBadgeHex: filmAccent.color });
  };

  const handleDeleteTemplate = async (id: string) => {
    const updated = templates.filter((t) => t.id !== id);
    setTemplates(updated);
    await invoke("save_export_templates", { templatesJson: JSON.stringify(updated) }).catch(
      () => {}
    );
  };

  const handleStartExport = async () => {
    if (targetPhotos.length === 0) {
      setError("当前导出范围内没有照片。");
      return;
    }
    setExporting(true);
    setError(null);
    setProgress({
      done: 0,
      total: targetPhotos.length,
      currentFile: "",
      finished: false,
      outputDir,
      error: null,
    });
    try {
      const activeRebateSpec =
        watermark.enabled && watermark.style === "sprocket_135"
          ? resolveFilmRebateSpec(watermark.showFilm ? roll.filmStock : "", "135")
          : watermark.enabled && watermark.style === "rebate_120"
          ? resolveFilmRebateSpec(watermark.showFilm ? roll.filmStock : "", "120")
          : null;

      await invoke<number>("export_roll_photos", {
        request: {
          rollId: roll.id,
          photoIds: targetPhotos.map((p) => p.id),
          outputDir,
          format,
          quality,
          maxLongEdge,
          namingRule,
          writeExif,
          border,
          watermark: {
            ...watermark,
            rebateSpec: activeRebateSpec,
          },
        },
      });
    } catch (err) {
      setExporting(false);
      setError(String(err));
    }
  };

  const exifSummary = [
    roll.camera && `机身: ${roll.camera}`,
    roll.lens && `镜头: ${roll.lens}`,
    roll.filmStock && `胶卷: ${roll.filmStock}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const activeEmblemSrc = watermark.customEmblemPath
    ? convertFileSrc(watermark.customEmblemPath)
    : null;

  const camText = watermark.showCamera ? roll.camera.trim() : "";
  const lensText = watermark.showLens ? roll.lens.trim() : "";
  const filmText = watermark.showFilm ? roll.filmStock.trim() : "";
  const noteText = watermark.customNote.trim();
  const frameNum = previewPhoto?.frameIndex ?? 1;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md transition-all ${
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
            <Download className="h-4 w-4 text-[#0A84FF]" />
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              批量导出照片（{targetPhotos.length} 张）
            </h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              title={maximized ? "还原窗口大小" : "最大化预览窗口"}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              {maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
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
              backgroundColor: previewBg === "light" ? "#D6D5D0" : "#2A2A31",
              backgroundImage:
                previewBg === "light"
                  ? "radial-gradient(rgba(0,0,0,0.08) 1px, transparent 1px)"
                  : "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
            className="relative flex w-[52%] flex-col items-center justify-between border-r border-[var(--border-subtle)] p-5 transition-colors duration-200"
          >
            <div className="absolute top-3 right-3 z-20 flex items-center gap-0.5 rounded-full border border-black/15 bg-black/45 p-0.5 text-[11px] text-white/80 backdrop-blur-md">
              <button
                type="button"
                onClick={() => setPreviewBg("studio")}
                className={`rounded-full px-2 py-0.5 transition ${
                  previewBg === "studio" ? "bg-white/20 text-white" : "text-white/60 hover:text-[var(--text-primary)]"
                }`}
              >
                中灰台面
              </button>
              <button
                type="button"
                onClick={() => setPreviewBg("light")}
                className={`rounded-full px-2 py-0.5 transition ${
                  previewBg === "light" ? "bg-white text-black" : "text-white/60 hover:text-[var(--text-primary)]"
                }`}
              >
                浅灰台面
              </button>
            </div>
            <ColorGradeFilter id="flimini-grade-export" edit={previewEdit} />
            <div className="flex w-full flex-1 items-center justify-center overflow-hidden">
              {previewSrc && previewPhoto && previewLayout ? (
                (() => {
                  const aspect = previewLayout.fullDispW / Math.max(1, previewLayout.fullDispH);
                  const sScale = computeStraightenScale(previewEdit.straighten, aspect);
                  const fx = previewEdit.flipH ? -1 : 1;
                  const fy = previewEdit.flipV ? -1 : 1;
                  const cropOffsetX = -previewEdit.cropX * previewLayout.fullDispW;
                  const cropOffsetY = -previewEdit.cropY * previewLayout.fullDispH;
                  const footerTop = previewLayout.offsetY + previewLayout.photoH;
                  const footerH = Math.max(18, previewLayout.canvasH - footerTop);
                  const sRef = previewLayout.scaleRefPx;

                  return (
                    <div
                      style={{
                        width: previewLayout.canvasW,
                        height: previewLayout.canvasH,
                        backgroundColor:
                          border.enabled || watermark.enabled ? paperTokens.bg : "transparent",
                      }}
                      className="relative overflow-hidden rounded-[2px] ring-1 ring-white/15 shadow-[0_18px_48px_rgba(0,0,0,0.55)] transition-all duration-150"
                    >
                      <div
                        style={{
                          position: "absolute",
                          left: previewLayout.offsetX,
                          top: previewLayout.offsetY,
                          width: previewLayout.photoW,
                          height: previewLayout.photoH,
                          overflow: "hidden",
                        }}
                      >
                        <div
                          style={{
                            position: "relative",
                            left: cropOffsetX,
                            top: cropOffsetY,
                            width: previewLayout.fullDispW,
                            height: previewLayout.fullDispH,
                          }}
                        >
                          <img
                            src={previewSrc}
                            alt=""
                            onLoad={(e) => {
                              const img = e.currentTarget;
                              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                                setPreviewNat({ w: img.naturalWidth, h: img.naturalHeight });
                              }
                            }}
                            style={{
                              position: "absolute",
                              left: "50%",
                              top: "50%",
                              width: previewLayout.unrotW,
                              height: previewLayout.unrotH,
                              maxWidth: "none",
                              maxHeight: "none",
                              transform: `translate(-50%, -50%) rotate(${previewPhoto.rotation + previewEdit.straighten}deg) scale(${sScale * fx}, ${sScale * fy})`,
                              filter:
                                hasColorEdits(previewEdit) &&
                                (Boolean(previewPhoto?.previewPath) ||
                                  !previewSrc?.includes("rendered_thumb"))
                                  ? "url(#flimini-grade-export)"
                                  : undefined,
                            }}
                            className="object-fill"
                          />
                        </div>
                      </div>

                      {watermark.enabled && watermark.style === "split_bar" && (
                        <div
                          style={{
                            position: "absolute",
                            left: 0,
                            right: 0,
                            top: footerTop,
                            height: footerH,
                            paddingLeft: Math.max(previewLayout.offsetX, sRef * 0.04),
                            paddingRight: Math.max(previewLayout.offsetX, sRef * 0.04),
                          }}
                          className="flex items-center justify-between"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {activeEmblemSrc && (
                              <img
                                src={activeEmblemSrc}
                                alt=""
                                style={{
                                  maxHeight: Math.max(12, footerH * 0.5),
                                  maxWidth: Math.max(24, sRef * 0.14),
                                  filter:
                                    paperTokens.isDark && watermark.emblemAutoInvert
                                      ? "invert(1)"
                                      : undefined,
                                }}
                                className="shrink-0 object-contain"
                              />
                            )}
                            <div className="min-w-0 leading-tight">
                              <div
                                style={{
                                  color: paperTokens.primary,
                                  fontFamily: "FliminiSans, sans-serif",
                                  fontWeight: 600,
                                  fontSize: Math.max(7, sRef * 0.024),
                                  letterSpacing: "0.05em",
                                }}
                                className="truncate uppercase"
                              >
                                {camText || roll.title || "FLIMINI ARCHIVE"}
                              </div>
                              {(lensText || noteText) && (
                                <div
                                  style={{
                                    color: paperTokens.secondary,
                                    fontFamily: "FliminiMono, monospace",
                                    fontSize: Math.max(6, sRef * 0.0155),
                                  }}
                                  className="truncate"
                                >
                                  {lensText || noteText}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5 text-right">
                            {watermark.showAccentBar && (
                              <span
                                style={{
                                  width: Math.max(2, sRef * 0.005),
                                  height: Math.max(12, sRef * 0.044),
                                  backgroundColor: watermark.filmBadgeHex,
                                }}
                                className="shrink-0 rounded-[1px]"
                              />
                            )}
                            <div className="leading-tight">
                              <div
                                style={{
                                  color: paperTokens.primary,
                                  fontFamily: "FliminiSans, sans-serif",
                                  fontWeight: 600,
                                  fontSize: Math.max(6.5, sRef * 0.021),
                                  letterSpacing: "0.04em",
                                }}
                                className="uppercase"
                              >
                                {filmText || "35MM FILM"}
                              </div>
                              <div
                                style={{
                                  color: paperTokens.muted,
                                  fontFamily: "FliminiMono, monospace",
                                  fontSize: Math.max(5.5, sRef * 0.0145),
                                }}
                              >
                                {noteText && lensText
                                  ? noteText
                                  : `FRAME ${String(frameNum).padStart(2, "0")}A`}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {watermark.enabled && watermark.style === "gallery" && (
                        <div
                          style={{
                            position: "absolute",
                            left: 0,
                            right: 0,
                            top: footerTop,
                            height: footerH,
                          }}
                          className="flex flex-col items-center justify-center px-3 text-center"
                        >
                          {watermark.showAccentBar && (
                            <span
                              style={{
                                width: Math.max(10, sRef * 0.036),
                                height: Math.max(1.5, sRef * 0.003),
                                backgroundColor: watermark.filmBadgeHex,
                                marginBottom: Math.max(3, sRef * 0.012),
                              }}
                            />
                          )}
                          <div
                            style={{
                              color: paperTokens.primary,
                              fontFamily: "FliminiSerif, serif",
                              fontSize: Math.max(8, sRef * 0.025),
                            }}
                            className="truncate"
                          >
                            {filmText || roll.title}
                          </div>
                          {[camText, lensText, noteText].filter(Boolean).length > 0 && (
                            <div
                              style={{
                                color: paperTokens.secondary,
                                fontFamily: "FliminiMono, monospace",
                                fontSize: Math.max(5.5, sRef * 0.0145),
                                letterSpacing: "0.14em",
                              }}
                              className="mt-0.5 truncate uppercase"
                            >
                              {[camText, lensText, noteText].filter(Boolean).join("  ·  ")}
                            </div>
                          )}
                        </div>
                      )}

                      {watermark.enabled && watermark.style === "polaroid" && (
                        <div
                          style={{
                            position: "absolute",
                            left: 0,
                            right: 0,
                            top: footerTop,
                            height: footerH,
                          }}
                          className="flex flex-col items-center justify-center px-4 text-center"
                        >
                          <div
                            style={{
                              color: paperTokens.primary,
                              fontFamily: "FliminiSerif, serif",
                              fontSize: Math.max(8.5, sRef * 0.026),
                            }}
                            className="truncate"
                          >
                            {noteText || filmText || roll.title}
                          </div>
                          <div
                            style={{
                              color: paperTokens.muted,
                              fontFamily: "FliminiMono, monospace",
                              fontSize: Math.max(5.5, sRef * 0.015),
                              letterSpacing: "0.1em",
                            }}
                            className="mt-1 truncate uppercase"
                          >
                            {[camText, noteText ? filmText : ""].filter(Boolean).join("  /  ")}
                          </div>
                        </div>
                      )}

                      {watermark.enabled && watermark.style === "film_rebate" && (
                        <>
                          <div
                            style={{
                              position: "absolute",
                              left: previewLayout.offsetX + 4,
                              right: previewLayout.offsetX + 4,
                              top: 0,
                              height: previewLayout.offsetY,
                              color: "#E5A93B",
                              fontFamily: "FliminiMono, monospace",
                              fontSize: Math.max(6, sRef * 0.02),
                              letterSpacing: "0.15em",
                            }}
                            className="flex items-center justify-between uppercase"
                          >
                            <span className="truncate">
                              {String(frameNum).padStart(2, "0")}A {filmText}
                            </span>
                            <span className="shrink-0 opacity-75">
                              ▶ {String(frameNum).padStart(2, "0")}
                            </span>
                          </div>
                          <div
                            style={{
                              position: "absolute",
                              left: previewLayout.offsetX + 4,
                              right: previewLayout.offsetX + 4,
                              top: footerTop,
                              height: footerH,
                              color: "#B08436",
                              fontFamily: "FliminiMono, monospace",
                              fontSize: Math.max(5.5, sRef * 0.017),
                              letterSpacing: "0.12em",
                            }}
                            className="flex items-center justify-between uppercase"
                          >
                            <span className="truncate">
                              {[camText, lensText].filter(Boolean).join(" · ")}
                            </span>
                            <span className="shrink-0">
                              {noteText || "FLIMINI DARKROOM"}
                            </span>
                          </div>
                        </>
                      )}

                      {watermark.enabled && watermark.style === "sprocket_135" && (() => {
                        const isPortrait = previewLayout.photoH > previewLayout.photoW;
                        const holes = Array.from({ length: 9 }, (_, i) => i);
                        const spec = rebate135Spec;
                        const labels = formatFrameRebateLabels(spec, frameNum);
                        const txtStyle = {
                          color: spec.textColorHex,
                          opacity: spec.textOpacity,
                          fontWeight: spec.fontWeight === "bold" ? 700 : 600,
                          fontFamily: "FliminiMono, monospace",
                        } as const;
                        if (isPortrait) {
                          const bandW = previewLayout.offsetX;
                          const mm = previewLayout.photoH / 36.0;
                          const holeW = Math.max(5, mm * 2.8);
                          const holeH = Math.max(3.6, mm * 1.98);
                          const holeR = Math.max(1.2, mm * 0.5);
                          const edgePx = Math.max(2.5, mm * 1.15);
                          const adjPitch = previewLayout.canvasH / 8.0;
                          const rightLeft = previewLayout.offsetX + previewLayout.photoW;
                          return (
                            <>
                              <div
                                style={{
                                  position: "absolute",
                                  left: 0,
                                  top: 0,
                                  bottom: 0,
                                  width: bandW,
                                }}
                                className="overflow-hidden"
                              >
                                {spec.stripePreset === "fuji_c200" && (
                                  <div className="pointer-events-none absolute inset-y-0 left-[1px] flex gap-[0.8px]">
                                    <span className="h-full w-[1.3px] bg-[#34A853]" />
                                    <span
                                      style={{
                                        backgroundImage:
                                          "repeating-linear-gradient(180deg, #D9453A 0px, #D9453A 6px, transparent 6px, transparent 10px)",
                                      }}
                                      className="h-full w-[1px]"
                                    />
                                    <span
                                      style={{
                                        backgroundImage:
                                          "repeating-linear-gradient(180deg, #D9453A 0px, #D9453A 6px, transparent 6px, transparent 10px)",
                                      }}
                                      className="h-full w-[1px]"
                                    />
                                  </div>
                                )}
                                {spec.stripePreset === "fuji_superia_400" && (
                                  <div className="pointer-events-none absolute inset-y-0 left-[1px] flex gap-[1px]">
                                    <span className="h-full w-[1.5px] bg-[#C93B30]" />
                                    <span
                                      style={{
                                        backgroundImage:
                                          "repeating-linear-gradient(180deg, #34A853 0px, #34A853 6px, transparent 6px, transparent 11px)",
                                      }}
                                      className="h-full w-[1.2px]"
                                    />
                                  </div>
                                )}
                                {(spec.hasDxBarcode || spec.hasKeykodeBar) &&
                                  spec.stripePreset === "none" && (
                                    <div
                                      style={{
                                        top: previewLayout.offsetY + 4,
                                        bottom: previewLayout.offsetY + 4,
                                        left: 1,
                                        color: spec.textColorHex,
                                        opacity: spec.textOpacity * 0.72,
                                      }}
                                      className="pointer-events-none absolute flex flex-col items-center justify-between"
                                    >
                                      {[0, 1].map((seg) => (
                                        <span key={seg} className="flex flex-col items-center gap-[1.5px]">
                                          <span className="inline-block h-[5px] w-[2px] bg-current" />
                                          <span className="inline-block h-[1.5px] w-[2px] bg-current" />
                                          <span className="inline-block h-[3px] w-[2px] bg-current" />
                                          <span className="inline-block h-[1.5px] w-[2px] bg-current" />
                                          <span className="inline-block h-[4px] w-[2px] bg-current" />
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                {holes.map((i) => (
                                  <span
                                    key={i}
                                    style={{
                                      position: "absolute",
                                      left: edgePx,
                                      top: i * adjPitch - holeH * 0.5,
                                      width: holeW,
                                      height: holeH,
                                      borderRadius: holeR,
                                      backgroundColor: "#EEECE6",
                                    }}
                                  />
                                ))}
                                {!spec.blankRebate && (labels.primary || labels.secondary) && (
                                  <div
                                    style={{
                                      ...txtStyle,
                                      position: "absolute",
                                      right: Math.max(2, bandW * 0.06),
                                      top: previewLayout.offsetY + 4,
                                      bottom: previewLayout.offsetY + 4,
                                      fontSize: Math.max(5, bandW * 0.17),
                                      letterSpacing: "0.12em",
                                      writingMode: "vertical-rl",
                                    }}
                                    className="flex items-center justify-between uppercase leading-none"
                                  >
                                    <span className="truncate">{labels.primary}</span>
                                    <span className="shrink-0">{labels.secondary}</span>
                                  </div>
                                )}
                              </div>

                              <div
                                style={{
                                  position: "absolute",
                                  left: rightLeft,
                                  right: 0,
                                  top: 0,
                                  bottom: 0,
                                }}
                                className="overflow-hidden"
                              >
                                {spec.stripePreset === "fuji_superia_400" && (
                                  <div className="pointer-events-none absolute inset-y-0 right-[1px] flex gap-[1px]">
                                    <span
                                      style={{
                                        backgroundImage:
                                          "repeating-linear-gradient(180deg, #34A853 0px, #34A853 6px, transparent 6px, transparent 11px)",
                                      }}
                                      className="h-full w-[1.2px]"
                                    />
                                    <span className="h-full w-[1.5px] bg-[#C93B30]" />
                                  </div>
                                )}
                                {!spec.blankRebate && (spec.topText || spec.emulsionCode) && (
                                  <div
                                    style={{
                                      ...txtStyle,
                                      position: "absolute",
                                      left: Math.max(2, bandW * 0.06),
                                      top: previewLayout.offsetY + 4,
                                      bottom: previewLayout.offsetY + 4,
                                      fontSize: Math.max(5.5, bandW * 0.18),
                                      letterSpacing: "0.14em",
                                      writingMode: "vertical-rl",
                                    }}
                                    className="flex items-center justify-between uppercase leading-none"
                                  >
                                    <span className="truncate">{spec.topText}</span>
                                    {spec.emulsionCode && (
                                      <span className="shrink-0 opacity-80">{spec.emulsionCode}</span>
                                    )}
                                  </div>
                                )}
                                {holes.map((i) => (
                                  <span
                                    key={i}
                                    style={{
                                      position: "absolute",
                                      right: edgePx,
                                      top: i * adjPitch - holeH * 0.5,
                                      width: holeW,
                                      height: holeH,
                                      borderRadius: holeR,
                                      backgroundColor: "#EEECE6",
                                    }}
                                  />
                                ))}
                              </div>
                            </>
                          );
                        }

                        const bandH = previewLayout.offsetY;
                        const mm = previewLayout.photoW / 36.0;
                        const holeW = Math.max(3.6, mm * 1.98);
                        const holeH = Math.max(5, mm * 2.8);
                        const holeR = Math.max(1.2, mm * 0.5);
                        const edgePx = Math.max(2.5, mm * 1.15);
                        const adjPitch = previewLayout.canvasW / 8.0;
                        return (
                          <>
                            <div
                              style={{
                                position: "absolute",
                                left: 0,
                                right: 0,
                                top: 0,
                                height: bandH,
                              }}
                              className="overflow-hidden"
                            >
                              {spec.stripePreset === "fuji_superia_400" && (
                                <div className="pointer-events-none absolute inset-x-0 top-[1.5px] flex flex-col gap-[1px]">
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
                              {holes.map((i) => (
                                <span
                                  key={i}
                                  style={{
                                    position: "absolute",
                                    top: edgePx,
                                    left: i * adjPitch - holeW * 0.5,
                                    width: holeW,
                                    height: holeH,
                                    borderRadius: holeR,
                                    backgroundColor: "#EEECE6",
                                  }}
                                />
                              ))}
                              {!spec.blankRebate && (spec.topText || spec.emulsionCode) && (
                                <div
                                  style={{
                                    ...txtStyle,
                                    position: "absolute",
                                    left: previewLayout.offsetX + 4,
                                    right: previewLayout.offsetX + 4,
                                    bottom: Math.max(2, bandH * 0.06),
                                    fontSize: Math.max(5.5, bandH * 0.18),
                                    letterSpacing: "0.14em",
                                  }}
                                  className="flex items-center justify-between uppercase leading-none"
                                >
                                  <span className="truncate">{spec.topText}</span>
                                  {spec.emulsionCode && (
                                    <span className="shrink-0 opacity-80">{spec.emulsionCode}</span>
                                  )}
                                </div>
                              )}
                            </div>

                            <div
                              style={{
                                position: "absolute",
                                left: 0,
                                right: 0,
                                top: footerTop,
                                height: footerH,
                              }}
                              className="overflow-hidden"
                            >
                              {!spec.blankRebate && (labels.primary || labels.secondary) && (
                                <div
                                  style={{
                                    ...txtStyle,
                                    position: "absolute",
                                    left: previewLayout.offsetX + 4,
                                    right: previewLayout.offsetX + 4,
                                    top: Math.max(2, bandH * 0.06),
                                    fontSize: Math.max(5, bandH * 0.17),
                                    letterSpacing: "0.12em",
                                  }}
                                  className="flex items-center justify-between uppercase leading-none"
                                >
                                  <span className="truncate">{labels.primary}</span>
                                  <span className="shrink-0">{labels.secondary}</span>
                                </div>
                              )}
                              {holes.map((i) => (
                                <span
                                  key={i}
                                  style={{
                                    position: "absolute",
                                    bottom: edgePx,
                                    left: i * adjPitch - holeW * 0.5,
                                    width: holeW,
                                    height: holeH,
                                    borderRadius: holeR,
                                    backgroundColor: "#EEECE6",
                                  }}
                                />
                              ))}
                              {spec.stripePreset === "fuji_c200" && (
                                <div className="pointer-events-none absolute inset-x-0 bottom-[1px] flex flex-col gap-[0.8px]">
                                  <span className="h-[1.3px] w-full bg-[#34A853]" />
                                  <span
                                    style={{
                                      backgroundImage:
                                        "repeating-linear-gradient(90deg, #D9453A 0px, #D9453A 6px, transparent 6px, transparent 10px)",
                                    }}
                                    className="h-[1px] w-full"
                                  />
                                  <span
                                    style={{
                                      backgroundImage:
                                        "repeating-linear-gradient(90deg, #D9453A 0px, #D9453A 6px, transparent 6px, transparent 10px)",
                                    }}
                                    className="h-[1px] w-full"
                                  />
                                </div>
                              )}
                              {spec.stripePreset === "fuji_superia_400" && (
                                <div className="pointer-events-none absolute inset-x-0 bottom-[1px] flex flex-col gap-[1px]">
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
                              {(spec.hasDxBarcode || spec.hasKeykodeBar) &&
                                spec.stripePreset === "none" && (
                                  <div
                                    style={{
                                      left: previewLayout.offsetX + 4,
                                      right: previewLayout.offsetX + 4,
                                      bottom: 1,
                                      color: spec.textColorHex,
                                      opacity: spec.textOpacity * 0.72,
                                    }}
                                    className="pointer-events-none absolute flex items-center justify-between"
                                  >
                                    {[0, 1].map((seg) => (
                                      <span key={seg} className="flex items-center gap-[1.5px]">
                                        <span className="inline-block h-[2px] w-[5px] bg-current" />
                                        <span className="inline-block h-[2px] w-[1.5px] bg-current" />
                                        <span className="inline-block h-[2px] w-[3px] bg-current" />
                                        <span className="inline-block h-[2px] w-[1.5px] bg-current" />
                                        <span className="inline-block h-[2px] w-[4px] bg-current" />
                                      </span>
                                    ))}
                                  </div>
                                )}
                            </div>
                          </>
                        );
                      })()}

                      {watermark.enabled && watermark.style === "rebate_120" && (() => {
                        const isPortrait = previewLayout.photoH > previewLayout.photoW;
                        const spec = rebate120Spec;
                        if (spec.blankRebate) return null;
                        const labels = formatFrameRebateLabels(spec, frameNum);
                        const txtStyle = {
                          color: spec.textColorHex,
                          opacity: spec.textOpacity,
                          fontWeight: spec.fontWeight === "bold" ? 700 : 600,
                          fontFamily: "FliminiMono, monospace",
                        } as const;
                        if (isPortrait) {
                          const bandW = previewLayout.offsetX;
                          const rightLeft = previewLayout.offsetX + previewLayout.photoW;
                          return (
                            <>
                              <div
                                style={{
                                  ...txtStyle,
                                  position: "absolute",
                                  left: 0,
                                  top: previewLayout.offsetY + 4,
                                  bottom: previewLayout.offsetY + 4,
                                  width: bandW,
                                  fontSize: Math.max(5, bandW * 0.34),
                                  letterSpacing: "0.16em",
                                  writingMode: "vertical-rl",
                                }}
                                className="flex items-center justify-between uppercase leading-none"
                              >
                                <span>{labels.primary}</span>
                                <span className="opacity-80">{labels.secondary}</span>
                              </div>
                              <div
                                style={{
                                  ...txtStyle,
                                  position: "absolute",
                                  left: rightLeft,
                                  top: previewLayout.offsetY + 4,
                                  bottom: previewLayout.offsetY + 4,
                                  width: bandW,
                                  fontSize: Math.max(5.2, bandW * 0.34),
                                  letterSpacing: "0.15em",
                                  writingMode: "vertical-rl",
                                }}
                                className="flex items-center justify-between uppercase leading-none"
                              >
                                <span className="truncate">{spec.topText}</span>
                                <span className="shrink-0 opacity-80">{labels.secondary}</span>
                              </div>
                            </>
                          );
                        }

                        const bandH = previewLayout.offsetY;
                        return (
                          <>
                            <div
                              style={{
                                ...txtStyle,
                                position: "absolute",
                                left: previewLayout.offsetX + 4,
                                right: previewLayout.offsetX + 4,
                                top: 0,
                                height: bandH,
                                fontSize: Math.max(5.5, bandH * 0.34),
                                letterSpacing: "0.15em",
                              }}
                              className="flex items-center justify-between uppercase leading-none"
                            >
                              <span className="truncate">{spec.topText}</span>
                              <span className="shrink-0 opacity-80">{labels.secondary}</span>
                            </div>
                            <div
                              style={{
                                ...txtStyle,
                                position: "absolute",
                                left: previewLayout.offsetX + 4,
                                right: previewLayout.offsetX + 4,
                                top: footerTop,
                                height: footerH,
                                fontSize: Math.max(5, bandH * 0.34),
                                letterSpacing: "0.18em",
                              }}
                              className="flex items-center justify-between uppercase leading-none"
                            >
                              <span>{labels.primary}</span>
                              <span className="opacity-80">{labels.secondary}</span>
                            </div>
                          </>
                        );
                      })()}

                      {watermark.enabled && watermark.style === "editorial" && (
                        <div
                          style={{
                            position: "absolute",
                            left: previewLayout.offsetX,
                            right: previewLayout.offsetX,
                            top: footerTop,
                            height: footerH,
                          }}
                          className="flex flex-col justify-center"
                        >
                          <div
                            style={{ backgroundColor: paperTokens.muted, opacity: 0.45 }}
                            className="mb-1.5 h-[1px] w-full"
                          />
                          <div className="flex items-baseline justify-between gap-2">
                            <div className="min-w-0">
                              <div
                                style={{
                                  color: paperTokens.primary,
                                  fontFamily: "FliminiSans, sans-serif",
                                  fontWeight: 600,
                                  fontSize: Math.max(7, sRef * 0.022),
                                }}
                                className="truncate"
                              >
                                {noteText || roll.title}
                              </div>
                              <div
                                style={{
                                  color: paperTokens.secondary,
                                  fontFamily: "FliminiSans, sans-serif",
                                  fontSize: Math.max(5.5, sRef * 0.014),
                                }}
                                className="truncate"
                              >
                                {[camText, lensText].filter(Boolean).join(" · ")}
                              </div>
                            </div>
                            {filmText && (
                              <div className="flex shrink-0 items-center gap-1">
                                {watermark.showAccentBar && (
                                  <span
                                    style={{
                                      width: Math.max(4, sRef * 0.011),
                                      height: Math.max(4, sRef * 0.011),
                                      backgroundColor: watermark.filmBadgeHex,
                                    }}
                                  />
                                )}
                                <span
                                  style={{
                                    color: paperTokens.primary,
                                    fontFamily: "FliminiMono, monospace",
                                    fontSize: Math.max(5.5, sRef * 0.014),
                                    letterSpacing: "0.08em",
                                  }}
                                  className="uppercase"
                                >
                                  {filmText}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="text-[13px] text-[var(--text-muted)]">当前范围无照片可预览</div>
              )}
            </div>

            <div className="mt-4 flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 py-2 text-[12px]">
              <button
                type="button"
                disabled={previewIdx <= 0}
                onClick={() => setPreviewIdx((i) => Math.max(0, i - 1))}
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] disabled:opacity-30"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="min-w-0 text-center">
                <div className="truncate font-mono text-[11.5px] text-[var(--text-primary)]">
                  {sampleFileName}
                </div>
                <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                  {targetPhotos.length > 0 ? `${previewIdx + 1} / ${targetPhotos.length}` : "0 / 0"}
                </div>
              </div>
              <button
                type="button"
                disabled={previewIdx >= targetPhotos.length - 1}
                onClick={() =>
                  setPreviewIdx((i) => Math.min(targetPhotos.length - 1, i + 1))
                }
                className="rounded-lg p-1 text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] disabled:opacity-30"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex w-[48%] flex-col justify-between overflow-y-auto p-5">
            <div className="space-y-3.5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">个人导出模板</span>
                  {!savingTpl ? (
                    <button
                      type="button"
                      onClick={() => setSavingTpl(true)}
                      className="flex items-center gap-1 text-[11px] text-[#0A84FF] hover:underline"
                    >
                      <BookmarkPlus className="h-3 w-3" />
                      存为模板
                    </button>
                  ) : (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={tplName}
                        onChange={(e) => setTplName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSaveTemplate();
                          if (e.key === "Escape") setSavingTpl(false);
                        }}
                        placeholder="如：竖版双栏铭牌"
                        autoFocus
                        className="h-6 w-32 rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                      />
                      <button
                        type="button"
                        onClick={handleSaveTemplate}
                        className="h-6 rounded-md bg-[#0A84FF] px-2 text-[11px] text-white"
                      >
                        保存
                      </button>
                    </div>
                  )}
                </div>
                {templates.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {templates.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--hover-bg)] pl-2.5 pr-1 text-[11px] text-[var(--text-primary)]"
                      >
                        <button
                          type="button"
                          onClick={() => handleApplyTemplate(tpl)}
                          className="py-0.5 hover:text-[#0A84FF]"
                        >
                          {tpl.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTemplate(tpl.id)}
                          className="ml-1 rounded-full p-0.5 text-[var(--text-muted)] hover:text-[#FF453A]"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                    配好边框、铭牌和画质后点右上角「存为模板」，下次直接套用
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
                  导出范围
                </label>
                <div
                  className={`grid gap-1 rounded-xl bg-[var(--hover-bg)] p-1 text-[11.5px] ${
                    selectedPhotos.length > 0 ? "grid-cols-4" : "grid-cols-3"
                  }`}
                >
                  {selectedPhotos.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setScope("selected")}
                      className={`rounded-lg py-1.5 font-medium transition ${
                        scope === "selected"
                          ? "bg-[#0A84FF] text-white"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      已勾选 ({selectedPhotos.length})
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setScope("picked")}
                    className={`rounded-lg py-1.5 font-medium transition ${
                      scope === "picked"
                        ? "bg-[#0A84FF] text-white"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    仅保留 ({pickedPhotos.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope("filtered")}
                    className={`rounded-lg py-1.5 font-medium transition ${
                      scope === "filtered"
                        ? "bg-[#0A84FF] text-white"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    当前筛选 ({filteredPhotos.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setScope("all")}
                    className={`rounded-lg py-1.5 font-medium transition ${
                      scope === "all"
                        ? "bg-[#0A84FF] text-white"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    全部照片 ({allPhotos.length})
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Frame className="h-4 w-4 text-[#0A84FF]" />
                    <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                      积木① 留白边框
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBorder((b) => ({ ...b, enabled: !b.enabled }))}
                    className={`relative h-5 w-9 rounded-full transition-colors ${
                      border.enabled ? "bg-[#0A84FF]" : "bg-white/[0.16]"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                        border.enabled ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {(border.enabled ||
                  (watermark.enabled &&
                    watermark.style !== "film_rebate" &&
                    watermark.style !== "sprocket_135" &&
                    watermark.style !== "rebate_120")) && (
                  <div className="mt-3 space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                    {border.enabled && !watermark.enabled && (
                      <div className="flex flex-wrap gap-1.5">
                        {BORDER_STYLES.map((s) => (
                          <button
                            type="button"
                            key={s.key}
                            onClick={() => setBorder((b) => ({ ...b, style: s.key }))}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                              border.style === s.key
                                ? "bg-[#0A84FF] text-white"
                                : "bg-[var(--hover-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="text-[11.5px] text-[var(--text-muted)]">相纸底色</span>
                      <div className="flex items-center gap-1.5">
                        {PAPER_COLORS.map((c) => (
                          <button
                            type="button"
                            key={c.hex}
                            onClick={() => setBorder((b) => ({ ...b, color: c.hex }))}
                            className={`flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] transition ${
                              border.color.toUpperCase() === c.hex
                                ? "border-[#0A84FF] bg-[#0A84FF]/15 text-white"
                                : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                            }`}
                          >
                            <span
                              style={{ backgroundColor: c.hex }}
                              className="h-3 w-3 rounded-full border border-white/25"
                            />
                            {c.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {border.enabled && (
                      <div>
                        <div className="mb-1 flex justify-between text-[11.5px]">
                          <span className="text-[var(--text-muted)]">留白宽度</span>
                          <span className="tabular-nums text-[var(--text-primary)]">{border.paddingPct}%</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={18}
                          step={1}
                          value={border.paddingPct}
                          onChange={(e) =>
                            setBorder((b) => ({ ...b, paddingPct: Number(e.target.value) }))
                          }
                          className="w-full accent-[#0A84FF]"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Stamp className="h-4 w-4 text-[#0A84FF]" />
                    <span className="text-[12.5px] font-medium text-[var(--text-primary)]">
                      积木② 胶片铭牌与水印
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setWatermark((w) => ({ ...w, enabled: !w.enabled }))}
                    className={`relative h-5 w-9 rounded-full transition-colors ${
                      watermark.enabled ? "bg-[#0A84FF]" : "bg-white/[0.16]"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                        watermark.enabled ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                {watermark.enabled && (
                  <div className="mt-3 space-y-2.5 border-t border-[var(--border-subtle)] pt-3">
                    <div className="flex flex-wrap gap-1.5">
                      {WATERMARK_STYLES.map((s) => (
                        <button
                          type="button"
                          key={s.key}
                          onClick={() => setWatermark((w) => ({ ...w, style: s.key }))}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                            watermark.style === s.key
                              ? "bg-[#0A84FF] text-white"
                              : "bg-[var(--hover-bg)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {(
                        [
                          ["showCamera", "机身"],
                          ["showLens", "镜头"],
                          ["showFilm", "胶卷"],
                          ["showAccentBar", "胶卷色条"],
                        ] as const
                      ).map(([field, label]) => (
                        <button
                          type="button"
                          key={field}
                          onClick={() =>
                            setWatermark((w) => ({ ...w, [field]: !w[field] }))
                          }
                          className={`rounded-lg border px-2 py-0.5 transition ${
                            watermark[field]
                              ? "border-[#0A84FF]/60 bg-[#0A84FF]/15 text-white"
                              : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    <input
                      type="text"
                      value={watermark.customNote}
                      onChange={(e) =>
                        setWatermark((w) => ({ ...w, customNote: e.target.value }))
                      }
                      placeholder="自定义题注 / 日期 / 地点（选填，建议使用英文或数字）"
                      className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[11.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[#0A84FF]"
                    />

                    {watermark.style === "split_bar" && (
                      <div className="rounded-lg border border-[var(--border-subtle)] bg-black/20 p-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] text-[var(--text-muted)]">
                            本地自定义徽标（仅限个人导入 PNG/SVG）
                          </span>
                          <button
                            type="button"
                            onClick={() => emblemInputRef.current?.click()}
                            className="flex items-center gap-1 text-[11px] text-[#0A84FF] hover:underline"
                          >
                            <ImagePlus className="h-3 w-3" />
                            导入
                          </button>
                          <input
                            ref={emblemInputRef}
                            type="file"
                            accept=".png,.svg,.jpg,.jpeg,image/png,image/svg+xml"
                            onChange={handleImportEmblem}
                            className="hidden"
                          />
                        </div>
                        {emblems.length > 0 && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setWatermark((w) => ({ ...w, customEmblemPath: null }))
                              }
                              className={`rounded-md border px-2 py-0.5 text-[11px] ${
                                !watermark.customEmblemPath
                                  ? "border-[#0A84FF] bg-[#0A84FF]/15 text-white"
                                  : "border-[var(--border-subtle)] text-[var(--text-muted)]"
                              }`}
                            >
                              纯文字
                            </button>
                            {emblems.map((em) => (
                              <div
                                key={em.id}
                                className={`flex items-center rounded-md border pl-2 pr-1 text-[11px] ${
                                  watermark.customEmblemPath === em.path
                                    ? "border-[#0A84FF] bg-[#0A84FF]/15 text-white"
                                    : "border-[var(--border-subtle)] text-[var(--text-secondary)]"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setWatermark((w) => ({ ...w, customEmblemPath: em.path }))
                                  }
                                  className="py-0.5"
                                >
                                  {em.name}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteEmblem(em)}
                                  className="ml-1 p-0.5 text-[var(--text-muted)] hover:text-[#FF453A]"
                                >
                                  <Trash2 className="h-2.5 w-2.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
                    目标格式
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["jpg", "png"] as const).map((fmt) => (
                      <button
                        type="button"
                        key={fmt}
                        onClick={() => setFormat(fmt)}
                        className={`rounded-xl border py-1.5 text-[12px] font-medium uppercase transition ${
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

                <div>
                  <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
                    输出尺寸
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setMaxLongEdge(0)}
                      className={`rounded-xl border py-1.5 text-[12px] font-medium transition ${
                        maxLongEdge === 0
                          ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                          : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                      }`}
                    >
                      原尺寸
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaxLongEdge(2048)}
                      className={`rounded-xl border py-1.5 text-[12px] font-medium transition ${
                        maxLongEdge === 2048
                          ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                          : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                      }`}
                    >
                      2048px
                    </button>
                  </div>
                </div>
              </div>

              {format === "jpg" && (
                <div>
                  <div className="mb-1 flex items-center justify-between text-[12px]">
                    <span className="text-[var(--text-muted)]">JPG 画质</span>
                    <span className="tabular-nums font-medium text-[var(--text-primary)]">{quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={75}
                    max={100}
                    step={1}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-full accent-[#0A84FF]"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
                  文件命名规则
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNamingRule("roll_seq")}
                    className={`rounded-xl border py-1.5 text-[12px] font-medium transition ${
                      namingRule === "roll_seq"
                        ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                    }`}
                  >
                    日期_胶卷_序号
                  </button>
                  <button
                    type="button"
                    onClick={() => setNamingRule("original")}
                    className={`rounded-xl border py-1.5 text-[12px] font-medium transition ${
                      namingRule === "original"
                        ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                    }`}
                  >
                    保留原文件名
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3">
                <input
                  type="checkbox"
                  checked={writeExif}
                  onChange={(e) => setWriteExif(e.target.checked)}
                  className="mt-0.5 accent-[#0A84FF]"
                />
                <div className="min-w-0">
                  <div className="text-[12.5px] font-medium text-[var(--text-primary)]">
                    自动补写胶卷与器材 EXIF
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
                    {exifSummary || "写入 Software: Flimini 与胶卷标题备注"}
                  </div>
                </div>
              </label>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[var(--text-muted)]">导出文件夹</span>
                  <button
                    type="button"
                    onClick={handleChooseOutputDir}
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
              {progress && !progress.finished && (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11.5px] text-[var(--text-secondary)]">
                    <span className="truncate">正在导出 {progress.currentFile}</span>
                    <span className="tabular-nums">
                      {progress.done} / {progress.total}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--active-bg)]">
                    <div
                      style={{
                        width: `${Math.round((progress.done / Math.max(1, progress.total)) * 100)}%`,
                      }}
                      className="h-full bg-[#0A84FF] transition-all duration-150"
                    />
                  </div>
                </div>
              )}

              {progress?.finished && !error && (
                <div className="flex items-center justify-between gap-2 rounded-xl bg-[#30D158]/15 px-3 py-2 text-[12px] text-[#30D158]">
                  <div className="flex min-w-0 items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span className="truncate">
                      已成功导出 {progress.total} 张至 {progress.outputDir}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => invoke("reveal_in_explorer", { path: progress.outputDir }).catch(() => {})}
                    className="shrink-0 rounded-md border border-[#30D158]/40 bg-[#30D158]/10 px-2 py-0.5 text-[11px] font-medium text-[#30D158] transition hover:bg-[#30D158]/20"
                  >
                    打开文件夹
                  </button>
                </div>
              )}

              {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}

              <button
                type="button"
                disabled={exporting || targetPhotos.length === 0}
                onClick={handleStartExport}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#0A84FF] text-[13px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                {exporting
                  ? `批量导出中 (${progress?.done ?? 0}/${targetPhotos.length})...`
                  : `批量导出 ${targetPhotos.length} 张 ${format.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
