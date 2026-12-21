import React, { useEffect, useRef, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Check } from "lucide-react";
import { isPhotoEdited, parsePhotoEdit, PhotoItem } from "../types";

const ITEM_GAP = 8;
const OVERSCAN = 5;

interface ThumbCardProps {
  photo: PhotoItem;
  index: number;
  cardWidth: number;
  cardHeight: number;
  itemStride: number;
  isActive: boolean;
  isSelected: boolean;
  inCompare: boolean;
  onSelect: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
  onToggleCheck: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
}

const ThumbCard = React.memo(function ThumbCard({
  photo,
  index,
  cardWidth,
  cardHeight,
  itemStride,
  isActive,
  isSelected,
  inCompare,
  onSelect,
  onToggleCheck,
}: ThumbCardProps) {
  const thumbSrc = photo.thumbPath ? convertFileSrc(photo.thumbPath) : null;
  const edited = isPhotoEdited(photo.rotation, parsePhotoEdit(photo.editJson));
  const normRot = ((photo.rotation % 360) + 360) % 360;
  const isQuarterTurn = normRot === 90 || normRot === 270;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => onSelect(e, photo, index)}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: cardWidth,
        height: cardHeight,
        transform: `translate3d(${index * itemStride}px, 0, 0)`,
      }}
      className={`group flex cursor-pointer items-center justify-center overflow-hidden rounded-lg border bg-[#121216] p-1 transition-colors duration-150 ${
        isSelected
          ? "border-[#0A84FF] shadow-[0_0_12px_rgba(10,132,255,0.28)]"
          : isActive
          ? "border-[#F2F2F5]/90 shadow-[0_0_14px_rgba(255,255,255,0.14)]"
          : inCompare
          ? "border-[#E8A849]"
          : "border-white/[0.07] hover:border-white/[0.22]"
      }`}
    >
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-[5px] bg-[#09090B]">
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt=""
            decoding="async"
            style={
              isQuarterTurn
                ? {
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: Math.max(40, cardHeight - 10),
                    height: Math.max(40, cardWidth - 10),
                    maxWidth: "none",
                    maxHeight: "none",
                    transform: `translate(-50%, -50%) rotate(${photo.rotation}deg)`,
                  }
                : { transform: `rotate(${photo.rotation}deg)` }
            }
            className={
              isQuarterTurn
                ? "object-contain object-center opacity-100"
                : "max-h-full max-w-full object-contain opacity-100"
            }
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-mono text-[11px] text-[#5C5C64]">
            #{photo.frameIndex}
          </div>
        )}

        <div className="absolute top-1 left-1 z-10 flex items-center gap-1 rounded bg-black/65 px-1.5 py-0.5 backdrop-blur-sm">
          <span className="font-mono tabular-nums text-[10px] leading-none tracking-wider text-[#E8A849]/95">
            {String(photo.frameIndex).padStart(2, "0")}
          </span>
          {edited && (
            <span title="已编辑" className="h-1.5 w-1.5 rounded-full bg-white/75" />
          )}
          {photo.pickStatus === "picked" && (
            <span className="h-1.5 w-1.5 rounded-full bg-[#34C759]" />
          )}
          {photo.pickStatus === "rejected" && (
            <span className="h-1.5 w-1.5 rounded-full bg-[#E5484D]" />
          )}
        </div>

        <span
          role="checkbox"
          aria-checked={isSelected}
          title={isSelected ? "取消勾选此张" : "勾选此张用于导出（支持 Ctrl / Shift 多选）"}
          onClick={(e) => onToggleCheck(e, photo, index)}
          className={`absolute top-1 right-1 z-10 flex h-4 w-4 items-center justify-center rounded-full border transition ${
            isSelected
              ? "border-[#0A84FF] bg-[#0A84FF] text-white opacity-100 shadow-md"
              : "border-white/55 bg-black/45 text-transparent opacity-0 backdrop-blur-sm group-hover:opacity-100 hover:border-white"
          }`}
        >
          <Check className="h-2.5 w-2.5" strokeWidth={3} />
        </span>

        {photo.rating > 0 && (
          <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 font-mono tabular-nums text-[11px] text-[#E8A849]">
            ★{photo.rating}
          </span>
        )}
      </div>
    </div>
  );
});

interface FilmstripProps {
  photos: PhotoItem[];
  activeId: string | null;
  activeIndex: number;
  selectedIds: Set<string>;
  compareMode: boolean;
  compareIds: string[];
  height?: number;
  onSelect: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
  onToggleCheck: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
}

function Filmstrip({
  photos,
  activeId,
  activeIndex,
  selectedIds,
  compareMode,
  compareIds,
  height = 112,
  onSelect,
  onToggleCheck,
}: FilmstripProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(1200);

  const cardHeight = Math.max(60, Math.round(height - 20));
  const cardWidth = Math.round(cardHeight * 1.24);
  const itemStride = cardWidth + ITEM_GAP;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setViewportWidth(el.clientWidth || 1200);
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) setViewportWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || activeIndex < 0) return;
    const itemLeft = activeIndex * itemStride;
    const itemRight = itemLeft + cardWidth;
    const viewLeft = el.scrollLeft;
    const viewRight = viewLeft + el.clientWidth;
    if (itemLeft < viewLeft + 16) {
      el.scrollTo({ left: Math.max(0, itemLeft - 24), behavior: "smooth" });
    } else if (itemRight > viewRight - 16) {
      el.scrollTo({ left: Math.max(0, itemRight - el.clientWidth + 24), behavior: "smooth" });
    }
  }, [activeIndex, itemStride, cardWidth]);

  const totalWidth = Math.max(0, photos.length * itemStride - ITEM_GAP);
  const startIdx = Math.max(0, Math.floor(scrollLeft / itemStride) - OVERSCAN);
  const endIdx = Math.min(
    photos.length - 1,
    Math.ceil((scrollLeft + viewportWidth) / itemStride) + OVERSCAN
  );

  const visibleItems: React.ReactNode[] = [];
  for (let i = startIdx; i <= endIdx; i++) {
    const p = photos[i];
    if (!p) continue;
    visibleItems.push(
      <ThumbCard
        key={p.id}
        photo={p}
        index={i}
        cardWidth={cardWidth}
        cardHeight={cardHeight}
        itemStride={itemStride}
        isActive={p.id === activeId}
        isSelected={selectedIds.has(p.id)}
        inCompare={compareMode && compareIds.includes(p.id)}
        onSelect={onSelect}
        onToggleCheck={onToggleCheck}
      />
    );
  }

  return (
    <footer
      ref={containerRef}
      style={{ height }}
      onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
      onWheel={(e) => {
        if (containerRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          containerRef.current.scrollLeft += e.deltaY;
        }
      }}
      className="shrink-0 overflow-x-auto overflow-y-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-filmstrip)] px-4 py-2.5"
    >
      <div className="relative" style={{ width: totalWidth, height: cardHeight }}>
        {visibleItems}
      </div>
    </footer>
  );
}

export default React.memo(Filmstrip);
