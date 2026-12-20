import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PhotoEditParams } from "../types";
import {
  applyPerceptualVibrance,
  computeWhiteBalanceGains,
  evalColorPipelineLutFloat,
} from "../utils/colorPipeline";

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

const BINS = 128;

const TONE_ZONES = [
  { key: "blacks", label: "黑色", start: 0, end: 0.15 },
  { key: "shadows", label: "阴影", start: 0.15, end: 0.35 },
  { key: "exposure", label: "曝光", start: 0.35, end: 0.65 },
  { key: "highlights", label: "高光", start: 0.65, end: 0.85 },
  { key: "whites", label: "白色", start: 0.85, end: 1.0 },
] as const;

function buildAreaPath(bins: number[], width: number, height: number): string {
  if (bins.length === 0) return "";
  const stepX = width / (bins.length - 1);
  let d = `M 0 ${height}`;
  for (let i = 0; i < bins.length; i++) {
    const x = i * stepX;
    const y = height - bins[i] * (height - 5);
    d += ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  d += ` L ${width} ${height} Z`;
  return d;
}

function buildLinePath(bins: number[], width: number, height: number): string {
  if (bins.length === 0) return "";
  const stepX = width / (bins.length - 1);
  let d = "";
  for (let i = 0; i < bins.length; i++) {
    const x = i * stepX;
    const y = height - bins[i] * (height - 5);
    d += `${i === 0 ? "M" : " L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

function HistogramChart({ photoId, edit }: HistogramChartProps) {
  const [rgbBytes, setRgbBytes] = useState<Uint8Array | null>(null);
  const [hoverZone, setHoverZone] = useState<number | null>(null);
  const deferredEdit = useDeferredValue(edit);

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

    const { lutR, lutG, lutB } = evalColorPipelineLutFloat(deferredEdit, 255);
    const [rGain, gGain, bGain] = computeWhiteBalanceGains(
      deferredEdit.temperature,
      deferredEdit.tint
    );
    const isBw = deferredEdit.negEnabled && deferredEdit.negMode === "bw";

    const rBins = new Float32Array(BINS);
    const gBins = new Float32Array(BINS);
    const bBins = new Float32Array(BINS);
    const lBins = new Float32Array(BINS);

    let total = 0;
    let lowClip = 0;
    let highClip = 0;
    let chromaSum = 0;

    for (let i = 0; i + 2 < rgbBytes.length; i += 3) {
      let r = Math.min(1, Math.max(0, lutR[rgbBytes[i]] * rGain));
      let g = Math.min(1, Math.max(0, lutG[rgbBytes[i + 1]] * gGain));
      let b = Math.min(1, Math.max(0, lutB[rgbBytes[i + 2]] * bGain));

      [r, g, b] = applyPerceptualVibrance(r, g, b, deferredEdit.vibrance, isBw);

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
        out[i] = prev * 0.15 + curr * 0.7 + next * 0.15;
      }
      return out;
    };

    const rs = smooth(rBins);
    const gs = smooth(gBins);
    const bs = smooth(bBins);
    const ls = smooth(lBins);

    // Ignore extreme clipping bins (0..1 and BINS-2..BINS-1) so night/white spikes
    // never squash the midtone waveform flat (matches Lightroom / Photoshop behavior).
    let peak = 0;
    for (let i = 2; i < BINS - 2; i++) {
      peak = Math.max(peak, rs[i], gs[i], bs[i], ls[i]);
    }
    if (peak < 1) {
      for (let i = 0; i < BINS; i++) {
        peak = Math.max(peak, rs[i], gs[i], bs[i], ls[i]);
      }
    }
    peak = Math.max(peak, 1);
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
  }, [rgbBytes, deferredEdit]);

  const w = 256;
  const h = 92;
  const activeZone = hoverZone !== null ? TONE_ZONES[hoverZone] : null;

  return (
    <div
      style={{ backgroundColor: "var(--hist-card-bg)" }}
      className="rounded-xl border border-[var(--border-subtle)] p-2.5 transition-colors"
    >
      <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
        <div className="flex items-center gap-1.5">
          <span
            title={hist?.clipLow ? "暗部已溢出（存在死黑像素）" : "暗部未溢出"}
            className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border transition-colors ${
              hist?.clipLow
                ? "border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#3B82F6]"
                : "border-[var(--border-subtle)] bg-transparent text-[var(--text-muted)] opacity-55"
            }`}
          >
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
              <polygon points="8,2 8,8 2,5" fill="currentColor" />
            </svg>
          </span>
          <span className="font-mono tracking-wider uppercase">
            {activeZone ? activeZone.label : hist?.isMono ? "MONO" : "RGB"}
          </span>
        </div>

        <span className="font-mono text-[10px] tracking-wide text-[var(--text-muted)] tabular-nums">
          {activeZone
            ? `${Math.round(activeZone.start * 100)}–${Math.round(activeZone.end * 100)}%`
            : "HISTOGRAM"}
        </span>

        <span
          title={hist?.clipHigh ? "高光已溢出（存在死白像素）" : "高光未溢出"}
          className={`inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border transition-colors ${
            hist?.clipHigh
              ? "border-[#FF453A]/60 bg-[#FF453A]/15 text-[#FF453A]"
              : "border-[var(--border-subtle)] bg-transparent text-[var(--text-muted)] opacity-55"
          }`}
        >
          <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" aria-hidden="true">
            <polygon points="2,2 2,8 8,5" fill="currentColor" />
          </svg>
        </span>
      </div>

      <div
        style={{ backgroundColor: "var(--hist-plot-bg)" }}
        className="relative h-[92px] w-full overflow-hidden rounded-md border border-[var(--border-subtle)]"
        onMouseLeave={() => setHoverZone(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0) return;
          const x = Math.max(0, Math.min(0.9999, (e.clientX - rect.left) / rect.width));
          const idx = TONE_ZONES.findIndex((z) => x >= z.start && x < z.end);
          setHoverZone(idx >= 0 ? idx : null);
        }}
      >
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full">
          {/* Interactive Lightroom tone-zone hover column */}
          {activeZone && (
            <rect
              x={activeZone.start * w}
              y={0}
              width={(activeZone.end - activeZone.start) * w}
              height={h}
              fill="var(--hist-zone-hover)"
            />
          )}

          {/* Zone vertical dividers */}
          {[0.15, 0.35, 0.65, 0.85].map((pos) => (
            <line
              key={pos}
              x1={w * pos}
              y1={0}
              x2={w * pos}
              y2={h}
              stroke="var(--hist-grid)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          ))}

          {/* RGB overlapping channels (screen on dark, multiply on light) */}
          {hist && !hist.isMono && (
            <>
              <path
                d={buildAreaPath(hist.r, w, h)}
                fill="var(--hist-r)"
                className="hist-channel-blend"
              />
              <path
                d={buildAreaPath(hist.g, w, h)}
                fill="var(--hist-g)"
                className="hist-channel-blend"
              />
              <path
                d={buildAreaPath(hist.b, w, h)}
                fill="var(--hist-b)"
                className="hist-channel-blend"
              />
              <path
                d={buildLinePath(hist.r, w, h)}
                fill="none"
                stroke="var(--hist-r-stroke)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={buildLinePath(hist.g, w, h)}
                fill="none"
                stroke="var(--hist-g-stroke)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={buildLinePath(hist.b, w, h)}
                fill="none"
                stroke="var(--hist-b-stroke)"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}

          {/* Luminance envelope */}
          {hist && (
            <>
              <path
                d={buildAreaPath(hist.l, w, h)}
                fill={hist.isMono ? "var(--hist-luma-mono-fill)" : "var(--hist-luma-fill)"}
              />
              <path
                d={buildLinePath(hist.l, w, h)}
                fill="none"
                stroke="var(--hist-luma-stroke)"
                strokeWidth="1.15"
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}
        </svg>
      </div>

      {/* Lightroom-style 5-zone axis strip */}
      <div className="mt-1 flex select-none text-[10px] text-[var(--text-muted)]">
        {TONE_ZONES.map((z, idx) => (
          <span
            key={z.key}
            style={{ width: `${(z.end - z.start) * 100}%` }}
            className={`truncate text-center transition-colors ${
              hoverZone === idx ? "font-medium text-[var(--text-primary)]" : ""
            }`}
          >
            {z.key === "blacks" ? "黑" : z.key === "whites" ? "白" : z.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export default React.memo(HistogramChart);
