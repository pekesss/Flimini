import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { CheckCircle2, FolderCheck, FolderCog, HardDrive, ShieldCheck, X } from "lucide-react";
import { FolderInspectResult, formatBytes, LibraryConfig, SetLibraryResult } from "../types";

interface LibrarySetupModalProps {
  config: LibraryConfig;
  isFirstRun: boolean;
  onClose: () => void;
  onSaved: (libraryRoot: string, discovered: FolderInspectResult[]) => void;
  onImportDiscovered: (folders: FolderInspectResult[]) => Promise<void>;
}

export default function LibrarySetupModal({
  config,
  isFirstRun,
  onClose,
  onSaved,
  onImportDiscovered,
}: LibrarySetupModalProps) {
  const [selectedPath, setSelectedPath] = useState(
    config.libraryRoot || config.suggestedDefault
  );
  const [saving, setSaving] = useState(false);
  const [discovered, setDiscovered] = useState<FolderInspectResult[] | null>(null);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleChooseDir = async () => {
    const picked = await open({
      directory: true,
      multiple: false,
      defaultPath: selectedPath,
      title: "选择或新建 Flimini 胶片总库文件夹",
    });
    if (picked && typeof picked === "string") {
      setSelectedPath(picked);
      setDiscovered(null);
      setError(null);
    }
  };

  const handleConfirm = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await invoke<SetLibraryResult>("set_library_root", {
        libraryRoot: selectedPath,
      });
      onSaved(res.libraryRoot, res.discoveredUnindexed);
      if (res.discoveredUnindexed.length > 0) {
        setDiscovered(res.discoveredUnindexed);
      } else {
        onClose();
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleImportAll = async () => {
    if (!discovered) return;
    setImporting(true);
    setError(null);
    try {
      await onImportDiscovered(discovered);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-md">
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] max-h-[calc(100vh-32px)] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0A84FF]/15 text-[#0A84FF]">
              <HardDrive className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
                {isFirstRun ? "选一个地方安放你的胶片底片" : "胶片总库与存储设置"}
              </h2>
              <p className="text-[12px] text-[var(--text-muted)]">
                独立于软件安装目录，升级重装绝不丢片
              </p>
            </div>
          </div>
          {!isFirstRun && (
            <button
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="space-y-4 px-6 py-5">
          {!discovered ? (
            <>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">胶片总库路径</span>
                  <button
                    type="button"
                    onClick={handleChooseDir}
                    className="flex items-center gap-1 rounded-full bg-[var(--active-bg)] px-3 py-1 text-[12px] text-[var(--text-primary)] transition hover:bg-white/[0.14]"
                  >
                    <FolderCog className="h-3.5 w-3.5" />
                    更改 / 选择已有文件夹
                  </button>
                </div>
                <input
                  type="text"
                  value={selectedPath}
                  onChange={(e) => setSelectedPath(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 text-[13px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                />
                <p className="mt-2.5 flex items-center gap-1.5 text-[11.5px] text-[var(--text-muted)]">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#30D158]" />
                  若选择你早已建好的胶卷总文件夹，Flimini 会自动识别里面的子卷。
                </p>
              </div>

              {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}

              <div className="flex justify-end gap-2.5 pt-1">
                {!isFirstRun && (
                  <button
                    type="button"
                    onClick={onClose}
                    className="h-9 rounded-full border border-[var(--border-subtle)] px-4 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                  >
                    取消
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleConfirm}
                  className="h-9 rounded-full bg-[#0A84FF] px-5 text-[13px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-50"
                >
                  {saving ? "校验权限中..." : "确认使用此总库"}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-[#30D158]/25 bg-[#30D158]/10 px-4 py-3">
                <div className="flex items-center gap-2 text-[13px] font-medium text-[#30D158]">
                  <CheckCircle2 className="h-4 w-4" />
                  胶片总库已就绪，并自动发现了 {discovered.length} 卷既有照片
                </div>
                <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
                  这些文件夹已在总库内，原地只读纳管即可，不重复占用空间：
                </p>
              </div>

              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {discovered.map((f) => (
                  <div
                    key={f.folderPath}
                    className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3.5 py-2.5 text-[12.5px]"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <FolderCheck className="h-4 w-4 shrink-0 text-[#0A84FF]" />
                      <span className="truncate font-medium text-[var(--text-primary)]">{f.folderName}</span>
                    </div>
                    <span className="shrink-0 tabular-nums text-[11.5px] text-[var(--text-muted)]">
                      {f.photoCount} 张 · {formatBytes(f.totalBytes)}
                    </span>
                  </div>
                ))}
              </div>

              {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}

              <div className="flex justify-end gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 rounded-full border border-[var(--border-subtle)] px-4 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                >
                  暂不导入
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleImportAll}
                  className="h-9 rounded-full bg-[#0A84FF] px-5 text-[13px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-50"
                >
                  {importing ? "纳管中..." : `一键识别导入全部 ${discovered.length} 卷`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
