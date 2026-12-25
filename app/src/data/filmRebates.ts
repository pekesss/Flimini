import { findFilmByInput } from "./catalog";

export type FilmFormat = "135" | "120";
export type FilmProcess = "C-41" | "B&W" | "E-6" | "ECN-2";
export type RebateFrameStyle = "standard_a" | "seq_120" | "keykode" | "none";
export type RebateStripePreset = "none" | "fuji_c200" | "fuji_superia_400";

export interface FilmRebateSpec {
  filmId: string;
  displayName: string;
  format: FilmFormat;
  process: FilmProcess;
  rebateBgHex: string;
  textColorHex: string;
  textOpacity: number;
  topText: string;
  emulsionCode: string;
  blankRebate: boolean;
  frameStyle: RebateFrameStyle;
  pointerSymbol: string;
  hasDxBarcode: boolean;
  hasKeykodeBar: boolean;
  stripePreset: RebateStripePreset;
  fontWeight: "normal" | "bold";
}

type SpecOverride = Partial<Omit<FilmRebateSpec, "filmId" | "format">>;

const PROCESS_DEFAULTS: Record<
  FilmProcess,
  {
    rebateBgHex: string;
    textColorHex: string;
    textOpacity: number;
  }
> = {
  "C-41": {
    rebateBgHex: "#12100E",
    textColorHex: "#F0AF48",
    textOpacity: 0.96,
  },
  "B&W": {
    rebateBgHex: "#111214",
    textColorHex: "#CFD6DD",
    textOpacity: 0.94,
  },
  "E-6": {
    rebateBgHex: "#0A0B0E",
    textColorHex: "#EAF4FA",
    textOpacity: 0.98,
  },
  "ECN-2": {
    rebateBgHex: "#13100D",
    textColorHex: "#E8A64A",
    textOpacity: 0.94,
  },
};

function makeBaseSpec(
  filmId: string,
  displayName: string,
  format: FilmFormat,
  process: FilmProcess
): FilmRebateSpec {
  const palette = PROCESS_DEFAULTS[process];
  const is135 = format === "135";
  const isCine135 = is135 && process === "ECN-2";
  return {
    filmId,
    displayName,
    format,
    process,
    rebateBgHex: palette.rebateBgHex,
    textColorHex: palette.textColorHex,
    textOpacity: palette.textOpacity,
    topText: "",
    emulsionCode: "",
    blankRebate: false,
    frameStyle: isCine135 ? "keykode" : is135 ? "standard_a" : "seq_120",
    pointerSymbol: isCine135 ? "•" : is135 ? "▸" : "",
    hasDxBarcode: is135 && !isCine135,
    hasKeykodeBar: isCine135,
    stripePreset: "none",
    fontWeight: "normal",
  };
}

