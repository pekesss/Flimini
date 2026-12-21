import { useMemo, useState } from "react";
import { ArrowRightLeft, ChevronDown, ChevronRight, Copy, FolderOpen, Link2, PlusCircle, ShieldCheck, X } from "lucide-react";
import ComboInput from "./ComboInput";
import { loadAppSettings } from "../settings";
import {
  buildLensComboOptions,
  CAMERA_COMBO_OPTIONS,
  FILM_COMBO_OPTIONS,
  findCameraByInput,
} from "../data/catalog";
import {
  BatchImportInput,
  FolderInspectResult,
  formatBytes,
  ImportFolderInput,
  RollHistoryOptions,
  RollSummary,
  TransferMode,
} from "../types";

interface ImportModalProps {
  folders: FolderInspectResult[];
  libraryRoot: string | null;
  pendingRolls: RollSummary[];
  history: RollHistoryOptions;
  initialBindRollId?: string | null;
  onClose: () => void;
  onImportSingle: (input: ImportFolderInput) => Promise<void>;
  onImportBatch: (input: BatchImportInput) => Promise<void>;
}

export default function ImportModal({
  folders,
  libraryRoot,
  pendingRolls,
  history,
  initialBindRollId = null,
  onClose,
  onImportSingle,
  onImportBatch,
}: ImportModalProps) {
  const isBatch = folders.length > 1;
  const single = folders[0];
  const allInsideLibrary = folders.every((f) => f.alreadyInLibrary);
  const totalPhotos = folders.reduce((acc, f) => acc + f.photoCount, 0);
  const totalBytes = folders.reduce((acc, f) => acc + f.totalBytes, 0);

  const defaultTransfer: TransferMode =
    libraryRoot && !allInsideLibrary ? loadAppSettings().defaultTransferMode : "reference";
  const [transferMode, setTransferMode] = useState<TransferMode>(defaultTransfer);

  const defaultMode =
    !isBatch && (initialBindRollId || pendingRolls.length > 0) ? "bind" : "new";
  const [mode, setMode] = useState<"bind" | "new">(defaultMode);
  const [selectedRollId, setSelectedRollId] = useState<string>(
    initialBindRollId || pendingRolls[0]?.id || ""
  );
  const [title, setTitle] = useState(single?.folderName ?? "");
  const [filmStock, setFilmStock] = useState(isBatch ? "" : (history.filmStocks[0] ?? ""));
  const [camera, setCamera] = useState(isBatch ? "" : (history.cameras[0] ?? ""));
  const [lens, setLens] = useState(isBatch ? "" : (history.lenses[0] ?? ""));
  const [labName, setLabName] = useState(isBatch ? "" : (history.labs[0] ?? ""));
  const [sceneNotes, setSceneNotes] = useState("");
  const [showBatchFill, setShowBatchFill] = useState(false);
  const [batchRows, setBatchRows] = useState(() =>
    folders.map((f) => ({
      folderPath: f.folderPath,
      folderName: f.folderName,
      photoCount: f.photoCount,
      formats: f.formats,
      totalBytes: f.totalBytes,
      title: f.folderName,
      filmStock: "",
      camera: "",
      lens: "",
      labName: "",
    }))
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateBatchRow = (
    idx: number,
    patch: Partial<(typeof batchRows)[number]>
  ) => {
    setBatchRows((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const applyUniformToBatchRows = () => {
    setBatchRows((prev) =>
      prev.map((row) => ({
        ...row,
        filmStock: filmStock.trim() || row.filmStock,
        camera: camera.trim() || row.camera,
        lens: lens.trim() || row.lens,
        labName: labName.trim() || row.labName,
      }))
    );
  };

  const { options: lensOptions, matchedCamera } = useMemo(
    () => buildLensComboOptions(camera),
    [camera]
  );

  const handleCameraChange = (nextCamera: string) => {
    setCamera(nextCamera);
    const matched = findCameraByInput(nextCamera);
    if (matched?.fixedLens) {
      setLens(matched.fixedLens);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (folders.length === 0 || totalPhotos === 0) {
      setError("未检测到支持的 JPG / BMP / TIFF / PNG 照片。");
      return;
    }
    if (!isBatch && mode === "bind" && !selectedRollId) {
      setError("请选择一卷待冲扫档案，或切换为新建一卷。");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      if (isBatch) {
        await onImportBatch({
          folderPaths: batchRows.map((r) => r.folderPath),
          transferMode,
          filmStock: null,
          camera: null,
          lens: null,
          labName: null,
          items: batchRows.map((r) => ({
            folderPath: r.folderPath,
            title: r.title.trim() || r.folderName,
            filmStock: r.filmStock.trim() || null,
            camera: r.camera.trim() || null,
            lens: r.lens.trim() || null,
            labName: r.labName.trim() || null,
          })),
        });
      } else {
        await onImportSingle({
          folderPath: single.folderPath,
          existingRollId: mode === "bind" ? selectedRollId : null,
          title: mode === "new" ? title : null,
          filmStock: mode === "new" ? filmStock : null,
          camera: mode === "new" ? camera : null,
          lens: mode === "new" ? lens : null,
          labName: mode === "new" ? labName : null,
          sceneNotes: mode === "new" ? sceneNotes : null,
          transferMode,
        });
      }
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div
        className={`w-full ${
          isBatch ? "max-w-3xl" : "max-w-xl"
        } overflow-visible rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] max-h-[calc(100vh-32px)] overflow-y-auto shadow-2xl`}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <FolderOpen className="h-4 w-4 text-[#0A84FF]" />
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">
              {isBatch ? `批量导入 ${folders.length} 卷胶片` : "导入回片文件夹"}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="space-y-4 px-6 py-5">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-4 py-3">
            {isBatch ? (
              <div className="max-h-28 space-y-1.5 overflow-y-auto pr-1">
                {folders.map((f) => (
                  <div key={f.folderPath} className="flex items-center justify-between text-[12px]">
                    <span className="truncate font-medium text-[var(--text-primary)]">{f.folderName}</span>
                    <span className="shrink-0 tabular-nums text-[var(--text-muted)]">
                      {f.photoCount} 张 · {f.formats.join("/")} · {formatBytes(f.totalBytes)}
                    </span>
                  </div>
                ))}
              </div>
            ) : isBatch ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2 text-[11.5px] text-[var(--text-muted)]">
                  <span>逐卷设置项目信息（默认留空，不自动带入历史值）</span>
                  <span className="tabular-nums">共 {batchRows.length} 个项目</span>
                </div>
                <div className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                  {batchRows.map((row, idx) => (
                    <div key={row.folderPath} className="space-y-1.5 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                        <span className="truncate font-mono">{row.folderName}</span>
                        <span className="shrink-0 tabular-nums">
                          {row.photoCount} 张 · {formatBytes(row.totalBytes)}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        <input
                          type="text"
                          value={row.title}
                          onChange={(e) => updateBatchRow(idx, { title: e.target.value })}
                          placeholder="项目名称"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                        <input
                          type="text"
                          value={row.filmStock}
                          onChange={(e) => updateBatchRow(idx, { filmStock: e.target.value })}
                          placeholder="胶卷（选填）"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                        <input
                          type="text"
                          value={row.camera}
                          onChange={(e) => updateBatchRow(idx, { camera: e.target.value })}
                          placeholder="机身（选填）"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                        <input
                          type="text"
                          value={row.labName}
                          onChange={(e) => updateBatchRow(idx, { labName: e.target.value })}
                          placeholder="冲扫店（选填）"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]">
                <button
                  type="button"
                  onClick={() => setShowBatchFill((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-2 text-[12px] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    {showBatchFill ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    )}
                    批量统一填充（同一机身 / 冲扫店时展开）
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {showBatchFill ? "收起" : "可选"}
                  </span>
                </button>
                {showBatchFill && (
                  <div className="space-y-3 border-t border-[var(--border-subtle)] px-3 py-3">
                    <div className="grid grid-cols-2 gap-3">
                      <ComboInput
                        value={filmStock}
                        onChange={setFilmStock}
                        historyOptions={history.filmStocks}
                        richOptions={FILM_COMBO_OPTIONS}
                        placeholder="统一胶卷型号（留空不覆盖）"
                      />
                      <ComboInput
                        value={labName}
                        onChange={setLabName}
                        historyOptions={history.labs}
                        placeholder="统一冲扫店铺（留空不覆盖）"
                      />
                      <ComboInput
                        value={camera}
                        onChange={handleCameraChange}
                        historyOptions={history.cameras}
                        richOptions={CAMERA_COMBO_OPTIONS}
                        placeholder="统一相机机身（留空不覆盖）"
                      />
                      <ComboInput
                        value={lens}
                        onChange={setLens}
                        historyOptions={history.lenses}
                        richOptions={lensOptions}
                        placeholder="统一镜头（留空不覆盖）"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={applyUniformToBatchRows}
                        className="h-7 rounded-lg border border-[#0A84FF]/40 bg-[#0A84FF]/14 px-3 text-[11.5px] font-medium text-[#0A84FF] transition hover:bg-[#0A84FF]/22"
                      >
                        应用到全部 {batchRows.length} 个项目
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
              <>
                <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                  {single.folderName}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-[var(--text-muted)]">{single.folderPath}</div>
              </>
            )}
            <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
              <span className="tabular-nums rounded-full bg-[#0A84FF]/15 px-2.5 py-0.5 font-medium text-[#0A84FF]">
                共 {folders.length} 卷 · {totalPhotos} 张照片
              </span>
              <span className="tabular-nums text-[var(--text-muted)]">{formatBytes(totalBytes)}</span>
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[12px] font-medium text-[var(--text-secondary)]">底片归档方式</span>
              {libraryRoot && (
                <span className="max-w-[260px] truncate text-[11px] text-[var(--text-muted)]">
                  总库：{libraryRoot}
                </span>
              )}
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!libraryRoot || allInsideLibrary}
                onClick={() => setTransferMode("move")}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition disabled:opacity-40 ${
                  transferMode === "move"
                    ? "border-[#0A84FF] bg-[#0A84FF]/12"
                    : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] hover:bg-white/[0.05]"
                }`}
              >
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-[#0A84FF]" />
                  安全转移
                </div>
                <span className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
                  拷贝校验后清理旧目录
                </span>
              </button>

              <button
                type="button"
                disabled={!libraryRoot || allInsideLibrary}
                onClick={() => setTransferMode("copy")}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition disabled:opacity-40 ${
                  transferMode === "copy"
                    ? "border-[#0A84FF] bg-[#0A84FF]/12"
                    : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] hover:bg-white/[0.05]"
                }`}
              >
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
                  <Copy className="h-3.5 w-3.5 text-[#30D158]" />
                  复制到库
                </div>
                <span className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
                  归档进总库并保留原件
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTransferMode("reference")}
                className={`flex flex-col items-start rounded-xl border p-2.5 text-left transition ${
                  transferMode === "reference"
                    ? "border-[#0A84FF] bg-[#0A84FF]/12"
                    : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] hover:bg-white/[0.05]"
                }`}
              >
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-primary)]">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#FF9F0A]" />
                  原地只读
                </div>
                <span className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">
                  不搬动文件、零额外空间
                </span>
              </button>
            </div>
          </div>

          {!isBatch && pendingRolls.length > 0 && (
            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--hover-bg)] p-1">
              <button
                type="button"
                onClick={() => setMode("bind")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-medium transition ${
                  mode === "bind"
                    ? "bg-[#2C2C30] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Link2 className="h-3.5 w-3.5" />
                认领待冲扫档案 ({pendingRolls.length})
              </button>
              <button
                type="button"
                onClick={() => setMode("new")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-medium transition ${
                  mode === "new"
                    ? "bg-[#2C2C30] text-[var(--text-primary)] shadow-sm"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <PlusCircle className="h-3.5 w-3.5" />
                作为新胶卷导入
              </button>
            </div>
          )}

          {!isBatch && mode === "bind" && pendingRolls.length > 0 ? (
            <div className="max-h-44 space-y-2 overflow-y-auto pr-1">
              {pendingRolls.map((roll) => {
                const active = selectedRollId === roll.id;
                return (
                  <button
                    type="button"
                    key={roll.id}
                    onClick={() => setSelectedRollId(roll.id)}
                    className={`flex w-full items-start justify-between rounded-xl border p-3 text-left transition ${
                      active
                        ? "border-[#0A84FF] bg-[#0A84FF]/10"
                        : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] hover:bg-white/[0.05]"
                    }`}
                  >
                    <div>
                      <div className="text-[13px] font-medium text-[var(--text-primary)]">{roll.title}</div>
                      <div className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                        {[roll.filmStock, roll.camera, roll.labName].filter(Boolean).join(" · ") ||
                          "无附加信息"}
                      </div>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#FF9F0A]/15 px-2 py-0.5 text-[11px] text-[#FF9F0A]">
                      待冲扫
                    </span>
                  </button>
                );
              })}
            </div>
          ) : isBatch ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]">
                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2 text-[11.5px] text-[var(--text-muted)]">
                  <span>逐卷设置项目信息（默认留空，不自动带入历史值）</span>
                  <span className="tabular-nums">共 {batchRows.length} 个项目</span>
                </div>
                <div className="max-h-56 divide-y divide-[var(--border-subtle)] overflow-y-auto">
                  {batchRows.map((row, idx) => (
                    <div key={row.folderPath} className="space-y-1.5 px-3 py-2.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                        <span className="truncate font-mono">{row.folderName}</span>
                        <span className="shrink-0 tabular-nums">
                          {row.photoCount} 张 · {formatBytes(row.totalBytes)}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        <input
                          type="text"
                          value={row.title}
                          onChange={(e) => updateBatchRow(idx, { title: e.target.value })}
                          placeholder="项目名称"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                        <input
                          type="text"
                          value={row.filmStock}
                          onChange={(e) => updateBatchRow(idx, { filmStock: e.target.value })}
                          placeholder="胶卷（选填）"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                        <input
                          type="text"
                          value={row.camera}
                          onChange={(e) => updateBatchRow(idx, { camera: e.target.value })}
                          placeholder="机身（选填）"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                        <input
                          type="text"
                          value={row.labName}
                          onChange={(e) => updateBatchRow(idx, { labName: e.target.value })}
                          placeholder="冲扫店（选填）"
                          className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)]">
                <button
                  type="button"
                  onClick={() => setShowBatchFill((v) => !v)}
                  className="flex w-full items-center justify-between px-3 py-2 text-[12px] text-[var(--text-secondary)] transition hover:text-[var(--text-primary)]"
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    {showBatchFill ? (
                      <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                    )}
                    批量统一填充（同一机身 / 冲扫店时展开）
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {showBatchFill ? "收起" : "可选"}
                  </span>
                </button>
                {showBatchFill && (
                  <div className="space-y-3 border-t border-[var(--border-subtle)] px-3 py-3">
                    <div className="grid grid-cols-2 gap-3">
                      <ComboInput
                        value={filmStock}
                        onChange={setFilmStock}
                        historyOptions={history.filmStocks}
                        richOptions={FILM_COMBO_OPTIONS}
                        placeholder="统一胶卷型号（留空不覆盖）"
                      />
                      <ComboInput
                        value={labName}
                        onChange={setLabName}
                        historyOptions={history.labs}
                        placeholder="统一冲扫店铺（留空不覆盖）"
                      />
                      <ComboInput
                        value={camera}
                        onChange={handleCameraChange}
                        historyOptions={history.cameras}
                        richOptions={CAMERA_COMBO_OPTIONS}
                        placeholder="统一相机机身（留空不覆盖）"
                      />
                      <ComboInput
                        value={lens}
                        onChange={setLens}
                        historyOptions={history.lenses}
                        richOptions={lensOptions}
                        placeholder="统一镜头（留空不覆盖）"
                      />
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={applyUniformToBatchRows}
                        className="h-7 rounded-lg border border-[#0A84FF]/40 bg-[#0A84FF]/14 px-3 text-[11.5px] font-medium text-[#0A84FF] transition hover:bg-[#0A84FF]/22"
                      >
                        应用到全部 {batchRows.length} 个项目
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {!isBatch && (
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">胶卷标题</label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-white/[0.05] px-3 text-[13px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                    {isBatch ? "统一胶卷型号（选填）" : "胶卷型号"}
                  </label>
                  <ComboInput
                    value={filmStock}
                    onChange={setFilmStock}
                    historyOptions={history.filmStocks}
                    richOptions={FILM_COMBO_OPTIONS}
                    placeholder="支持中英文联想，如 炮塔400 / 福马100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">冲扫店铺</label>
                  <ComboInput
                    value={labName}
                    onChange={setLabName}
                    historyOptions={history.labs}
                    placeholder="选择或输入冲扫店"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">相机机身</label>
                  <ComboInput
                    value={camera}
                    onChange={handleCameraChange}
                    historyOptions={history.cameras}
                    richOptions={CAMERA_COMBO_OPTIONS}
                    placeholder="如 Nikon FM2 / 喵2 / Pentax 17"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
                    <span>镜头</span>
                    {matchedCamera?.fixedLens && (
                      <span className="text-[11px] text-[#0A84FF]">已自动填标配</span>
                    )}
                    {!matchedCamera?.fixedLens && matchedCamera && (
                      <span className="text-[11px] text-[var(--text-muted)]">
                        {matchedCamera.mount} 置顶
                      </span>
                    )}
                  </label>
                  <ComboInput
                    value={lens}
                    onChange={setLens}
                    historyOptions={history.lenses}
                    richOptions={lensOptions}
                    placeholder="如 七枚玉 / 太苦玛 / 50mm f/1.4"
                  />
                </div>
              </div>
              {!isBatch && (
                <input
                  type="text"
                  value={sceneNotes}
                  onChange={(e) => setSceneNotes(e.target.value)}
                  placeholder="场景备注（选填）"
                  className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-white/[0.05] px-3 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[#0A84FF]"
                />
              )}
            </div>
          )}

          {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 rounded-full border border-[var(--border-subtle)] px-4 text-[13px] text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={submitting || totalPhotos === 0}
              className="h-9 rounded-full bg-[#0A84FF] px-5 text-[13px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-50"
            >
              {submitting
                ? transferMode === "move"
                  ? "安全校验转移中..."
                  : transferMode === "copy"
                  ? "安全复制中..."
                  : "导入中..."
                : isBatch
                ? `确认导入 ${folders.length} 卷`
                : transferMode === "move"
                ? "安全转移并导入"
                : "确认导入胶卷"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
