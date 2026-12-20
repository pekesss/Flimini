import { useEffect, useRef } from "react";
import { PhotoEditParams, resolveAspectRatio } from "../types";

interface CropOverlayProps {
  edit: PhotoEditParams;
  boxWidth: number;
  boxHeight: number;
  onChange: (next: PhotoEditParams) => void;
  onCommit: (next: PhotoEditParams) => void;
}

type HandleKind = "move" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "w" | "e";

export default function CropOverlay({
  edit,
  boxWidth,
  boxHeight,
  onChange,
  onCommit,
}: CropOverlayProps) {
  const onChangeRef = useRef(onChange);
  const onCommitRef = useRef(onCommit);
  onChangeRef.current = onChange;
  onCommitRef.current = onCommit;

  const dragRef = useRef<{
    kind: HandleKind;
    startX: number;
    startY: number;
    startEdit: PhotoEditParams;
    latestEdit: PhotoEditParams;
  } | null>(null);

  // Clear any in-flight drag when switching crop aspect presets
  useEffect(() => {
    dragRef.current = null;
  }, [edit.aspectRatio]);

  const lockedRatio = resolveAspectRatio(edit.aspectRatio, boxWidth, boxHeight);

  useEffect(() => {
    const onPointerMove = (ev: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag || boxWidth <= 0 || boxHeight <= 0) return;

      // Guard against stuck drags when left button was released outside/during listener rebind
      if ((ev.buttons & 1) === 0) {
        const latest = drag.latestEdit;
        dragRef.current = null;
        onCommitRef.current(latest);
        return;
      }

      const dx = (ev.clientX - drag.startX) / boxWidth;
      const dy = (ev.clientY - drag.startY) / boxHeight;
      const s = drag.startEdit;
      const minSize = 0.08;

      let x = s.cropX;
      let y = s.cropY;
      let w = s.cropW;
      let h = s.cropH;

      if (drag.kind === "move") {
        x = Math.max(0, Math.min(1 - s.cropW, s.cropX + dx));
        y = Math.max(0, Math.min(1 - s.cropH, s.cropY + dy));
      } else {
        if (drag.kind.includes("w")) {
          const maxLeft = s.cropX + s.cropW - minSize;
          const nextX = Math.max(0, Math.min(maxLeft, s.cropX + dx));
          w = s.cropW + (s.cropX - nextX);
          x = nextX;
        }
        if (drag.kind.includes("e")) {
          w = Math.max(minSize, Math.min(1 - s.cropX, s.cropW + dx));
        }
        if (drag.kind.includes("n")) {
          const maxTop = s.cropY + s.cropH - minSize;
          const nextY = Math.max(0, Math.min(maxTop, s.cropY + dy));
          h = s.cropH + (s.cropY - nextY);
          y = nextY;
        }
        if (drag.kind.includes("s")) {
          h = Math.max(minSize, Math.min(1 - s.cropY, s.cropH + dy));
        }

        if (lockedRatio) {
          const imgAspect = boxWidth / boxHeight;
          const normRatio = lockedRatio / imgAspect;
          const anchorRight = drag.kind.includes("w");
          const anchorBottom = drag.kind.includes("n");

          if (drag.kind === "n" || drag.kind === "s") {
            w = h * normRatio;
            if (x + w > 1) {
              w = 1 - x;
              h = w / normRatio;
              if (anchorBottom) {
                y = s.cropY + s.cropH - h;
              }
            }
          } else {
            h = w / normRatio;
            if (anchorBottom) {
              const bottom = s.cropY + s.cropH;
              y = bottom - h;
              if (y < 0) {
                y = 0;
                h = bottom;
                w = h * normRatio;
                if (anchorRight) x = s.cropX + s.cropW - w;
              }
            } else if (y + h > 1) {
              h = 1 - y;
              w = h * normRatio;
              if (anchorRight) x = s.cropX + s.cropW - w;
            }
          }
          x = Math.max(0, Math.min(1 - minSize, x));
          y = Math.max(0, Math.min(1 - minSize, y));
          w = Math.max(minSize, Math.min(1 - x, w));
          h = Math.max(minSize, Math.min(1 - y, h));
        }
      }

      const next: PhotoEditParams = {
        ...s,
        cropX: Number(x.toFixed(4)),
        cropY: Number(y.toFixed(4)),
        cropW: Number(w.toFixed(4)),
        cropH: Number(h.toFixed(4)),
      };
      drag.latestEdit = next;
      onChangeRef.current(next);
    };

    const finishDrag = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      onCommitRef.current(drag.latestEdit);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", finishDrag);
    window.addEventListener("pointercancel", finishDrag);
    window.addEventListener("blur", finishDrag);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", finishDrag);
      window.removeEventListener("pointercancel", finishDrag);
      window.removeEventListener("blur", finishDrag);
    };
  }, [boxWidth, boxHeight, lockedRatio]);

  const startDrag = (kind: HandleKind) => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      startEdit: edit,
      latestEdit: edit,
    };
  };

  const leftPct = edit.cropX * 100;
  const topPct = edit.cropY * 100;
  const widthPct = edit.cropW * 100;
  const heightPct = edit.cropH * 100;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 select-none overflow-hidden">
      <div
        style={{ height: `${topPct}%` }}
        className="absolute top-0 right-0 left-0 bg-black/60"
      />
      <div
        style={{ top: `${topPct + heightPct}%` }}
        className="absolute right-0 bottom-0 left-0 bg-black/60"
      />
      <div
        style={{ top: `${topPct}%`, height: `${heightPct}%`, width: `${leftPct}%` }}
        className="absolute left-0 bg-black/60"
      />
      <div
        style={{
          top: `${topPct}%`,
          height: `${heightPct}%`,
          left: `${leftPct + widthPct}%`,
        }}
        className="absolute right-0 bg-black/60"
      />

      <div
        onPointerDown={startDrag("move")}
        style={{
          left: `${leftPct}%`,
          top: `${topPct}%`,
          width: `${widthPct}%`,
          height: `${heightPct}%`,
        }}
        className="pointer-events-auto absolute cursor-grab border border-white/85 shadow-[0_0_0_1px_rgba(0,0,0,0.4)] active:cursor-grabbing"
      >
        <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
          <div className="border-r border-b border-white/25" />
          <div className="border-r border-b border-white/25" />
          <div className="border-b border-white/25" />
          <div className="border-r border-b border-white/25" />
          <div className="border-r border-b border-white/25" />
          <div className="border-b border-white/25" />
          <div className="border-r border-white/25" />
          <div className="border-r border-white/25" />
          <div />
        </div>

        <div
          onPointerDown={startDrag("nw")}
          className="absolute -top-1.5 -left-1.5 h-5 w-5 cursor-nwse-resize border-t-[3px] border-l-[3px] border-white"
        />
        <div
          onPointerDown={startDrag("ne")}
          className="absolute -top-1.5 -right-1.5 h-5 w-5 cursor-nesw-resize border-t-[3px] border-r-[3px] border-white"
        />
        <div
          onPointerDown={startDrag("sw")}
          className="absolute -bottom-1.5 -left-1.5 h-5 w-5 cursor-nesw-resize border-b-[3px] border-l-[3px] border-white"
        />
        <div
          onPointerDown={startDrag("se")}
          className="absolute -right-1.5 -bottom-1.5 h-5 w-5 cursor-nwse-resize border-r-[3px] border-b-[3px] border-white"
        />

        <div
          onPointerDown={startDrag("n")}
          className="absolute -top-1 left-1/2 h-2.5 w-10 -translate-x-1/2 cursor-ns-resize"
        />
        <div
          onPointerDown={startDrag("s")}
          className="absolute -bottom-1 left-1/2 h-2.5 w-10 -translate-x-1/2 cursor-ns-resize"
        />
        <div
          onPointerDown={startDrag("w")}
          className="absolute top-1/2 -left-1 h-10 w-2.5 -translate-y-1/2 cursor-ew-resize"
        />
        <div
          onPointerDown={startDrag("e")}
          className="absolute top-1/2 -right-1 h-10 w-2.5 -translate-y-1/2 cursor-ew-resize"
        />
      </div>
    </div>
  );
}
