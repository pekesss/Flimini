import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PhotoEditParams } from "../types";

interface HistogramChartProps {
  photoId: string;
  edit: PhotoEditParams;
}

interface HistogramData {
  r: number[];
  g: number[];
  b: number[];
  l: number[];
  clipLow: boolean;
  clipHigh: boolean;
  isMono: boolean;
}

const BINS = 64;

function evalTone(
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

function buildAreaPath(bins: number[], width: number, height: number): string {
  if (bins.length === 0) return "";
  const stepX = width / (bins.length - 1);
  let d = `M 0 ${height}`;
  for (let i = 0; i < bins.length; i++) {
    const x = i * stepX;
    const y = height - bins[i] * (height - 6);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${width} ${height} Z`;
  return d;
}

export default function HistogramChart({ photoId, edit }: HistogramChartProps) {
  const [rgbBytes, setRgbBytes] = useState<Uint8Array | null>(null);

  useEffect(() => {
    let cancelled = false;
    invoke<string>("get_photo_histogram_sample", { photoId })
      .then((b64) => {
        if (cancelled) return;
        const bin = atob(b64);
        const arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) {
          arr[i] = bin.charCodeAt(i);
        }
        setRgbBytes(arr);
      })
      .catch(() => {
        if (!cancelled) setRgbBytes(null);
      });
    return () => {
      cancelled = true;
    };
  }, [photoId]);

  const hist = useMemo<HistogramData | null>(() => {
    if (!rgbBytes || rgbBytes.length < 3) return null;

    const lut = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const raw = i / 255;
      const base = edit.invert ? 1 - raw : raw;
      lut[i] = evalTone(base, edit.exposure, edit.highlights, edit.shadows, edit.contrast);
    }

    const temp = edit.temperature / 100;
    const tint = edit.tint / 100;
    const rGain = Math.max(0.5, Math.min(1.6, 1 + temp * 0.18 + tint * 0.08));
    const gGain = Math.max(0.5, Math.min(1.6, 1 - tint * 0.14));
    const bGain = Math.max(0.5, Math.min(1.6, 1 - temp * 0.18 + tint * 0.08));
    const vib = Math.max(-1, Math.min(1, edit.vibrance / 100));
    const isBw = edit.negEnabled && edit.negMode === "bw";

    const rBins = new Float32Array(BINS);
    const gBins = new Float32Array(BINS);
    const bBins = new Float32Array(BINS);
    const lBins = new Float32Array(BINS);

    let total = 0;
    let lowClip = 0;
    let highClip = 0;
    let chromaSum = 0;

    for (let i = 0; i + 2 < rgbBytes.length; i += 3) {
      let r = Math.min(1, Math.max(0, lut[rgbBytes[i]] * rGain));
      let g = Math.min(1, Math.max(0, lut[rgbBytes[i + 1]] * gGain));
      let b = Math.min(1, Math.max(0, lut[rgbBytes[i + 2]] * bGain));

      if (isBw) {
        const lum0 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = lum0;
        g = lum0;
        b = lum0;
      } else if (Math.abs(vib) > 0.005) {
        const lum0 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        let effSat: number;
        if (vib > 0) {
          const maxC0 = Math.max(r, g, b);
          const minC0 = Math.min(r, g, b);
          const satCur = (maxC0 - minC0) / Math.max(maxC0, 0.001);
          const rg = Math.max(0, Math.min(1, (r - g) * 4.0));
          const gb = Math.max(0, Math.min(1, (g - b) * 4.0));
          const skin =
            rg * gb * (1.0 - Math.max(0, Math.min(1, Math.abs((r - g) - (g - b) * 1.4) * 3.0)));
          const skinProtect = 1.0 - 0.55 * skin;
          effSat = 1.0 + vib * 0.95 * (1.0 - satCur * 0.78) * skinProtect;
        } else {
          effSat = Math.max(0, Math.min(1, 1.0 + vib * 0.85));
        }
        r = Math.min(1, Math.max(0, lum0 + (r - lum0) * effSat));
        g = Math.min(1, Math.max(0, lum0 + (g - lum0) * effSat));
        b = Math.min(1, Math.max(0, lum0 + (b - lum0) * effSat));
      }

      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      chromaSum += maxC - minC;

      const ri = Math.min(BINS - 1, Math.floor(r * BINS));
      const gi = Math.min(BINS - 1, Math.floor(g * BINS));
      const bi = Math.min(BINS - 1, Math.floor(b * BINS));
      const li = Math.min(BINS - 1, Math.floor(lum * BINS));

      rBins[ri]++;
      gBins[gi]++;
      bBins[bi]++;
      lBins[li]++;

      if (lum <= 0.015) lowClip++;
      if (lum >= 0.985) highClip++;
      total++;
    }

    const smooth = (arr: Float32Array) => {
      const out = new Array<number>(BINS).fill(0);
      for (let i = 0; i < BINS; i++) {
        const prev = arr[Math.max(0, i - 1)];
        const curr = arr[i];
        const next = arr[Math.min(BINS - 1, i + 1)];
        out[i] = prev * 0.22 + curr * 0.56 + next * 0.22;
      }
      return out;
    };

    const rs = smooth(rBins);
    const gs = smooth(gBins);
    const bs = smooth(bBins);
    const ls = smooth(lBins);

    let peak = 1;
    for (let i = 1; i < BINS - 1; i++) {
      peak = Math.max(peak, rs[i], gs[i], bs[i], ls[i]);
    }
    const norm = (arr: number[]) => arr.map((v) => Math.min(1, v / peak));

    return {
      r: norm(rs),
      g: norm(gs),
      b: norm(bs),
      l: norm(ls),
      clipLow: total > 0 && lowClip / total > 0.03,
      clipHigh: total > 0 && highClip / total > 0.03,
      isMono: total > 0 && chromaSum / total < 0.032,
    };
  }, [rgbBytes, edit]);

  const w = 248;
  const h = 76;

  return (
    <div className="rounded-xl border border-white/[0.07] bg-[#0A0A0C] p-2.5 shadow-[inset_0_1px_3px_rgba(0,0,0,0.6)]">
      <div className="mb-1.5 flex items-center justify-between text-[11px] tracking-wider text-[#5C5C64]">
        <div className="flex items-center gap-1.5">
          <span
            title="暗部溢出指示"
            className={`h-1.5 w-1.5 rounded-full transition-colors ${
              hist?.clipLow ? "bg-[#3B82F6]" : "bg-white/[0.1]"
            }`}
          />
          <span className="font-mono uppercase">{hist?.isMono ? "MONO" : "RGB"} HISTOGRAM</span>
        </div>
        <span
          title="高光溢出指示"
          className={`h-1.5 w-1.5 rounded-full transition-colors ${
            hist?.clipHigh ? "bg-[#FF453A]" : "bg-white/[0.1]"
          }`}
        />
      </div>

      <div className="relative h-[76px] w-full overflow-hidden rounded-md bg-[#0E0E11]">
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full">
          {[0.2, 0.4, 0.6, 0.8].map((pos) => (
            <line
              key={pos}
              x1={w * pos}
              y1={0}
              x2={w * pos}
              y2={h}
              stroke="rgba(255,255,255,0.05)"
              strokeWidth="1"
            />
          ))}
          {hist && !hist.isMono && (
            <>
              <path
                d={buildAreaPath(hist.r, w, h)}
                fill="rgba(239, 68, 68, 0.36)"
                style={{ mixBlendMode: "screen" }}
              />
              <path
                d={buildAreaPath(hist.g, w, h)}
                fill="rgba(34, 197, 94, 0.34)"
                style={{ mixBlendMode: "screen" }}
              />
              <path
                d={buildAreaPath(hist.b, w, h)}
                fill="rgba(59, 130, 246, 0.38)"
                style={{ mixBlendMode: "screen" }}
              />
            </>
          )}
          {hist && (
            <path
              d={buildAreaPath(hist.l, w, h)}
              fill={hist.isMono ? "rgba(235, 235, 242, 0.42)" : "rgba(235, 235, 242, 0.22)"}
              stroke="rgba(242, 242, 247, 0.68)"
              strokeWidth="1"
            />
          )}
        </svg>
      </div>
    </div>
  );
}
