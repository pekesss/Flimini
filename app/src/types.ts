import { findFilmByInput } from "./data/catalog";
import { CurvePoint, DEFAULT_CURVE, cloneCurve, isCurveModified } from "./utils/toneCurve";

export interface CoreStatus {
  appName: string;
  version: string;
  sqliteWal: boolean;
  dbPath: string;
}

export interface LibraryConfig {
  libraryRoot: string | null;
  suggestedDefault: string;
}

export interface SetLibraryResult {
  libraryRoot: string;
  discoveredUnindexed: FolderInspectResult[];
}

export type TransferMode = "move" | "copy" | "reference";

export type RollStatus = "pending" | "culling" | "archived" | "temp";

export interface RollSummary {
  id: string;
  title: string;
  filmStock: string;
  camera: string;
  lens: string;
  labName: string;
  scanFormat: string;
  sceneNotes: string;
  status: RollStatus;
  folderPath: string | null;
  totalPhotos: number;
  pickedCount: number;
  rejectedCount: number;
  formats: string[];
  coverThumbs: string[];
  createdAt: string;
  updatedAt: string;
}

export interface PhotoItem {
  id: string;
  rollId: string;
  filePath: string;
  fileName: string;
  fileExt: string;
  fileSize: number;
  frameIndex: number;
  pickStatus: "unflagged" | "picked" | "rejected";
  rating: number;
  rotation: number;
  editJson: string;
  thumbPath: string | null;
  previewPath: string | null;
}

export interface PhotoEditParams {
  straighten: number;
  flipH: boolean;
  flipV: boolean;
  aspectRatio: string;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
  temperature: number;
  tint: number;
  exposure: number;
  highlights: number;
  shadows: number;
  contrast: number;
  vibrance: number;
  invert: boolean;
  negEnabled: boolean;
  negMode: "color" | "bw";
  negBaseRgb: [number, number, number];
  negDLow: [number, number, number];
  negDHigh: [number, number, number];
  negGamma: number;
  negBlack: number;
  negRoll: number;
  curveRgb: CurvePoint[];
  curveR: CurvePoint[];
  curveG: CurvePoint[];
  curveB: CurvePoint[];
}

export const DEFAULT_PHOTO_EDIT: PhotoEditParams = {
  straighten: 0,
  flipH: false,
  flipV: false,
  aspectRatio: "original",
  cropX: 0,
  cropY: 0,
  cropW: 1,
  cropH: 1,
  temperature: 0,
  tint: 0,
  exposure: 0,
  highlights: 0,
  shadows: 0,
  contrast: 0,
  vibrance: 0,
  invert: false,
  negEnabled: false,
  negMode: "color",
  negBaseRgb: [0.85, 0.55, 0.35],
  negDLow: [0.02, 0.02, 0.02],
  negDHigh: [1.15, 1.15, 1.15],
  negGamma: 1.05,
  negBlack: 0,
  negRoll: 30,
  curveRgb: DEFAULT_CURVE.map((p): CurvePoint => [p[0], p[1]]),
  curveR: DEFAULT_CURVE.map((p): CurvePoint => [p[0], p[1]]),
  curveG: DEFAULT_CURVE.map((p): CurvePoint => [p[0], p[1]]),
  curveB: DEFAULT_CURVE.map((p): CurvePoint => [p[0], p[1]]),
};

export const ASPECT_RATIO_PRESETS: { key: string; label: string; ratio: number | null }[] = [
  { key: "original", label: "原比例", ratio: null },
  { key: "free", label: "自由", ratio: null },
  { key: "3:2", label: "3:2", ratio: 3 / 2 },
  { key: "4:3", label: "4:3", ratio: 4 / 3 },
  { key: "5:4", label: "5:4", ratio: 5 / 4 },
  { key: "1:1", label: "1:1", ratio: 1 },
  { key: "16:9", label: "16:9", ratio: 16 / 9 },
];

export function resolveAspectRatio(
  key: string,
  imgWidth?: number,
  imgHeight?: number
): number | null {
  if (key === "free") return null;
  if (key === "original") {
    return imgWidth && imgHeight && imgWidth > 0 && imgHeight > 0 ? imgWidth / imgHeight : null;
  }
  if (key === "original_flipped") {
    return imgWidth && imgHeight && imgWidth > 0 && imgHeight > 0 ? imgHeight / imgWidth : null;
  }
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(key);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      return a / b;
    }
  }
  return null;
}

export function flipAspectRatioKey(key: string): string {
  if (key === "free" || key === "1:1") return key;
  if (key === "original") return "original_flipped";
  if (key === "original_flipped") return "original";
  const m = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(key);
  if (m) {
    return `${m[2]}:${m[1]}`;
  }
  return key;
}

export function isAspectPortrait(
  key: string,
  imgWidth?: number,
  imgHeight?: number
): boolean {
  const r = resolveAspectRatio(key, imgWidth, imgHeight);
  return r !== null && r < 0.999;
}

