import { PhotoEditParams } from "../types";
import { evalMonotoneCurve, isCurveModified } from "./toneCurve";

/** 1:1 mirror of core/src/negative.rs::srgb_to_linear */
export function srgbToLinear(v: number): number {
  const x = Math.max(0, Math.min(1, v));
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

/** 1:1 mirror of core/src/negative.rs::eval_negative_channel */
export function evalNegativeChannel(
  rawSrgb: number,
  baseSrgb: number,
  dLow: number,
  dHigh: number,
  gamma: number,
  blackOffset: number,
  highlightRoll: number
): number {
  const lin = Math.max(srgbToLinear(rawSrgb), 1e-5);
  const baseLin = Math.max(srgbToLinear(baseSrgb), 1e-4);
  const transmittance = Math.max(1e-4, Math.min(2.0, lin / baseLin));
  const density = -Math.log10(transmittance);

  const span = Math.max(dHigh - dLow, 0.08);
  const low = dLow + blackOffset;
  let u = Math.max(0, Math.min(1, (density - low) / span));

  const g = Math.max(0.55, Math.min(1.8, gamma));
  u = Math.pow(u, g);

  const roll = Math.max(0, Math.min(1, highlightRoll / 100));
  if (roll > 0.01 && u > 0.72) {
    const t = (u - 0.72) / 0.28;
    const shoulder = 1 - Math.pow(1 - t, 1 + roll * 1.45);
    u = 0.72 + 0.28 * shoulder;
  }

  return Math.max(0, Math.min(1, u));
}

/** 1:1 mirror of core/src/export.rs::eval_tone_curve (endpoint-anchored shadows & highlights) */
export function evalToneCurve(
  x: number,
  exposure: number,
  highlights: number,
  shadows: number,
  contrast: number
): number {
  let v = x * Math.pow(2, Math.max(-2, Math.min(2, exposure)));
  v = Math.max(0, Math.min(1, v));
  if (Math.abs(shadows) > 0.01) {
    v += (shadows / 100) * 1.9 * v * Math.pow(1 - v, 2.4);
  }
  if (Math.abs(highlights) > 0.01) {
    v += (highlights / 100) * 1.9 * (1 - v) * Math.pow(v, 2.4);
  }
  v = Math.max(0, Math.min(1, v));
  if (Math.abs(contrast) > 0.01) {
    const c = 1 + (contrast / 100) * 0.65;
    v = Math.max(0, Math.min(1, (v - 0.5) * c + 0.5));
  }
  return v;
}

/**
 * Generates per-channel floating-point LUTs matching core/src/export.rs::apply_color_grade 1:1.
 * Includes optical-density negative inversion, basic anchored tone curve, and 4-channel curves.
 */
export function evalColorPipelineLutFloat(
  edit: PhotoEditParams,
  steps = 255
): { lutR: Float32Array; lutG: Float32Array; lutB: Float32Array } {
  const len = steps + 1;
  const lutR = new Float32Array(len);
  const lutG = new Float32Array(len);
  const lutB = new Float32Array(len);

  const hasCurve =
    isCurveModified(edit.curveRgb) ||
    isCurveModified(edit.curveR) ||
    isCurveModified(edit.curveG) ||
    isCurveModified(edit.curveB);

  for (let i = 0; i < len; i++) {
    const raw = i / steps;
    const baseR = edit.negEnabled
      ? evalNegativeChannel(
          raw,
          edit.negBaseRgb[0],
          edit.negDLow[0],
          edit.negDHigh[0],
          edit.negGamma,
          edit.negBlack,
          edit.negRoll
        )
      : edit.invert
      ? 1 - raw
      : raw;
    const baseG = edit.negEnabled
      ? evalNegativeChannel(
          raw,
          edit.negBaseRgb[1],
          edit.negDLow[1],
          edit.negDHigh[1],
          edit.negGamma,
          edit.negBlack,
          edit.negRoll
        )
      : edit.invert
      ? 1 - raw
      : raw;
    const baseB = edit.negEnabled
      ? evalNegativeChannel(
          raw,
          edit.negBaseRgb[2],
          edit.negDLow[2],
          edit.negDHigh[2],
          edit.negGamma,
          edit.negBlack,
          edit.negRoll
        )
      : edit.invert
      ? 1 - raw
      : raw;

    let tr = evalToneCurve(baseR, edit.exposure, edit.highlights, edit.shadows, edit.contrast);
    let tg = evalToneCurve(baseG, edit.exposure, edit.highlights, edit.shadows, edit.contrast);
    let tb = evalToneCurve(baseB, edit.exposure, edit.highlights, edit.shadows, edit.contrast);

    if (hasCurve) {
      tr = evalMonotoneCurve(tr, edit.curveRgb);
      tg = evalMonotoneCurve(tg, edit.curveRgb);
      tb = evalMonotoneCurve(tb, edit.curveRgb);
      tr = evalMonotoneCurve(tr, edit.curveR);
      tg = evalMonotoneCurve(tg, edit.curveG);
      tb = evalMonotoneCurve(tb, edit.curveB);
    }

    lutR[i] = Math.max(0, Math.min(1, tr));
    lutG[i] = Math.max(0, Math.min(1, tg));
    lutB[i] = Math.max(0, Math.min(1, tb));
  }

  return { lutR, lutG, lutB };
}

/** Generates a 256×1 RGBA8 1D LUT texture for WebGL shaders. */
export function evalColorPipelineLutUint8(edit: PhotoEditParams): Uint8Array {
  const { lutR, lutG, lutB } = evalColorPipelineLutFloat(edit, 255);
  const lut = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const offset = i * 4;
    lut[offset] = Math.max(0, Math.min(255, Math.round(lutR[i] * 255)));
    lut[offset + 1] = Math.max(0, Math.min(255, Math.round(lutG[i] * 255)));
    lut[offset + 2] = Math.max(0, Math.min(255, Math.round(lutB[i] * 255)));
    lut[offset + 3] = 255;
  }
  return lut;
}

