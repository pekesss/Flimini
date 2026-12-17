import { useRef, useState } from "react";

interface ProSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  formatValue?: (v: number) => string;
  trackGradient?: string;
  onChange: (v: number) => void;
  onCommit: (v: number) => void;
}

export default function ProSlider({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue = 0,
  formatValue,
  trackGradient,
  onChange,
  onCommit,
}: ProSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const span = max - min;
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));
  const zeroPct = Math.max(0, Math.min(100, ((defaultValue - min) / span) * 100));
  const isModified = Math.abs(value - defaultValue) > step * 0.25;

  const computeValue = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return value;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    let raw = min + ratio * span;
    const snapZone = span * 0.018;
    if (Math.abs(raw - defaultValue) < snapZone) {
      raw = defaultValue;
    }
    const stepped = Math.round(raw / step) * step;
    const decimals = step < 1 ? 2 : 0;
    return Number(Math.max(min, Math.min(max, stepped)).toFixed(decimals));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    const next = computeValue(e.clientX);
    onChange(next);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const next = computeValue(e.clientX);
    onChange(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    const next = computeValue(e.clientX);
    onCommit(next);
  };

  const handleReset = () => {
    onChange(defaultValue);
    onCommit(defaultValue);
  };

  const display = formatValue
    ? formatValue(value)
    : `${value > 0 ? "+" : ""}${step < 1 ? value.toFixed(1) : Math.round(value)}`;

  const fillLeft = Math.min(pct, zeroPct);
  const fillWidth = Math.abs(pct - zeroPct);

  return (
    <div className="select-none">
      <div className="mb-1.5 flex items-center justify-between text-[11.5px]">
        <span
          onDoubleClick={handleReset}
          title="双击归零"
          className={`cursor-default font-medium transition-colors ${
            dragging || isModified ? "text-[#F2F2F5]" : "text-[#9A9AA2]"
          }`}
        >
          {label}
        </span>
        <button
          type="button"
          onClick={handleReset}
          title="点击归零"
          className={`tabular-nums font-mono text-[11px] transition-colors ${
            isModified
              ? "text-[#ECECEF] hover:text-white"
              : "text-[#5C5C64] hover:text-[#9A9AA2]"
          }`}
        >
          {display}
        </button>
      </div>

      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleReset}
        className="group relative flex h-5 cursor-ew-resize items-center"
      >
        <div
          style={trackGradient ? { background: trackGradient } : undefined}
          className={`relative h-[3px] w-full rounded-full ${
            trackGradient ? "opacity-85" : "bg-[#09090B] ring-1 ring-white/[0.08]"
          }`}
        >
          {!trackGradient && fillWidth > 0 && (
            <div
              style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
              className="absolute top-0 bottom-0 rounded-full bg-[#D8D8DF]"
            />
          )}

          {defaultValue > min && defaultValue < max && (
            <span
              style={{ left: `${zeroPct}%` }}
              className="pointer-events-none absolute top-1/2 h-2 w-px -translate-x-1/2 -translate-y-1/2 bg-white/30"
            />
          )}
        </div>

        <div
          style={{ left: `${pct}%` }}
          className={`pointer-events-none absolute top-1/2 h-[11px] w-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-black/70 bg-[#F2F2F5] shadow-[0_1px_4px_rgba(0,0,0,0.85)] transition-transform duration-100 ${
            dragging ? "scale-125 bg-white" : "group-hover:scale-110"
          }`}
        />
      </div>
    </div>
  );
}