export function matchesAspectFamily(activeKey: string, presetKey: string): boolean {
  return activeKey === presetKey || flipAspectRatioKey(activeKey) === presetKey;
}

export function parsePhotoEdit(raw?: string | null): PhotoEditParams {
  if (!raw || raw === "{}") return { ...DEFAULT_PHOTO_EDIT };
  try {
    const parsed = JSON.parse(raw) as Partial<PhotoEditParams>;
    return {
      straighten: typeof parsed.straighten === "number" ? parsed.straighten : 0,
      flipH: Boolean(parsed.flipH),
      flipV: Boolean(parsed.flipV),
      aspectRatio: typeof parsed.aspectRatio === "string" ? parsed.aspectRatio : "original",
      cropX: typeof parsed.cropX === "number" ? Math.max(0, Math.min(0.95, parsed.cropX)) : 0,
      cropY: typeof parsed.cropY === "number" ? Math.max(0, Math.min(0.95, parsed.cropY)) : 0,
      cropW: typeof parsed.cropW === "number" ? Math.max(0.05, Math.min(1, parsed.cropW)) : 1,
      cropH: typeof parsed.cropH === "number" ? Math.max(0.05, Math.min(1, parsed.cropH)) : 1,
      temperature: typeof parsed.temperature === "number" ? parsed.temperature : 0,
      tint: typeof parsed.tint === "number" ? parsed.tint : 0,
      exposure: typeof parsed.exposure === "number" ? parsed.exposure : 0,
      highlights: typeof parsed.highlights === "number" ? parsed.highlights : 0,
      shadows: typeof parsed.shadows === "number" ? parsed.shadows : 0,
      contrast: typeof parsed.contrast === "number" ? parsed.contrast : 0,
      vibrance: typeof parsed.vibrance === "number" ? parsed.vibrance : 0,
      invert: Boolean(parsed.invert),
      negEnabled: Boolean(parsed.negEnabled),
      negMode: parsed.negMode === "bw" ? "bw" : "color",
      negBaseRgb:
        Array.isArray(parsed.negBaseRgb) && parsed.negBaseRgb.length === 3
          ? [
              Number(parsed.negBaseRgb[0]) || 0.85,
              Number(parsed.negBaseRgb[1]) || 0.55,
              Number(parsed.negBaseRgb[2]) || 0.35,
            ]
          : [0.85, 0.55, 0.35],
      negDLow:
        Array.isArray(parsed.negDLow) && parsed.negDLow.length === 3
          ? [
              Number(parsed.negDLow[0]) || 0,
              Number(parsed.negDLow[1]) || 0,
              Number(parsed.negDLow[2]) || 0,
            ]
          : [0.02, 0.02, 0.02],
      negDHigh:
        Array.isArray(parsed.negDHigh) && parsed.negDHigh.length === 3
          ? [
              Number(parsed.negDHigh[0]) || 1.15,
              Number(parsed.negDHigh[1]) || 1.15,
              Number(parsed.negDHigh[2]) || 1.15,
            ]
          : [1.15, 1.15, 1.15],
      negGamma: typeof parsed.negGamma === "number" ? parsed.negGamma : 1.05,
      negBlack: typeof parsed.negBlack === "number" ? parsed.negBlack : 0,
      negRoll: typeof parsed.negRoll === "number" ? parsed.negRoll : 30,
      curveRgb: cloneCurve(parsed.curveRgb),
      curveR: cloneCurve(parsed.curveR),
      curveG: cloneCurve(parsed.curveG),
      curveB: cloneCurve(parsed.curveB),
    };
  } catch {
    return { ...DEFAULT_PHOTO_EDIT };
  }
}

export function hasColorEdits(edit: PhotoEditParams): boolean {
  return (
    Math.abs(edit.temperature) > 0.01 ||
    Math.abs(edit.tint) > 0.01 ||
    Math.abs(edit.exposure) > 0.005 ||
    Math.abs(edit.highlights) > 0.01 ||
    Math.abs(edit.shadows) > 0.01 ||
    Math.abs(edit.contrast) > 0.01 ||
    Math.abs(edit.vibrance) > 0.01 ||
    Boolean(edit.invert) ||
    Boolean(edit.negEnabled) ||
    isCurveModified(edit.curveRgb) ||
    isCurveModified(edit.curveR) ||
    isCurveModified(edit.curveG) ||
    isCurveModified(edit.curveB)
  );
}

export function hasPhotoEdits(edit: PhotoEditParams): boolean {
  return (
    Math.abs(edit.straighten) > 0.01 ||
    edit.flipH ||
    edit.flipV ||
    edit.cropX > 0.001 ||
    edit.cropY > 0.001 ||
    edit.cropW < 0.999 ||
    edit.cropH < 0.999 ||
    hasColorEdits(edit)
  );
}

