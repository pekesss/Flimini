import { useMemo } from "react";
import { hasColorEdits, PhotoEditParams } from "../types";
import { evalMonotoneCurve, isCurveModified } from "../utils/toneCurve";

interface ColorGradeFilterProps {
  id: string;
  edit: PhotoEditParams;
}

/** 1:1 mirror of core/src/negative.rs::srgb_to_linear */
function srgbToLinear(v: number): number {
  const x = Math.max(0, Math.min(1, v));
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
}

/** 1:1 mirror of core/src/negative.rs::eval_negative_channel */
function evalNegativeChannel(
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

function evalToneCurve(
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

export default function ColorGradeFilter({ id, edit }: ColorGradeFilterProps) {
  const active = hasColorEdits(edit);

  const { tableR, tableG, tableB } = useMemo(() => {
    if (!active) return { tableR: "", tableG: "", tableB: "" };
    const hasCurve =
      isCurveModified(edit.curveRgb) ||
      isCurveModified(edit.curveR) ||
      isCurveModified(edit.curveG) ||
      isCurveModified(edit.curveB);

    const steps = 64;
    const rVals: string[] = [];
    const gVals: string[] = [];
    const bVals: string[] = [];
    for (let i = 0; i <= steps; i++) {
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

      rVals.push(tr.toFixed(4));
      gVals.push(tg.toFixed(4));
      bVals.push(tb.toFixed(4));
    }
    return {
      tableR: rVals.join(" "),
      tableG: gVals.join(" "),
      tableB: bVals.join(" "),
    };
  }, [
    active,
    edit.negEnabled,
    edit.negBaseRgb,
    edit.negDLow,
    edit.negDHigh,
    edit.negGamma,
    edit.negBlack,
    edit.negRoll,
    edit.invert,
    edit.exposure,
    edit.highlights,
    edit.shadows,
    edit.contrast,
    edit.curveRgb,
    edit.curveR,
    edit.curveG,
    edit.curveB,
  ]);

  const wbMatrix = useMemo(() => {
    if (!active) return "";
    const temp = edit.temperature / 100;
    const tint = edit.tint / 100;
    const rGain = Math.max(0.5, Math.min(1.6, 1 + temp * 0.18 + tint * 0.08));
    const gGain = Math.max(0.5, Math.min(1.6, 1 - tint * 0.14));
    const bGain = Math.max(0.5, Math.min(1.6, 1 - temp * 0.18 + tint * 0.08));
    return `${rGain.toFixed(4)} 0 0 0 0  0 ${gGain.toFixed(4)} 0 0 0  0 0 ${bGain.toFixed(4)} 0 0  0 0 0 1 0`;
  }, [active, edit.temperature, edit.tint]);

  const satValue = useMemo(() => {
    if (edit.negEnabled && edit.negMode === "bw") return "0";
    return Math.max(0, Math.min(2, 1 + (edit.vibrance / 100) * 0.65)).toFixed(4);
  }, [edit.negEnabled, edit.negMode, edit.vibrance]);

  if (!active) return null;

  return (
    <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
      <defs>
        <filter id={id} colorInterpolationFilters="sRGB">
          <feComponentTransfer result="tone">
            <feFuncR type="table" tableValues={tableR} />
            <feFuncG type="table" tableValues={tableG} />
            <feFuncB type="table" tableValues={tableB} />
          </feComponentTransfer>
          <feColorMatrix in="tone" type="matrix" values={wbMatrix} result="wb" />
          <feColorMatrix in="wb" type="saturate" values={satValue} />
        </filter>
      </defs>
    </svg>
  );
}