/** Computes RGB white-balance channel gains matching core/src/export.rs::apply_color_grade. */
export function computeWhiteBalanceGains(
  temperature: number,
  tint: number
): [number, number, number] {
  const temp = temperature / 100;
  const t = tint / 100;
  const rGain = Math.max(0.5, Math.min(1.6, 1 + temp * 0.18 + t * 0.08));
  const gGain = Math.max(0.5, Math.min(1.6, 1 - t * 0.14));
  const bGain = Math.max(0.5, Math.min(1.6, 1 - temp * 0.18 + t * 0.08));
  return [rGain, gGain, bGain];
}

/** 1:1 mirror of core/src/export.rs::apply_vibrance (perceptual vibrance with skin protection). */
export function applyPerceptualVibrance(
  r: number,
  g: number,
  b: number,
  vib: number,
  isBw: boolean
): [number, number, number] {
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  if (isBw) return [lum, lum, lum];
  const v = Math.max(-1, Math.min(1, vib / 100));
  if (Math.abs(v) <= 0.005) return [r, g, b];
  let effSat: number;
  if (v > 0) {
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    const satCur = (maxC - minC) / Math.max(maxC, 0.001);
    const rg = Math.max(0, Math.min(1, (r - g) * 4.0));
    const gb = Math.max(0, Math.min(1, (g - b) * 4.0));
    const skin =
      rg * gb * (1.0 - Math.max(0, Math.min(1, Math.abs((r - g) - (g - b) * 1.4) * 3.0)));
    const skinProtect = 1.0 - 0.55 * skin;
    effSat = 1.0 + v * 0.95 * (1.0 - satCur * 0.78) * skinProtect;
  } else {
    effSat = Math.max(0, Math.min(1, 1.0 + v * 0.85));
  }
  return [
    Math.max(0, Math.min(1, lum + (r - lum) * effSat)),
    Math.max(0, Math.min(1, lum + (g - lum) * effSat)),
    Math.max(0, Math.min(1, lum + (b - lum) * effSat)),
  ];
}