/**
 * 90° upright rotation / auto-orient is treated as a base orientation attribute,
 * NOT a color/crop edit, so badges, "Before" compare, and "Reset" stay consistent.
 */
export function isPhotoEdited(_rotation: number, edit: PhotoEditParams): boolean {
  return hasPhotoEdits(edit);
}

export function computeStraightenScale(deg: number, aspect: number): number {
  const rad = (Math.abs(deg) * Math.PI) / 180;
  if (rad < 1e-4) return 1;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  const safeAspect = Math.max(0.25, Math.min(4, aspect || 1.5));
  return Math.max(cos + sin / safeAspect, cos + sin * safeAspect);
}

export interface RollCacheProgress {
  rollId: string;
  done: number;
  total: number;
}

export interface CollectionSummary {
  id: string;
  name: string;
  isSystem: boolean;
  photoCount: number;
  createdAt: string;
}

export interface CreateRollInput {
  title: string;
  filmStock: string;
  camera: string;
  lens: string;
  labName: string;
  scanFormat: string;
  sceneNotes: string;
}

export interface FolderInspectResult {
  folderPath: string;
  folderName: string;
  photoCount: number;
  formats: string[];
  totalBytes: number;
  alreadyInLibrary: boolean;
  alreadyIndexed: boolean;
}

export interface ImportFolderInput {
  folderPath: string;
  existingRollId: string | null;
  title: string | null;
  filmStock: string | null;
  camera: string | null;
  lens: string | null;
  labName: string | null;
  sceneNotes: string | null;
  transferMode: TransferMode;
}

export interface BatchImportItem {
  folderPath: string;
  title?: string | null;
  filmStock?: string | null;
  camera?: string | null;
  lens?: string | null;
  labName?: string | null;
}

export interface BatchImportInput {
  folderPaths: string[];
  transferMode: TransferMode;
  filmStock: string | null;
  camera: string | null;
  lens: string | null;
  labName: string | null;
  items?: BatchImportItem[];
}

export interface BatchImportResult {
  importedCount: number;
  rollIds: string[];
  finalPaths: string[];
}

export interface RollHistoryOptions {
  filmStocks: string[];
  cameras: string[];
  lenses: string[];
  labs: string[];
}

export const FILM_STOCK_PRESETS = [
  "Kodak Gold 200",
  "Kodak Portra 400",
  "Kodak ColorPlus 200",
  "Kodak UltraMax 400",
  "Fujifilm C200",
  "Fujifilm Superia 400",
  "Ilford HP5 Plus 400",
  "CineStill 800T",
];

export const CAMERA_PRESETS = [
  "Nikon FM2",
  "Canon AE-1",
  "Olympus OM-1",
  "Contax T2",
  "Leica M6",
  "Pentax K1000",
];

export const LENS_PRESETS = [
  "50mm f/1.4",
  "50mm f/1.8",
  "35mm f/2",
  "28mm f/2.8",
  "40mm f/2",
];

export function buildHistoryOptions(rolls: RollSummary[]): RollHistoryOptions {
  const rank = (getter: (r: RollSummary) => string) => {
    const counts = new Map<string, number>();
    for (const r of rolls) {
      const val = getter(r).trim();
      if (!val) continue;
      counts.set(val, (counts.get(val) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
  };
  return {
    filmStocks: rank((r) => r.filmStock),
    cameras: rank((r) => r.camera),
    lenses: rank((r) => r.lens),
    labs: rank((r) => r.labName),
  };
}

export const SCAN_FORMAT_OPTIONS = ["TIFF", "BMP", "JPG"];

export function getBrandAccent(filmStock: string): { color: string; brand: string } {
  const matched = findFilmByInput(filmStock);
  if (matched) {
    return { color: matched.badgeHex, brand: matched.brand };
  }
  const lower = filmStock.toLowerCase();
  if (lower.includes("kodak") || lower.includes("portra") || lower.includes("gold") || lower.includes("ultramax")) {
    return { color: "#F5B82E", brand: "Kodak" };
  }
  if (lower.includes("fuji") || lower.includes("superia") || lower.includes("c200") || lower.includes("velvia")) {
    return { color: "#34C759", brand: "Fujifilm" };
  }
  if (lower.includes("ilford") || lower.includes("hp5") || lower.includes("delta")) {
    return { color: "#AEAEB2", brand: "Ilford" };
  }
  if (lower.includes("cinestill")) {
    return { color: "#FF453A", brand: "CineStill" };
  }
  if (lower.includes("foma") || lower.includes("forma")) {
    return { color: "#2E86C1", brand: "Fomapan" };
  }
  if (lower.includes("lucky") || lower.includes("乐凯")) {
    return { color: "#C8102E", brand: "Lucky" };
  }
  return { color: "#0A84FF", brand: "Other" };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
