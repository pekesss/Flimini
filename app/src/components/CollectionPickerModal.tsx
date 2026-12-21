import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowRightLeft, Copy, FolderHeart, Heart, ListPlus, Plus, X } from "lucide-react";
import { CollectionSummary } from "../types";

interface CollectionPickerModalProps {
  photoIds: string[];
  sourceCollectionId?: string | null;
  onClose: () => void;
  onCompleted: (targetName: string, mode: "copy" | "move", count: number) => void;
}

export default function CollectionPickerModal({
  photoIds,
  sourceCollectionId = null,
  onClose,
  onCompleted,
}: CollectionPickerModalProps) {
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [mode, setMode] = useState<"copy" | "move">("copy");
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCollections = async () => {
    try {
      const list = await invoke<CollectionSummary[]>("list_collections");
      setCollections(list);
    } catch (err) {
      setError(String(err));
    }
  };

  useEffect(() => {
    loadCollections();
  }, []);

  const handleSelectTarget = async (col: CollectionSummary) => {
    if (busy || photoIds.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const effectiveMode = sourceCollectionId ? mode : "copy";
      const count = await invoke<number>("transfer_photos_to_collection", {
        photoIds,
        targetCollectionId: col.id,
        sourceCollectionId: sourceCollectionId ?? null,
        mode: effectiveMode,
      });
      onCompleted(col.name, effectiveMode, count);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await invoke<CollectionSummary>("create_collection", { name: trimmed });
      const effectiveMode = sourceCollectionId ? mode : "copy";
      const count = await invoke<number>("transfer_photos_to_collection", {
        photoIds,
        targetCollectionId: created.id,
        sourceCollectionId: sourceCollectionId ?? null,
        mode: effectiveMode,
      });
      onCompleted(created.name, effectiveMode, count);
      onClose();
    } catch (err) {
      setError(String(err));
      setBusy(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[#1C1C20] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <ListPlus className="h-4 w-4 text-[#0A84FF]" />
            <h3 className="text-[14.5px] font-semibold text-[#F5F5F7]">
              放入收藏集（已选 {photoIds.length} 张）
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3.5 p-5">
          {sourceCollectionId ? (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-white/[0.04] p-1 text-[12px]">
              <button
                type="button"
                onClick={() => setMode("copy")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
                  mode === "copy"
                    ? "bg-[#0A84FF] text-white"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Copy className="h-3.5 w-3.5" />
                复制到目标收藏集
              </button>
              <button
                type="button"
                onClick={() => setMode("move")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
                  mode === "move"
                    ? "bg-[#0A84FF] text-white"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                移动到目标收藏集
              </button>
            </div>
          ) : (
            <p className="rounded-lg border border-[var(--border-subtle)] bg-white/[0.02] px-3 py-2 text-[11.5px] text-[var(--text-muted)]">
              采用轻量关联方式加入收藏集，零额外占用硬盘空间，原胶卷底片保持完整不变。
            </p>
          )}

          <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
            {collections.map((col) => {
              const isSelf = col.id === sourceCollectionId;
              return (
                <button
                  key={col.id}
                  type="button"
                  disabled={busy || isSelf}
                  onClick={() => handleSelectTarget(col)}
                  className="flex w-full items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-white/[0.03] px-3.5 py-2.5 text-left transition hover:border-[#0A84FF]/60 hover:bg-[#0A84FF]/10 disabled:opacity-40"
                >
                  <span className="flex items-center gap-2.5 text-[13px] font-medium text-[#F5F5F7]">
                    {col.isSystem ? (
                      <Heart className="h-3.5 w-3.5 fill-[#FF453A] text-[#FF453A]" />
                    ) : (
                      <FolderHeart className="h-3.5 w-3.5 text-[#E8A849]" />
                    )}
                    {col.name}
                    {isSelf && <span className="text-[11px] text-[#636366]">（当前收藏集）</span>}
                  </span>
                  <span className="tabular-nums text-[11.5px] text-[var(--text-muted)]">
                    {col.photoCount} 张
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleCreateAndAdd} className="flex items-center gap-2 pt-1">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="新建收藏集名称，如：2026 年度精选..."
              className="h-9 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[#141416] px-3 text-[12.5px] text-[#F5F5F7] placeholder-[#636366] outline-none focus:border-[#0A84FF]"
            />
            <button
              type="submit"
              disabled={busy || !newName.trim()}
              className="flex h-9 shrink-0 items-center gap-1 rounded-xl bg-[#0A84FF] px-3.5 text-[12px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-45"
            >
              <Plus className="h-3.5 w-3.5" />
              新建并放入
            </button>
          </form>

          {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}
        </div>
      </div>
    </div>
  );
}
