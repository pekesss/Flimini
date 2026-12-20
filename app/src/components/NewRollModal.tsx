import { useMemo, useState } from "react";
import { X } from "lucide-react";
import ComboInput from "./ComboInput";
import {
  buildLensComboOptions,
  CAMERA_COMBO_OPTIONS,
  FILM_COMBO_OPTIONS,
  findCameraByInput,
} from "../data/catalog";
import {
  CreateRollInput,
  RollHistoryOptions,
  SCAN_FORMAT_OPTIONS,
} from "../types";

interface NewRollModalProps {
  history: RollHistoryOptions;
  onClose: () => void;
  onSubmit: (input: CreateRollInput) => Promise<void>;
}

export default function NewRollModal({ history, onClose, onSubmit }: NewRollModalProps) {
  const [title, setTitle] = useState("");
  const [filmStock, setFilmStock] = useState(history.filmStocks[0] ?? "Kodak Gold 200");
  const [camera, setCamera] = useState(history.cameras[0] ?? "");
  const [lens, setLens] = useState(history.lenses[0] ?? "");
  const [labName, setLabName] = useState(history.labs[0] ?? "");
  const [scanFormat, setScanFormat] = useState("TIFF");
  const [sceneNotes, setSceneNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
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
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit({
        title: title.trim() || filmStock.trim() || "未命名胶卷",
        filmStock,
        camera,
        lens,
        labName,
        scanFormat,
        sceneNotes,
      });
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg overflow-visible rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] max-h-[calc(100vh-32px)] overflow-y-auto shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-6 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">新建项目（寄前预建档）</h2>
            <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
              已自动记忆你的常用胶卷、机身、镜头与冲扫店，支持下拉或打字联想
            </p>
          </div>
          <button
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
                placeholder="例如：青岛海边周末"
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
                placeholder="例如：淘宝某某冲扫店"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
                相机机身（选填）
              </label>
              <ComboInput
                value={camera}
                onChange={handleCameraChange}
                historyOptions={history.cameras}
                richOptions={CAMERA_COMBO_OPTIONS}
                placeholder="如 Nikon FM2 / 喵2 / Pentax 17"
              />
            </div>
            <div>
              <label className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
                <span>镜头（选填）</span>
                {matchedCamera?.fixedLens && (
                  <span className="text-[11px] font-normal text-[#0A84FF]">已自动填标配</span>
                )}
                {!matchedCamera?.fixedLens && matchedCamera && (
                  <span className="text-[11px] font-normal text-[var(--text-muted)]">
                    已按 {matchedCamera.mount} 置顶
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

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
              预约扫描格式
            </label>
            <div className="flex gap-2">
              {SCAN_FORMAT_OPTIONS.map((fmt) => (
                <button
                  type="button"
                  key={fmt}
                  onClick={() => setScanFormat(fmt)}
                  className={`rounded-full px-4 py-1.5 text-[12px] font-medium transition ${
                    scanFormat === fmt
                      ? "bg-[#0A84FF] text-white"
                      : "border border-[var(--border-subtle)] bg-[var(--hover-bg)] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[12px] font-medium text-[var(--text-secondary)]">
              拍摄场景 / 地点备注
            </label>
            <textarea
              rows={2}
              value={sceneNotes}
              onChange={(e) => setSceneNotes(e.target.value)}
              placeholder="记一下大概拍了什么，方便网盘回片时快速认领"
              className="w-full resize-none rounded-xl border border-[var(--border-subtle)] bg-white/[0.05] px-3 py-2 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[#0A84FF]"
            />
          </div>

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
              disabled={submitting}
              className="h-9 rounded-full bg-[#0A84FF] px-5 text-[13px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-50"
            >
              {submitting ? "保存中..." : "创建待冲扫档案"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
