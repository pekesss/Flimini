import { useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { X } from "lucide-react";
import ComboInput from "./ComboInput";
import {
  buildLensComboOptions,
  CAMERA_COMBO_OPTIONS,
  FILM_COMBO_OPTIONS,
  findCameraByInput,
} from "../data/catalog";
import { RollHistoryOptions, RollSummary } from "../types";

interface EditRollModalProps {
  roll: RollSummary;
  history: RollHistoryOptions;
  onClose: () => void;
  onSaved: () => void;
}

export default function EditRollModal({
  roll,
  history,
  onClose,
  onSaved,
}: EditRollModalProps) {
  const [title, setTitle] = useState(roll.title);
  const [filmStock, setFilmStock] = useState(roll.filmStock);
  const [camera, setCamera] = useState(roll.camera);
  const [lens, setLens] = useState(roll.lens);
  const [labName, setLabName] = useState(roll.labName);
  const [sceneNotes, setSceneNotes] = useState(roll.sceneNotes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim() || filmStock.trim() || "未命名胶卷";
    setSaving(true);
    setError(null);
    try {
      await invoke("update_roll_meta", {
        input: {
          rollId: roll.id,
          title: cleanTitle,
          filmStock,
          camera,
          lens,
          labName,
          sceneNotes,
        },
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-visible rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">编辑胶卷档案信息</h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
              修改后立即同步至胶卷卡片、导出铭牌水印与接触印样
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
              胶卷型号
            </label>
            <ComboInput
              value={filmStock}
              onChange={setFilmStock}
              historyOptions={history.filmStocks}
              richOptions={FILM_COMBO_OPTIONS}
              placeholder="支持中英文联想，如 炮塔400 / 福马100 / 乐凯C200"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                卷名 / 拍摄主题
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="h-9 w-full rounded-xl border border-[var(--border-subtle)] bg-white/[0.05] px-3 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[#0A84FF]"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                冲扫店铺
              </label>
              <ComboInput
                value={labName}
                onChange={setLabName}
                historyOptions={history.labs}
                placeholder="例如：菲林公社 / 自己扫"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                拍摄机身
              </label>
              <ComboInput
                value={camera}
                onChange={handleCameraChange}
                historyOptions={history.cameras}
                richOptions={CAMERA_COMBO_OPTIONS}
                placeholder="如 Minolta X-700 / Leica M6"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                搭配镜头
                {matchedCamera?.fixedLens && (
                  <span className="ml-1 text-[11px] text-[#E8A849]">（固定镜头）</span>
                )}
              </label>
              <ComboInput
                value={lens}
                onChange={setLens}
                historyOptions={history.lenses}
                richOptions={lensOptions}
                placeholder="如 50mm f/1.4"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
              拍摄备注（可选）
            </label>
            <textarea
              rows={2}
              value={sceneNotes}
              onChange={(e) => setSceneNotes(e.target.value)}
              placeholder="拍摄地点、迫冲档位或拍摄心得..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-white/[0.05] p-2.5 text-[12.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[#0A84FF]"
            />
          </div>

          {error && <p className="text-[12px] text-[#FF453A]">{error}</p>}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[var(--border-strong)] px-4 py-1.5 text-[12.5px] text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-[#0A84FF] px-5 py-1.5 text-[12.5px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-45"
            >
              {saving ? "保存中..." : "保存修改"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
