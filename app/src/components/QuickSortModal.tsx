import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowRightLeft, CheckCircle2, Copy, FolderOutput, X } from "lucide-react";
import { PhotoItem } from "../types";

type SortScope = "picked" | "rejected" | "unflagged" | "selected" | "starred";

interface QuickSortModalProps {
  photos: PhotoItem[];
  selectedIds: Set<string>;
  onClose: () => void;
  onCompleted: (summary: string, wasMove: boolean) => void;
}

const SCOPE_META: { id: SortScope; label: string; defaultFolder: string }[] = [
  { id: "picked", label: "精选", defaultFolder: "精选" },
  { id: "rejected", label: "未选", defaultFolder: "未选" },
  { id: "unflagged", label: "待选", defaultFolder: "待选" },
  { id: "starred", label: "高星 (≥3★)", defaultFolder: "高星精选" },
  { id: "selected", label: "已勾选", defaultFolder: "已勾选" },
];

export default function QuickSortModal({
  photos,
  selectedIds,
  onClose,
  onCompleted,
}: QuickSortModalProps) {
  const counts = useMemo(() => {
    let picked = 0;
    let rejected = 0;
    let unflagged = 0;
    let starred = 0;
    for (const p of photos) {
      if (p.pickStatus === "picked") picked++;
      else if (p.pickStatus === "rejected") rejected++;
      else unflagged++;
      if (p.rating >= 3) starred++;
    }
    return { picked, rejected, unflagged, starred, selected: selectedIds.size };
  }, [photos, selectedIds]);

  const initialScope: SortScope =
    selectedIds.size > 0 ? "selected" : counts.picked > 0 ? "picked" : "unflagged";
  const [scope, setScope] = useState<SortScope>(initialScope);
  const [subfolder, setSubfolder] = useState<string>(
    SCOPE_META.find((s) => s.id === initialScope)?.defaultFolder ?? "精选"
  );
  const [mode, setMode] = useState<"copy" | "move">("copy");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    processed: number;
    skipped: number;
    targetDirs: string[];
  } | null>(null);

  const targetPhotos = useMemo(() => {
    switch (scope) {
      case "picked":
        return photos.filter((p) => p.pickStatus === "picked");
      case "rejected":
        return photos.filter((p) => p.pickStatus === "rejected");
      case "unflagged":
        return photos.filter((p) => p.pickStatus === "unflagged");
      case "starred":
        return photos.filter((p) => p.rating >= 3);
      case "selected":
        return photos.filter((p) => selectedIds.has(p.id));
    }
  }, [photos, scope, selectedIds]);

  const sampleDir = useMemo(() => {
    const first = targetPhotos[0] ?? photos[0];
    if (!first) return "";
    const norm = first.filePath.replace(/\\/g, "/");
    const idx = norm.lastIndexOf("/");
    const parent = idx > 0 ? first.filePath.slice(0, idx) : "";
    return parent ? `${parent}\\${subfolder.trim() || "精选"}` : subfolder;
  }, [targetPhotos, photos, subfolder]);

  const handleSelectScope = (next: SortScope) => {
    setScope(next);
    const meta = SCOPE_META.find((s) => s.id === next);
    if (meta) setSubfolder(meta.defaultFolder);
    setResult(null);
    setError(null);
  };

  const handleRun = async () => {
    if (targetPhotos.length === 0 || !subfolder.trim()) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await invoke<{
        processed: number;
        skipped: number;
        targetDirs: string[];
      }>("quick_sort_photos", {
        request: {
          photoIds: targetPhotos.map((p) => p.id),
          subfolderName: subfolder.trim(),
          mode,
        },
      });
      setResult(res);
      const verb = mode === "move" ? "移动" : "复制";
      onCompleted(
        `已无损${verb} ${res.processed} 张原片到子文件夹「${subfolder.trim()}」`,
        mode === "move"
      );
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <FolderOutput className="h-4 w-4 text-[#E8A849]" />
            <h2 className="text-[14.5px] font-semibold text-[var(--text-primary)]">
              快速分拣原片（源目录建子文件夹）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
              1. 选择要分拣的照片范围
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {SCOPE_META.map((item) => {
                const cnt = counts[item.id];
                const active = scope === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectScope(item.id)}
                    className={`flex items-center justify-between rounded-xl border px-3 py-2 text-[12px] transition ${
                      active
                        ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                    }`}
                  >
                    <span className="font-medium">{item.label}</span>
                    <span className="font-mono text-[11px] opacity-75">{cnt}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
              2. 新建子文件夹名称（建在照片所在源文件夹下）
            </label>
            <input
              type="text"
              value={subfolder}
              onChange={(e) => setSubfolder(e.target.value)}
              placeholder="例如：精选 / 未选 / 待选"
              className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[12.5px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
            />
            {sampleDir && (
              <p className="mt-1.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                输出示例：{sampleDir}
              </p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-muted)]">
              3. 文件操作方式（零压缩直出原片）
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode("copy")}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                  mode === "copy"
                    ? "border-[#0A84FF] bg-[#0A84FF]/16 text-white"
                    : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                }`}
              >
                <Copy className="mt-0.5 h-4 w-4 shrink-0 text-[#34C759]" />
                <div>
                  <div className="text-[12.5px] font-medium">复制到子文件夹</div>
                  <div className="mt-0.5 text-[11px] opacity-75">保留原位置文件，最安全</div>
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode("move")}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition ${
                  mode === "move"
                    ? "border-[#E8A849] bg-[#E8A849]/16 text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                }`}
              >
                <ArrowRightLeft className="mt-0.5 h-4 w-4 shrink-0 text-[#E8A849]" />
                <div>
                  <div className="text-[12.5px] font-medium">移动到子文件夹</div>
                  <div className="mt-0.5 text-[11px] opacity-75">
                    逐张校验并同步更新项目路径
                  </div>
                </div>
              </button>
            </div>
          </div>

          {result && (
            <div className="flex items-start justify-between gap-2 rounded-xl bg-[#30D158]/15 px-3 py-2.5 text-[11.5px] text-[#30D158]">
              <div className="flex min-w-0 items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="min-w-0">
                  <div>
                    已完成：{mode === "move" ? "移动" : "复制"} {result.processed} 张原片
                    {result.skipped > 0 ? `（跳过 ${result.skipped} 张）` : ""}
                  </div>
                  {result.targetDirs[0] && (
                    <div className="mt-0.5 truncate font-mono text-[11px] opacity-85">
                      {result.targetDirs[0]}
                    </div>
                  )}
                </div>
              </div>
              {result.targetDirs[0] && (
                <button
                  type="button"
                  onClick={() => invoke("reveal_in_explorer", { path: result.targetDirs[0] }).catch(() => {})}
                  className="shrink-0 rounded-md border border-[#30D158]/40 bg-[#30D158]/10 px-2 py-0.5 text-[11px] font-medium text-[#30D158] transition hover:bg-[#30D158]/20"
                >
                  打开文件夹
                </button>
              )}
            </div>
          )}

          {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}

          <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[var(--border-strong)] px-4 py-1.5 text-[12px] text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              关闭
            </button>
            <button
              type="button"
              disabled={busy || targetPhotos.length === 0 || !subfolder.trim()}
              onClick={handleRun}
              className="rounded-full bg-[#0A84FF] px-5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-45"
            >
              {busy
                ? "正在无损分拣..."
                : `立即${mode === "move" ? "移动" : "复制"} ${targetPhotos.length} 张原片`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
