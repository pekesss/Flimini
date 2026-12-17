import { useMemo } from "react";
import { hasColorEdits, PhotoEditParams } from "../types";

interface ColorGradeFilterProps {
  id: string;
  edit: PhotoEditParams;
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
    v += (shadows / 100) * 0.35 * Math.pow(1 - v, 2.2);
  }
  if (Math.abs(highlights) > 0.01) {
    v += (highlights / 100) * 0.35 * Math.pow(v, 2.2);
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

  const tableValues = useMemo(() => {
    if (!active) return "";
    const steps = 64;
    const vals: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const raw = i / steps;
      const base = edit.invert ? 1 - raw : raw;
      const v = evalToneCurve(
        base,
        edit.exposure,
        edit.highlights,
        edit.shadows,
        edit.contrast
      );
      vals.push(v.toFixed(4));
    }
    return vals.join(" ");
  }, [active, edit.invert, edit.exposure, edit.highlights, edit.shadows, edit.contrast]);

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
    return Math.max(0, Math.min(2, 1 + (edit.vibrance / 100) * 0.85)).toFixed(4);
  }, [edit.vibrance]);

  if (!active) return null;

  return (
    <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
      <defs>
        <filter id={id} colorInterpolationFilters="sRGB">
          <feComponentTransfer result="tone">
            <feFuncR type="table" tableValues={tableValues} />
            <feFuncG type="table" tableValues={tableValues} />
            <feFuncB type="table" tableValues={tableValues} />
          </feComponentTransfer>
          <feColorMatrix in="tone" type="matrix" values={wbMatrix} result="wb" />
          <feColorMatrix in="wb" type="saturate" values={satValue} />
        </filter>
      </defs>
    </svg>
  );
}
