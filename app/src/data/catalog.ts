import filmsRaw from "./films.json";
import gearsRaw from "./gears.json";

export interface FilmCatalogItem {
  id: string;
  brand: string;
  name: string;
  aliases: string[];
  iso: number;
  process: string;
  formats: string[];
  badgeHex: string;
  status?: "active" | "discontinued";
}

export interface CameraCatalogItem {
  id: string;
  brand: string;
  name: string;
  aliases: string[];
  mount: string;
  fixedLens?: string;
}

export interface LensCatalogItem {
  id: string;
  brand: string;
  name: string;
  aliases: string[];
  mounts: string[];
}

export interface ComboOption {
  label: string;
  sublabel?: string;
  keywords?: string[];
  badgeHex?: string;
  tag?: string;
  priority?: number;
}

export const FILM_CATALOG: FilmCatalogItem[] = filmsRaw as FilmCatalogItem[];
export const CAMERA_CATALOG: CameraCatalogItem[] = (gearsRaw as { cameras: CameraCatalogItem[] }).cameras;
export const LENS_CATALOG: LensCatalogItem[] = (gearsRaw as { lenses: LensCatalogItem[] }).lenses;

function normalizeText(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s\-_./()[\]:'"]/g, "");
}

export function findFilmByInput(input: string): FilmCatalogItem | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const norm = normalizeText(trimmed);

  for (const f of FILM_CATALOG) {
    if (f.name.toLowerCase() === lower || normalizeText(f.name) === norm) return f;
  }
  for (const f of FILM_CATALOG) {
    if (f.aliases.some((a) => a.toLowerCase() === lower || normalizeText(a) === norm)) return f;
  }
  for (const f of FILM_CATALOG) {
    const fn = normalizeText(f.name);
    if (fn.includes(norm) || norm.includes(fn)) return f;
    if (f.aliases.some((a) => {
      const an = normalizeText(a);
      return an.length >= 3 && (an.includes(norm) || norm.includes(an));
    })) {
      return f;
    }
  }
  return null;
}

export function findCameraByInput(input: string): CameraCatalogItem | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const norm = normalizeText(trimmed);

  for (const c of CAMERA_CATALOG) {
    if (c.name.toLowerCase() === lower || normalizeText(c.name) === norm) return c;
  }
  for (const c of CAMERA_CATALOG) {
    if (c.aliases.some((a) => a.toLowerCase() === lower || normalizeText(a) === norm)) return c;
  }
  return null;
}

export const FILM_COMBO_OPTIONS: ComboOption[] = FILM_CATALOG.map((f) => ({
  label: f.name,
  sublabel: f.aliases[0],
  keywords: [f.brand, f.process, `iso${f.iso}`, String(f.iso), ...f.aliases],
  badgeHex: f.badgeHex,
  tag: `ISO ${f.iso} · ${f.process}`,
}));

export const CAMERA_COMBO_OPTIONS: ComboOption[] = CAMERA_CATALOG.map((c) => ({
  label: c.name,
  sublabel: c.aliases[0],
  keywords: [c.brand, c.mount, ...(c.fixedLens ? [c.fixedLens] : []), ...c.aliases],
  tag: c.fixedLens ? "固定镜头" : c.mount,
}));

export function buildLensComboOptions(selectedCameraName: string): {
  options: ComboOption[];
  matchedCamera: CameraCatalogItem | null;
} {
  const cam = findCameraByInput(selectedCameraName);
  const camMount = cam?.mount ?? null;

  const list: ComboOption[] = [];

  if (cam?.fixedLens) {
    list.push({
      label: cam.fixedLens,
      sublabel: `${cam.name} 标配`,
      keywords: [cam.name, cam.brand, "固定镜头"],
      tag: "机身标配",
      priority: 100,
    });
  }

  for (const l of LENS_CATALOG) {
    const isMountMatch = Boolean(camMount && camMount !== "Fixed" && l.mounts.includes(camMount));
    list.push({
      label: l.name,
      sublabel: l.aliases[0],
      keywords: [l.brand, ...l.mounts, ...l.aliases],
      tag: isMountMatch ? `${camMount} 匹配` : l.mounts[0],
      priority: isMountMatch ? 50 : 0,
    });
  }

  list.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
  return { options: list, matchedCamera: cam };
}
