import { useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import {
  CurvePoint,
  cloneCurve,
  evalMonotoneCurve,
  isCurveModified,
  TONE_CURVE_PRESETS,
} from "../utils/toneCurve";

type ChannelKey = "rgb" | "r" | "g" | "b";

interface ToneCurveEditorProps {
  curveRgb: CurvePoint[];
  curveR: CurvePoint[];
  curveG: CurvePoint[];
  curveB: CurvePoint[];
  onChange: (channel: ChannelKey, points: CurvePoint[]) => void;
  onCommit: (channel: ChannelKey, points: CurvePoint[]) => void;
}

const CHANNEL_META: { key: ChannelKey; label: string; stroke: string; dot: string }[] = [
  { key: "rgb", label: "RGB", stroke: "#E5E5EA", dot: "bg-[#E5E5EA]" },
  { key: "r", label: "R", stroke: "#FF5F57", dot: "bg-[#FF5F57]" },
  { key: "g", label: "G", stroke: "#34C759", dot: "bg-[#34C759]" },
  { key: "b", label: "B", stroke: "#0A84FF", dot: "bg-[#0A84FF]" },
];

const SIZE = 228;
const PAD = 10;
const INNER = SIZE - PAD * 2;

export default function ToneCurveEditor({
  curveRgb,
  curveR,
  curveG,
  curveB,
  onChange,
  onCommit,
}: ToneCurveEditorProps) {
  const [channel, setChannel] = useState<ChannelKey>("rgb");
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragIdxRef = useRef<number | null>(null);
  const latestPtsRef = useRef<CurvePoint[] | null>(null);

  const channelMap: Record<ChannelKey, CurvePoint[]> = {
    rgb: curveRgb,
    r: curveR,
    g: curveG,
    b: curveB,
  };
  const activePts = channelMap[channel];
  const meta = CHANNEL_META.find((c) => c.key === channel)!;

  const pathD = useMemo(() => {
    const steps = 48;
    let d = "";
    for (let i = 0; i <= steps; i++) {
      const x = i / steps;
      const y = evalMonotoneCurve(x, activePts);
      const sx = PAD + x * INNER;
      const sy = PAD + (1 - y) * INNER;
      d += i === 0 ? `M ${sx.toFixed(1)} ${sy.toFixed(1)}` : ` L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
    }
    return d;
  }, [activePts]);

  const toNormalized = (clientX: number, clientY: number): CurvePoint => {
    const rect = svgRef.current!.getBoundingClientRect();
    const rx = (clientX - rect.left - PAD) / INNER;
    const ry = 1 - (clientY - rect.top - PAD) / INNER;
    return [Math.max(0, Math.min(1, rx)), Math.max(0, Math.min(1, ry))];
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0 || !svgRef.current) return;
    const [nx, ny] = toNormalized(e.clientX, e.clientY);

    // Check if clicking near an existing control point
    let hitIdx = -1;
    let bestDist = 0.06;
    activePts.forEach((p, idx) => {
      const dist = Math.hypot(p[0] - nx, p[1] - ny);
      if (dist < bestDist) {
        bestDist = dist;
        hitIdx = idx;
      }
    });

    if (hitIdx >= 0) {
      dragIdxRef.current = hitIdx;
      latestPtsRef.current = cloneCurve(activePts);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    // Add a new control point (max 8)
    if (activePts.length >= 8) return;
    const next = [...cloneCurve(activePts), [nx, ny] as CurvePoint].sort((a, b) => a[0] - b[0]);
    const insertedIdx = next.findIndex((p) => p[0] === nx && p[1] === ny);
    dragIdxRef.current = insertedIdx >= 0 ? insertedIdx : null;
    latestPtsRef.current = next;
    onChange(channel, next);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const idx = dragIdxRef.current;
    if (idx === null || !svgRef.current || !latestPtsRef.current) return;
    const [nx, ny] = toNormalized(e.clientX, e.clientY);
    const pts = cloneCurve(latestPtsRef.current);
    const lastIdx = pts.length - 1;
    if (idx === 0) {
      pts[0] = [0, ny];
    } else if (idx === lastIdx) {
      pts[lastIdx] = [1, ny];
    } else {
      const minX = pts[idx - 1][0] + 0.04;
      const maxX = pts[idx + 1][0] - 0.04;
      pts[idx] = [Math.max(minX, Math.min(maxX, nx)), ny];
    }
    latestPtsRef.current = pts;
    onChange(channel, pts);
  };

  const handleSvgPointerUp = () => {
    if (dragIdxRef.current !== null && latestPtsRef.current) {
      onCommit(channel, latestPtsRef.current);
    }
    dragIdxRef.current = null;
    latestPtsRef.current = null;
  };

  const handleDeletePoint = (idx: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (idx === 0 || idx === activePts.length - 1) return;
    const next = activePts.filter((_, i) => i !== idx);
    onCommit(channel, next);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-1 items-center gap-0.5 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11px]">
          {CHANNEL_META.map((ch) => {
            const modified = isCurveModified(channelMap[ch.key]);
            return (
              <button
                key={ch.key}
                type="button"
                onClick={() => setChannel(ch.key)}
                className={`relative flex flex-1 items-center justify-center gap-1 rounded py-0.5 font-mono font-medium transition ${
                  channel === ch.key
                    ? "bg-[var(--active-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span>{ch.label}</span>
                {modified && <span className={`h-1.5 w-1.5 rounded-full ${ch.dot}`} />}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          title="重置当前通道曲线"
          disabled={!isCurveModified(activePts)}
          onClick={() =>
            onCommit(channel, [
              [0, 0],
              [1, 1],
            ])
          }
          className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] transition hover:text-[var(--text-primary)] disabled:opacity-30"
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>

      <div className="flex justify-center">
        <svg
          ref={svgRef}
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={handleSvgPointerMove}
          onPointerUp={handleSvgPointerUp}
          onPointerCancel={handleSvgPointerUp}
          className="cursor-crosshair select-none rounded-lg border border-[var(--border-subtle)] bg-[#0F0F13]"
        >
          {/* 4x4 grid */}
          {[0.25, 0.5, 0.75].map((t) => (
            <g key={t} stroke="rgba(255,255,255,0.08)" strokeWidth="1">
              <line x1={PAD + t * INNER} y1={PAD} x2={PAD + t * INNER} y2={PAD + INNER} />
              <line x1={PAD} y1={PAD + t * INNER} x2={PAD + INNER} y2={PAD + t * INNER} />
            </g>
          ))}
          {/* Diagonal baseline */}
          <line
            x1={PAD}
            y1={PAD + INNER}
            x2={PAD + INNER}
            y2={PAD}
            stroke="rgba(255,255,255,0.16)"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          {/* Spline curve */}
          <path d={pathD} fill="none" stroke={meta.stroke} strokeWidth="2" strokeLinecap="round" />
          {/* Control points */}
          {activePts.map((pt, idx) => {
            const cx = PAD + pt[0] * INNER;
            const cy = PAD + (1 - pt[1]) * INNER;
            return (
              <circle
                key={`${idx}-${pt[0].toFixed(3)}`}
                cx={cx}
                cy={cy}
                r="4.5"
                fill="#141418"
                stroke={meta.stroke}
                strokeWidth="1.8"
                onDoubleClick={(e) => handleDeletePoint(idx, e)}
                className="cursor-grab active:cursor-grabbing"
              />
            );
          })}
        </svg>
      </div>

      <div className="grid grid-cols-4 gap-1">
        {TONE_CURVE_PRESETS.map((preset) => (
          <button
            key={preset.key}
            type="button"
            onClick={() => onCommit(channel, cloneCurve(preset.points))}
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1 text-[11px] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {preset.label}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-[var(--text-muted)]">
        单击空白加点 · 拖拽平滑调节 · 双击中间点删除
      </p>
    </div>
  );
}