const EXACT_OVERRIDES: Record<string, SpecOverride> = {
  // ===== A. Kodak =====
  "kodak-gold-200:135": { topText: "KODAK GB 200-7", pointerSymbol: "▴" },
  "kodak-gold-200:120": { topText: "KODAK 200" },
  "kodak-colorplus-200:135": { topText: "KODAK 200-8", pointerSymbol: "▴" },
  "kodak-ultramax-400:135": { topText: "KODAK GC 400", pointerSymbol: "▴" },
  "kodak-proimage-100:135": { topText: "KODAK PRO 100", pointerSymbol: "▴" },
  "kodak-kodacolor-100:135": { topText: "KODAK 100-8", pointerSymbol: "▴" },
  "kodak-kodacolor-200:135": { topText: "KODAK 200-8", pointerSymbol: "▴" },
  "kodak-ektar-100:135": { topText: "KODAK EKTAR 100", pointerSymbol: "▴" },
  "kodak-ektar-100:120": { topText: "KODAK EKTAR 100" },
  "kodak-portra-160:135": { topText: "KODAK PORTRA 160", pointerSymbol: "▴" },
  "kodak-portra-160:120": { topText: "KODAK PORTRA 160" },
  "kodak-portra-400:135": { topText: "KODAK PORTRA 400", pointerSymbol: "▴" },
  "kodak-portra-400:120": { topText: "KODAK PORTRA 400", emulsionCode: "6056" },
  "kodak-portra-800:135": { topText: "KODAK PORTRA 800-3", pointerSymbol: "▴" },
  "kodak-portra-800:120": { topText: "KODAK PORTRA 800-2" },
  "kodak-ektachrome-e100:135": {
    topText: "KODAK E100",
    pointerSymbol: "▴",
    textColorHex: "#E8F2F8",
  },
  "kodak-ektachrome-e100:120": {
    topText: "KODAK E100",
    textColorHex: "#EBF4FA",
  },
  "kodak-trix-400:135": { topText: "KODAK 400TX", pointerSymbol: "▴" },
  "kodak-trix-400:120": { topText: "KODAK 400TX" },
  "kodak-tmax-100:135": { topText: "KODAK 100TMX", pointerSymbol: "▴" },
  "kodak-tmax-100:120": { topText: "KODAK 100TMX" },
  "kodak-tmax-400:135": { topText: "KODAK 400TMY-2", pointerSymbol: "▴" },
  "kodak-tmax-400:120": { topText: "KODAK 400TMY-2" },
  "kodak-double-x-5222:135": {
    topText: "EASTMAN 5222",
    frameStyle: "keykode",
    pointerSymbol: "•",
    hasDxBarcode: false,
    hasKeykodeBar: true,
    textColorHex: "#CFD6DD",
  },
  "kodak-vision3-50d:135": { topText: "EASTMAN 5203", emulsionCode: "5203" },
  "kodak-vision3-50d:120": { blankRebate: true, frameStyle: "none", topText: "" },
  "kodak-vision3-50d-ahu:135": { topText: "EASTMAN 5203", emulsionCode: "5203" },
  "kodak-vision3-50d-ahu:120": { blankRebate: true, frameStyle: "none", topText: "" },
  "kodak-vision3-200t:135": { topText: "EASTMAN 5213", emulsionCode: "5213" },
  "kodak-vision3-200t:120": { blankRebate: true, frameStyle: "none", topText: "" },
  "kodak-vision3-200t-ahu:135": { topText: "EASTMAN 5213", emulsionCode: "5213" },
  "kodak-vision3-200t-ahu:120": { blankRebate: true, frameStyle: "none", topText: "" },
  "kodak-vision3-250d:135": { topText: "EASTMAN 5207", emulsionCode: "5207" },
  "kodak-vision3-250d:120": { blankRebate: true, frameStyle: "none", topText: "" },
  "kodak-vision3-250d-ahu:135": { topText: "EASTMAN 5207", emulsionCode: "5207" },
  "kodak-vision3-250d-ahu:120": { blankRebate: true, frameStyle: "none", topText: "" },
  "kodak-vision3-500t:135": { topText: "EASTMAN 5219", emulsionCode: "5219" },
  "kodak-vision3-500t:120": { blankRebate: true, frameStyle: "none", topText: "" },
  "kodak-vision3-500t-ahu:135": { topText: "EASTMAN 5219", emulsionCode: "5219" },
  "kodak-vision3-500t-ahu:120": { blankRebate: true, frameStyle: "none", topText: "" },

  // ===== B. Fujifilm =====
  "fuji-c200:135": {
    topText: "FUJI CA-200",
    pointerSymbol: "▸",
    stripePreset: "fuji_c200",
  },
  "fuji-200:135": {
    topText: "FUJI 200",
    pointerSymbol: "▴",
    stripePreset: "none",
  },
  "fuji-400:135": {
    topText: "FUJI 400",
    pointerSymbol: "▴",
    stripePreset: "none",
  },
  "fuji-superia-xtra-400:135": {
    topText: "FUJI S-400 CH23",
    pointerSymbol: "▸",
    stripePreset: "fuji_superia_400",
  },
  "fuji-superia-premium-400:135": {
    topText: "FUJI 400",
    pointerSymbol: "▸",
  },
  "fuji-pro-400h:135": { topText: "FUJI PRO 400H", pointerSymbol: "▸" },
  "fuji-pro-400h:120": { topText: "FUJI PRO 400H" },
  "fuji-provia-100f:135": {
    topText: "FUJI RDPIII",
    pointerSymbol: "▸",
    textColorHex: "#EFF2F7",
  },
  "fuji-provia-100f:120": {
    topText: "FUJI RDPIII",
    textColorHex: "#EFF2F7",
  },
  "fuji-velvia-50:135": {
    topText: "FUJI RVP 50",
    pointerSymbol: "▸",
    textColorHex: "#E8F6EF",
  },
  "fuji-velvia-50:120": {
    topText: "FUJI RVP 50",
    textColorHex: "#E8F6EF",
  },
  "fuji-velvia-100:135": {
    topText: "FUJI RVP 100",
    pointerSymbol: "▸",
    textColorHex: "#E8F6EF",
  },
  "fuji-velvia-100:120": {
    topText: "FUJI RVP 100",
    textColorHex: "#E8F6EF",
  },
  "fuji-acros-ii:135": {
    topText: "FUJI 100 ACROS II",
    pointerSymbol: "▸",
    textColorHex: "#8A929B",
    textOpacity: 0.62,
  },
  "fuji-acros-ii:120": {
    topText: "FUJI 100 ACROS II",
    textColorHex: "#8A929B",
    textOpacity: 0.56,
  },

  // ===== C. Ilford & CineStill =====
  "ilford-hp5-400:135": {
    topText: "ILFORD HP5 PLUS",
    pointerSymbol: "▸",
    fontWeight: "bold",
  },
  "ilford-hp5-400:120": {
    topText: "ILFORD HP5 PLUS",
    fontWeight: "bold",
  },
  "ilford-fp4-125:135": {
    topText: "ILFORD FP4 PLUS",
    pointerSymbol: "▸",
    fontWeight: "bold",
  },
  "ilford-fp4-125:120": {
    topText: "ILFORD FP4 PLUS",
    fontWeight: "bold",
  },
  "ilford-delta-400:135": {
    topText: "ILFORD DELTA 400",
    pointerSymbol: "▸",
    fontWeight: "bold",
  },
  "ilford-delta-400:120": {
    topText: "ILFORD DELTA 400",
    fontWeight: "bold",
  },
  "ilford-delta-100:135": {
    topText: "ILFORD DELTA 100",
    pointerSymbol: "▸",
    fontWeight: "bold",
  },
  "ilford-delta-100:120": {
    topText: "ILFORD DELTA 100",
    fontWeight: "bold",
  },
  "ilford-xp2-400:135": {
    topText: "ILFORD XP2 SUPER",
    pointerSymbol: "▸",
    rebateBgHex: "#161114",
    textColorHex: "#DFB8C4",
    fontWeight: "bold",
  },
  "ilford-xp2-400:120": {
    topText: "ILFORD XP2 SUPER",
    rebateBgHex: "#161114",
    textColorHex: "#DFB8C4",
    fontWeight: "bold",
  },
  "cinestill-800t:135": {
    topText: "CINESTILL 800T",
    pointerSymbol: "▸",
    hasDxBarcode: false,
  },
  "cinestill-800t:120": {
    topText: "CINESTILL 800T",
  },
  "cinestill-400d:135": {
    topText: "CINESTILL 400D",
    pointerSymbol: "▸",
    hasDxBarcode: false,
  },
  "cinestill-400d:120": {
    topText: "CINESTILL 400D",
  },
  "cinestill-50d:135": {
    topText: "CINESTILL 50D",
    pointerSymbol: "▸",
    hasDxBarcode: false,
  },
  "cinestill-50d:120": {
    topText: "CINESTILL 50D",
  },
  "cinestill-bwxx:135": {
    topText: "EASTMAN 5222",
    frameStyle: "keykode",
    pointerSymbol: "•",
    hasDxBarcode: false,
    hasKeykodeBar: true,
    textColorHex: "#CFD6DD",
  },

  // ===== D. Fomapan / Lucky / Shanghai =====
  "fomapan-400:135": {
    topText: "ULTRA 400",
    pointerSymbol: "",
    hasDxBarcode: false,
  },
  "fomapan-400:120": {
    topText: "ULTRA 400",
  },
  "lucky-shd-100:135": {
    blankRebate: true,
    frameStyle: "none",
    topText: "",
    hasDxBarcode: false,
  },
  "lucky-shd-100:120": {
    blankRebate: true,
    frameStyle: "none",
    topText: "",
  },
  "shanghai-gp3-100:135": {
    topText: "",
    hasDxBarcode: false,
  },
  "shanghai-gp3-100:120": {
    topText: "",
  },
};

