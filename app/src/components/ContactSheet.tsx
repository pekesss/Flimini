import React, { useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Check, Download } from "lucide-react";
import { FlagPickIcon, FlagRejectIcon } from "./FliminiIcons";
import { isPhotoEdited, parsePhotoEdit, PhotoItem, RollSummary } from "../types";

type GridDensity = "compact" | "medium" | "large";

interface ContactCardProps {
  photo: PhotoItem;
  index: number;
  isActive: boolean;
  isSelected: boolean;
  onSelect: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
  onOpenSingle: (photo: PhotoItem) => void;
  onToggleCheck: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
  onQuickPick: (photo: PhotoItem, status: PhotoItem["pickStatus"]) => void;
}

const ContactCard = React.memo(function ContactCard({
  photo,
  index,
  isActive,
  isSelected,
  onSelect,
  onOpenSingle,
  onToggleCheck,
  onQuickPick,
}: ContactCardProps) {
  const thumbSrc = photo.thumbPath ? convertFileSrc(photo.thumbPath) : null;
  const edited = isPhotoEdited(photo.rotation, parsePhotoEdit(photo.editJson));
  const normRot = ((photo.rotation % 360) + 360) % 360;
  const isQuarterTurn = normRot === 90 || normRot === 270;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => onSelect(e, photo, index)}
      onDoubleClick={() => onOpenSingle(photo)}
      style={{ contentVisibility: "auto", containIntrinsicSize: "220px 180px" }}
      className={`group relative flex flex-col overflow-hidden rounded-xl border bg-[#121216] p-1.5 transition duration-150 ${
        isSelected
          ? "border-[#0A84FF] shadow-[0_0_16px_rgba(10,132,255,0.28)]"
          : isActive
          ? "border-[#F2F2F5]/90 shadow-[0_0_16px_rgba(255,255,255,0.12)]"
          : "border-white/[0.07] hover:border-white/[0.22]"
      }`}
    >
      <div className="mb-1.5 flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <span className="font-mono tabular-nums text-[11px] tracking-[0.12em] text-[#E8A849]/90">
            {String(photo.frameIndex).padStart(2, "0")}
          </span>
          {edited && (
            <span
              title="已编辑"
              className="rounded bg-white/[0.08] px-1 py-0.2 font-mono text-[8.5px] text-white/70"
            >
              EDITED
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {photo.rating > 0 && (
            <span className="font-mono tabular-nums text-[11px] text-[#E8A849]">
              ★{photo.rating}
            </span>
          )}
          {photo.pickStatus === "picked" && (
            <span className="h-2 w-2 rounded-full bg-[#34C759]" />
          )}
          {photo.pickStatus === "rejected" && (
            <span className="h-2 w-2 rounded-full bg-[#E5484D]" />
          )}
        </div>
      </div>

      <div className="relative aspect-[3/2] w-full overflow-hidden rounded-[6px] bg-[#09090B]">
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={photo.fileName}
            loading="lazy"
            decoding="async"
            style={
              isQuarterTurn
                ? {
                    position: "absolute",
                    left: "50%",
                    top: "50%",
                    width: "66.6667%",
                    height: "150%",
                    maxWidth: "none",
                    maxHeight: "none",
                    transform: `translate(-50%, -50%) rotate(${photo.rotation}deg)`,
                  }
                : { transform: `rotate(${photo.rotation}deg)` }
            }
            className={
              isQuarterTurn
                ? "object-contain opacity-100 transition-transform duration-200"
                : "h-full w-full object-contain opacity-100 transition-transform duration-200"
            }
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-mono text-[11px] text-[#5C5C64]">
            #{photo.frameIndex}
          </div>
        )}

        <button
          type="button"
          role="checkbox"
          aria-checked={isSelected}
          title={isSelected ? "取消勾选" : "勾选用于导出（支持 Ctrl / Shift 多选）"}
          onClick={(e) => onToggleCheck(e, photo, index)}
          className={`absolute top-1.5 right-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full border transition ${
            isSelected
              ? "border-[#0A84FF] bg-[#0A84FF] text-white opacity-100 shadow-md"
              : "border-white/55 bg-black/50 text-transparent opacity-0 backdrop-blur-sm group-hover:opacity-100 hover:border-white"
          }`}
        >
          <Check className="h-3 w-3" strokeWidth={3} />
        </button>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/80 via-black/30 to-transparent px-2 pt-5 pb-1.5 opacity-0 transition-opacity group-hover:opacity-100">
          <span className="truncate font-mono text-[11px] text-white/75">{photo.fileName}</span>
          <div className="pointer-events-auto flex items-center gap-1">
            <button
              type="button"
              title="精选 (P)"
              onClick={(e) => {
                e.stopPropagation();
                onQuickPick(photo, photo.pickStatus === "picked" ? "unflagged" : "picked");
              }}
              className={`rounded p-1 transition ${
                photo.pickStatus === "picked"
                  ? "bg-[#34C759]/25 text-[#34C759]"
                  : "bg-black/50 text-white/75 hover:text-[#34C759]"
              }`}
            >
              <FlagPickIcon className="h-3 w-3" filled={photo.pickStatus === "picked"} />
            </button>
            <button
              type="button"
              title="未选 (X)"
              onClick={(e) => {
                e.stopPropagation();
                onQuickPick(photo, photo.pickStatus === "rejected" ? "unflagged" : "rejected");
              }}
              className={`rounded p-1 transition ${
                photo.pickStatus === "rejected"
                  ? "bg-[#E5484D]/25 text-[#E5484D]"
                  : "bg-black/50 text-white/75 hover:text-[#E5484D]"
              }`}
            >
              <FlagRejectIcon className="h-3 w-3" filled={photo.pickStatus === "rejected"} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});

interface ContactSheetProps {
  roll: RollSummary;
  photos: PhotoItem[];
  activeId: string | null;
  selectedIds: Set<string>;
  onSelect: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
  onOpenSingle: (photo: PhotoItem) => void;
  onToggleCheck: (e: React.MouseEvent, photo: PhotoItem, index: number) => void;
  onQuickPick: (photo: PhotoItem, status: PhotoItem["pickStatus"]) => void;
  onExportSheet: () => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onInvertSelection: () => void;
}

export default function ContactSheet({
  roll,
  photos,
  activeId,
  selectedIds,
  onSelect,
  onOpenSingle,
  onToggleCheck,
  onQuickPick,
  onExportSheet,
  onSelectAll,
  onClearSelection,
  onInvertSelection,
}: ContactSheetProps) {
  const allSelected = photos.length > 0 && selectedIds.size >= photos.length;
  const [density, setDensity] = useState<GridDensity>(() => {
    try {
      const saved = localStorage.getItem("flimini.contactDensity");
      if (saved === "compact" || saved === "medium" || saved === "large") return saved;
    } catch {}
    return "medium";
  });

  const gridColsClass =
    density === "compact"
      ? "grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7"
      : density === "large"
      ? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
      : "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5";

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)]/60 px-5 py-2 text-[11.5px]">
        <div className="flex items-center gap-2.5 text-[var(--text-secondary)]">
          <span className="font-mono tracking-[0.12em] text-[#E8A849] uppercase">
            CONTACT SHEET
          </span>
          <span className="text-[var(--text-muted)]">·</span>
          <span>{roll.filmStock || roll.title}</span>
          <span className="text-[var(--text-muted)]">·</span>
          <span className="tabular-nums text-[var(--text-muted)]">
            共 {photos.length} 帧（双击任意一帧进入大图精看）
          </span>
        </div>
        <div className="flex items-center gap-2">
          {photos.length > 0 && (
            <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-0.5 text-[11px]">
              <button
                type="button"
                onClick={allSelected ? onClearSelection : onSelectAll}
                title={allSelected ? "取消全选 (Ctrl+D)" : "全选当前照片 (Ctrl+A)"}
                className="rounded px-2 py-0.5 text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              >
                {allSelected ? "取消全选" : "全选"}
              </button>
              <button
                type="button"
                onClick={onInvertSelection}
                className="rounded px-2 py-0.5 text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              >
                反选
              </button>
              {selectedIds.size > 0 && (
                <>
                  <span className="h-3 w-px bg-[var(--border-subtle)]" />
                  <span className="px-1.5 font-mono tabular-nums text-[#0A84FF]">
                    已选 {selectedIds.size}
                  </span>
                  <button
                    type="button"
                    onClick={onClearSelection}
                    className="rounded px-1.5 py-0.5 text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                  >
                    清除
                  </button>
                </>
              )}
            </div>
          )}
          <button
            type="button"
            disabled={photos.length === 0}
            onClick={onExportSheet}
            className="flex h-6 items-center gap-1.5 rounded-md border border-[#E8A849]/40 bg-[#E8A849]/14 px-2.5 text-[11px] font-medium text-[#E8A849] transition hover:bg-[#E8A849]/22 disabled:opacity-40"
          >
            <Download className="h-3 w-3" />
            导出整卷印样大图
          </button>
          <div className="flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[11px]">
          {(
            [
              { key: "compact", label: "紧凑" },
              { key: "medium", label: "标准" },
              { key: "large", label: "大图" },
            ] as { key: GridDensity; label: string }[]
          ).map((d) => (
            <button
              key={d.key}
              type="button"
              onClick={() => {
                setDensity(d.key);
                try {
                  localStorage.setItem("flimini.contactDensity", d.key);
                } catch {}
              }}
              className={`rounded px-2 py-0.5 transition ${
                density === d.key
                  ? "bg-[var(--active-bg)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              {d.label}
            </button>
          ))}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {photos.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[13px] text-[var(--text-muted)]">
            当前筛选条件下没有照片
          </div>
        ) : (
          <div className={`grid gap-3 ${gridColsClass}`}>
            {photos.map((p, idx) => (
              <ContactCard
                key={p.id}
                photo={p}
                index={idx}
                isActive={p.id === activeId}
                isSelected={selectedIds.has(p.id)}
                onSelect={onSelect}
                onOpenSingle={onOpenSingle}
                onToggleCheck={onToggleCheck}
                onQuickPick={onQuickPick}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