function normalizeProcess(raw: string | undefined): FilmProcess {
  if (!raw) return "C-41";
  const u = raw.toUpperCase();
  if (u.includes("E-6")) return "E-6";
  if (u.includes("ECN")) return "ECN-2";
  if (u.includes("B&W") || u.includes("BW") || u.includes("MONO")) return "B&W";
  return "C-41";
}

export function resolveFilmRebateSpec(
  filmStockInput: string | null | undefined,
  format: FilmFormat
): FilmRebateSpec {
  const raw = (filmStockInput ?? "").trim();
  if (!raw) {
    return makeBaseSpec("generic", "通用胶卷", format, "C-41");
  }

  const matched = findFilmByInput(raw);
  if (matched) {
    const process = normalizeProcess(matched.process);
    const base = makeBaseSpec(matched.id, matched.name, format, process);
    const override = EXACT_OVERRIDES[`${matched.id}:${format}`];
    if (override) {
      return { ...base, ...override };
    }
    return {
      ...base,
      topText: matched.name.toUpperCase().slice(0, 24),
    };
  }

  const lower = raw.toLowerCase();
  const guessedProcess: FilmProcess = /(hp5|fp4|delta|tri-?x|t-?max|acros|foma|bw|b&w|mono|shd|gp3|5222|黑白)/.test(
    lower
  )
    ? "B&W"
    : /(e100|provia|velvia|rdp|rvp|反转|正片)/.test(lower)
    ? "E-6"
    : /(vision3|5203|5207|5213|5219|ecn)/.test(lower)
    ? "ECN-2"
    : "C-41";

  const fallback = makeBaseSpec("custom", raw, format, guessedProcess);
  return {
    ...fallback,
    topText: raw.toUpperCase().slice(0, 24),
  };
}

export function formatFrameRebateLabels(
  spec: FilmRebateSpec,
  frameIndex: number
): { primary: string; secondary: string } {
  if (spec.blankRebate || spec.frameStyle === "none") {
    return { primary: "", secondary: "" };
  }
  if (spec.frameStyle === "keykode") {
    const foot = String(1400 + frameIndex * 2).padStart(4, "0");
    return {
      primary: `${spec.pointerSymbol} KJ ${foot}`,
      secondary: `+${String((frameIndex * 4) % 16).padStart(2, "0")}`,
    };
  }
  if (spec.frameStyle === "seq_120") {
    const num = String(((frameIndex - 1) % 19) + 1);
    return {
      primary: spec.pointerSymbol ? `${spec.pointerSymbol} ${num}` : num,
      secondary: spec.emulsionCode,
    };
  }
  const n = String(frameIndex);
  return {
    primary: spec.pointerSymbol ? `${spec.pointerSymbol} ${n}` : n,
    secondary: `${n}A`,
  };
}

export const FILM_REBATE_PREVIEW_PRESETS: { label: string; filmStock: string }[] = [
  { label: "跟随项目", filmStock: "" },
  { label: "Kodak Portra 400", filmStock: "Kodak Portra 400" },
  { label: "Kodak Gold 200", filmStock: "Kodak Gold 200" },
  { label: "Kodak Portra 800", filmStock: "Kodak Portra 800" },
  { label: "Kodak Tri-X 400", filmStock: "Kodak Tri-X 400" },
  { label: "Kodak E100 反转片", filmStock: "Kodak Ektachrome E100" },
  { label: "Kodak Vision3 500T", filmStock: "Kodak Vision3 500T (5219)" },
  { label: "Fuji C200（红绿边线）", filmStock: "Fujicolor C200" },
  { label: "Fuji Superia 400（双红绿线）", filmStock: "Fujicolor Superia X-Tra 400" },
  { label: "Fuji 200 美版", filmStock: "Fujifilm 200" },
  { label: "Fuji Velvia 50 反转片", filmStock: "Fujichrome Velvia 50" },
  { label: "Fuji Acros II（低密度灰字）", filmStock: "Fujifilm Neopan 100 Acros II" },
  { label: "Ilford HP5 Plus", filmStock: "Ilford HP5 Plus 400" },
  { label: "Ilford XP2 Super", filmStock: "Ilford XP2 Super 400" },
  { label: "CineStill 800T", filmStock: "CineStill 800T" },
  { label: "Fomapan 400 (ULTRA 400)", filmStock: "Fomapan 400 Action" },
];
