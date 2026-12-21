import React, { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Contrast,
  Crop,
  FlipHorizontal2,
  FlipVertical2,
  Pipette,
  Redo2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Undo2,
} from "lucide-react";
import HistogramChart from "./HistogramChart";
import ProSlider from "./ProSlider";
import ToneCurveEditor from "./ToneCurveEditor";
import { ApertureAutoIcon } from "./FliminiIcons";
import { isCurveModified } from "../utils/toneCurve";
import {
  ASPECT_RATIO_PRESETS,
  DEFAULT_PHOTO_EDIT,
  isAspectPortrait,
  isPhotoEdited,
  matchesAspectFamily,
  PhotoEditParams,
  PhotoItem,
} from "../types";

export interface BasicColorValues {
  temperature: number;
  tint: number;
  exposure: number;
  highlights: number;
  shadows: number;
  contrast: number;
  vibrance: number;
}

export interface AutoEnhanceSession {
  photoId: string;
  sceneLabel: string;
  before: BasicColorValues;
  target: BasicColorValues;
  strength: number;
}

export interface EditPanelProps {
  width?: number;
  activePhoto: PhotoItem;
  activeEdit: PhotoEditParams;
  editTab: "color" | "geometry";
  setEditTab: (tab: "color" | "geometry") => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onClose: () => void;
  onDraftEdit: (next: PhotoEditParams) => void;
  onCommitEdit: (photo: PhotoItem, edit: PhotoEditParams, rotation?: number) => void;
  autoBusy: boolean;
  autoSession: AutoEnhanceSession | null;
  setAutoSession: React.Dispatch<React.SetStateAction<AutoEnhanceSession | null>>;
  onAutoEnhance: (photo: PhotoItem) => void;
  interpolateAutoEdit: (
    base: PhotoEditParams,
    before: BasicColorValues,
    target: BasicColorValues,
    strength: number
  ) => PhotoEditParams;
  syncNotice: string | null;
  negBusy: boolean;
  negSampling: boolean;
  setNegSampling: React.Dispatch<React.SetStateAction<boolean>>;
  onAnalyzeNegative: (
    photo: PhotoItem,
    presetBase?: [number, number, number],
    presetMode?: "color" | "bw"
  ) => void;
  isCollectionView: boolean;
  counts: { all: number; picked: number };
  onSyncColorToRoll: (scope: "picked" | "all") => void;
  orientBusy: boolean;
  orientProgress: { done: number; total: number } | null;
  hasPhotos: boolean;
  onAutoOrientRoll: () => void;
  imgBox: { w: number; h: number };
  onApplyAspectPreset: (photo: PhotoItem, presetKey: string) => void;
  onToggleCropOrientation: (photo: PhotoItem, orientation: "landscape" | "portrait") => void;
}

function EditPanel({
  activePhoto,
  activeEdit,
  editTab,
  setEditTab,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onClose,
  onDraftEdit,
  onCommitEdit,
  autoBusy,
  autoSession,
  setAutoSession,
  onAutoEnhance,
  interpolateAutoEdit,
  syncNotice,
  negBusy,
  negSampling,
  setNegSampling,
  onAnalyzeNegative,
  isCollectionView,
  counts,
  onSyncColorToRoll,
  orientBusy,
  orientProgress,
  hasPhotos,
  onAutoOrientRoll,
  imgBox,
  onApplyAspectPreset,
  onToggleCropOrientation,
  width = 288,
}: EditPanelProps) {
  const [editSections, setEditSections] = useState<{
    basic: boolean;
    curve: boolean;
    negative: boolean;
    sync: boolean;
  }>({
    basic: true,
    curve: false,
    negative: false,
    sync: false,
  });

  const toggleEditSection = (key: "basic" | "curve" | "negative" | "sync") =>
    setEditSections((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <aside
      style={{ width }}
      className="flex shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-chrome)]"
    >
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="grid grid-cols-2 gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11.5px]">
          <button
            onClick={() => setEditTab("color")}
            className={`flex items-center gap-1 rounded-md px-3 py-1 font-medium transition ${
              editTab === "color"
                ? "metal-bevel bg-[var(--active-bg)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" strokeWidth={1.6} />
            调色
          </button>
          <button
            onClick={() => setEditTab("geometry")}
            className={`flex items-center gap-1 rounded-md px-3 py-1 font-medium transition ${
              editTab === "geometry"
                ? "metal-bevel bg-[var(--active-bg)] text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            }`}
          >
            <Crop className="h-3 w-3" strokeWidth={1.6} />
            裁剪
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="返回上一步 (Ctrl+Z)"
            className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition hover:bg-[var(--hover-bg)] disabled:opacity-25"
          >
            <Undo2 className="h-3 w-3" strokeWidth={1.6} />
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="下一步 / 重做 (Ctrl+Y / Ctrl+Shift+Z)"
            className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] transition hover:bg-[var(--hover-bg)] disabled:opacity-25"
          >
            <Redo2 className="h-3 w-3" strokeWidth={1.6} />
          </button>
          <button
            onClick={() => {
              setAutoSession(null);
              onCommitEdit(activePhoto, { ...DEFAULT_PHOTO_EDIT });
            }}
            disabled={!isPhotoEdited(0, activeEdit)}
            title="复原调色、曲线、负片与裁剪（保留照片扶正方向）"
            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11px] font-medium text-[#E8A849] transition hover:bg-[var(--hover-bg)] disabled:opacity-30"
          >
            复原
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div className="h-full overflow-y-auto px-3.5 py-3 pb-6">
          {editTab === "color" ? (
            <div className="space-y-2.5">
              <HistogramChart photoId={activePhoto.id} edit={activeEdit} />

              <button
                type="button"
                disabled={autoBusy}
                title="自动分析曝光与白平衡，生成可撤销的基础优化参数（不改变胶片质感）"
                onClick={() => onAutoEnhance(activePhoto)}
                className="metal-bevel flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[#E8A849]/50 disabled:opacity-45"
              >
                <ApertureAutoIcon className="h-3.5 w-3.5 text-[#E8A849]" />
                {autoBusy ? "分析中..." : "一键自动优化"}
              </button>

              {autoSession &&
                autoSession.photoId === activePhoto.id &&
                (() => {
                  const hasDelta =
                    Math.abs(autoSession.target.temperature - autoSession.before.temperature) >
                      0.5 ||
                    Math.abs(autoSession.target.tint - autoSession.before.tint) > 0.5 ||
                    Math.abs(autoSession.target.exposure - autoSession.before.exposure) > 0.01 ||
                    Math.abs(autoSession.target.highlights - autoSession.before.highlights) > 0.5 ||
                    Math.abs(autoSession.target.shadows - autoSession.before.shadows) > 0.5 ||
                    Math.abs(autoSession.target.contrast - autoSession.before.contrast) > 0.5 ||
                    Math.abs(autoSession.target.vibrance - autoSession.before.vibrance) > 0.5;
                  return (
                    <div className="space-y-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#E8A849]" />
                          场景识别：{autoSession.sceneLabel}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAutoSession(null)}
                          className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                        >
                          收起
                        </button>
                      </div>
                      {hasDelta ? (
                        <ProSlider
                          label="优化强度"
                          value={autoSession.strength}
                          min={0}
                          max={100}
                          step={1}
                          defaultValue={100}
                          formatValue={(v) => `${Math.round(v)}%`}
                          trackGradient="linear-gradient(90deg, rgba(45,45,52,0.85) 0%, rgba(232,168,73,0.75) 100%)"
                          onChange={(v) => {
                            setAutoSession((prev) => (prev ? { ...prev, strength: v } : null));
                            onDraftEdit(
                              interpolateAutoEdit(
                                activeEdit,
                                autoSession.before,
                                autoSession.target,
                                v
                              )
                            );
                          }}
                          onCommit={(v) => {
                            setAutoSession((prev) => (prev ? { ...prev, strength: v } : null));
                            onCommitEdit(
                              activePhoto,
                              interpolateAutoEdit(
                                activeEdit,
                                autoSession.before,
                                autoSession.target,
                                v
                              )
                            );
                          }}
                        />
                      ) : (
                        <p className="text-[11px] text-[var(--text-muted)]">
                          原片曝光与反差已均衡，保持自然观感
                        </p>
                      )}
                    </div>
                  );
                })()}

              {syncNotice && (
                <div className="rounded-lg border border-[#34C759]/25 bg-[#34C759]/10 px-3 py-1.5 text-[11px] text-[#34C759]">
                  {syncNotice}
                </div>
              )}

              <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {/* Layer 1: 基本（白平衡与光影） */}
                {(() => {
                  const basicDirty =
                    Math.abs(activeEdit.temperature) > 0.01 ||
                    Math.abs(activeEdit.tint) > 0.01 ||
                    Math.abs(activeEdit.exposure) > 0.005 ||
                    Math.abs(activeEdit.highlights) > 0.01 ||
                    Math.abs(activeEdit.shadows) > 0.01 ||
                    Math.abs(activeEdit.contrast) > 0.01 ||
                    Math.abs(activeEdit.vibrance) > 0.01;
                  return (
                    <div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <button
                          type="button"
                          onClick={() => toggleEditSection("basic")}
                          className="flex flex-1 items-center gap-1.5 text-left text-[12px] font-medium text-[var(--text-primary)]"
                        >
                          {editSections.basic ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          )}
                          <span>基本（白平衡与光影）</span>
                          {basicDirty && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#E8A849]" />
                          )}
                        </button>
                        {basicDirty && (
                          <button
                            type="button"
                            title="重置基本调色"
                            onClick={() => {
                              setAutoSession(null);
                              onCommitEdit(activePhoto, {
                                ...activeEdit,
                                temperature: 0,
                                tint: 0,
                                exposure: 0,
                                highlights: 0,
                                shadows: 0,
                                contrast: 0,
                                vibrance: 0,
                              });
                            }}
                            className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[#E8A849]"
                          >
                            重置
                          </button>
                        )}
                      </div>
                      {editSections.basic && (
                        <div className="space-y-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)]/40 px-3 py-3">
                          <ProSlider
                            label="色温"
                            value={activeEdit.temperature}
                            min={-100}
                            max={100}
                            step={1}
                            trackGradient="linear-gradient(90deg, rgba(59,130,246,0.75) 0%, rgba(45,45,52,0.9) 50%, rgba(245,158,11,0.8) 100%)"
                            onChange={(v) => onDraftEdit({ ...activeEdit, temperature: v })}
                            onCommit={(v) =>
                              onCommitEdit(activePhoto, { ...activeEdit, temperature: v })
                            }
                          />
                          <ProSlider
                            label="色调"
                            value={activeEdit.tint}
                            min={-100}
                            max={100}
                            step={1}
                            trackGradient="linear-gradient(90deg, rgba(34,197,94,0.7) 0%, rgba(45,45,52,0.9) 50%, rgba(236,72,153,0.75) 100%)"
                            onChange={(v) => onDraftEdit({ ...activeEdit, tint: v })}
                            onCommit={(v) => onCommitEdit(activePhoto, { ...activeEdit, tint: v })}
                          />
                          <div className="my-1 h-px bg-[var(--border-subtle)]" />
                          <ProSlider
                            label="曝光"
                            value={activeEdit.exposure}
                            min={-2}
                            max={2}
                            step={0.05}
                            formatValue={(v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`}
                            onChange={(v) => onDraftEdit({ ...activeEdit, exposure: v })}
                            onCommit={(v) =>
                              onCommitEdit(activePhoto, { ...activeEdit, exposure: v })
                            }
                          />
                          <ProSlider
                            label="高光"
                            value={activeEdit.highlights}
                            min={-100}
                            max={100}
                            step={1}
                            onChange={(v) => onDraftEdit({ ...activeEdit, highlights: v })}
                            onCommit={(v) =>
                              onCommitEdit(activePhoto, { ...activeEdit, highlights: v })
                            }
                          />
                          <ProSlider
                            label="阴影"
                            value={activeEdit.shadows}
                            min={-100}
                            max={100}
                            step={1}
                            onChange={(v) => onDraftEdit({ ...activeEdit, shadows: v })}
                            onCommit={(v) =>
                              onCommitEdit(activePhoto, { ...activeEdit, shadows: v })
                            }
                          />
                          <ProSlider
                            label="对比度"
                            value={activeEdit.contrast}
                            min={-100}
                            max={100}
                            step={1}
                            onChange={(v) => onDraftEdit({ ...activeEdit, contrast: v })}
                            onCommit={(v) =>
                              onCommitEdit(activePhoto, { ...activeEdit, contrast: v })
                            }
                          />
                          <ProSlider
                            label="自然饱和度"
                            value={activeEdit.vibrance}
                            min={-100}
                            max={100}
                            step={1}
                            onChange={(v) => onDraftEdit({ ...activeEdit, vibrance: v })}
                            onCommit={(v) =>
                              onCommitEdit(activePhoto, { ...activeEdit, vibrance: v })
                            }
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Layer 2: 色调曲线 */}
                {(() => {
                  const curveDirty =
                    isCurveModified(activeEdit.curveRgb) ||
                    isCurveModified(activeEdit.curveR) ||
                    isCurveModified(activeEdit.curveG) ||
                    isCurveModified(activeEdit.curveB);
                  return (
                    <div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <button
                          type="button"
                          onClick={() => toggleEditSection("curve")}
                          className="flex flex-1 items-center gap-1.5 text-left text-[12px] font-medium text-[var(--text-primary)]"
                        >
                          {editSections.curve ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          )}
                          <span>色调曲线</span>
                          {curveDirty && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#E8A849]" />
                          )}
                        </button>
                        {curveDirty && (
                          <button
                            type="button"
                            title="重置全部通道曲线"
                            onClick={() =>
                              onCommitEdit(activePhoto, {
                                ...activeEdit,
                                curveRgb: [
                                  [0, 0],
                                  [1, 1],
                                ],
                                curveR: [
                                  [0, 0],
                                  [1, 1],
                                ],
                                curveG: [
                                  [0, 0],
                                  [1, 1],
                                ],
                                curveB: [
                                  [0, 0],
                                  [1, 1],
                                ],
                              })
                            }
                            className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[#E8A849]"
                          >
                            重置
                          </button>
                        )}
                      </div>
                      {editSections.curve && (
                        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)]/40 px-3 py-3">
                          <ToneCurveEditor
                            curveRgb={activeEdit.curveRgb}
                            curveR={activeEdit.curveR}
                            curveG={activeEdit.curveG}
                            curveB={activeEdit.curveB}
                            onChange={(ch, pts) => {
                              const field =
                                ch === "rgb"
                                  ? "curveRgb"
                                  : ch === "r"
                                  ? "curveR"
                                  : ch === "g"
                                  ? "curveG"
                                  : "curveB";
                              onDraftEdit({ ...activeEdit, [field]: pts });
                            }}
                            onCommit={(ch, pts) => {
                              const field =
                                ch === "rgb"
                                  ? "curveRgb"
                                  : ch === "r"
                                  ? "curveR"
                                  : ch === "g"
                                  ? "curveG"
                                  : "curveB";
                              onCommitEdit(activePhoto, { ...activeEdit, [field]: pts });
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Layer 3: 负片去色罩（整合底片反相） */}
                {(() => {
                  const negDirty = activeEdit.negEnabled || activeEdit.invert;
                  return (
                    <div>
                      <div className="flex items-center justify-between px-3 py-2">
                        <button
                          type="button"
                          onClick={() => toggleEditSection("negative")}
                          className="flex flex-1 items-center gap-1.5 text-left text-[12px] font-medium text-[var(--text-primary)]"
                        >
                          {editSections.negative ? (
                            <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          )}
                          <span>负片去色罩</span>
                          {negDirty && (
                            <span className="h-1.5 w-1.5 rounded-full bg-[#E8A849]" />
                          )}
                        </button>
                        {negDirty && (
                          <button
                            type="button"
                            title="关闭负片反相与去色罩"
                            onClick={() =>
                              onCommitEdit(activePhoto, {
                                ...activeEdit,
                                negEnabled: false,
                                invert: false,
                              })
                            }
                            className="rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[#E8A849]"
                          >
                            重置
                          </button>
                        )}
                      </div>
                      {editSections.negative && (
                        <div className="space-y-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)]/40 px-3 py-3">
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              disabled={negBusy}
                              title="自动识别片基色罩，按 D = -log10(T / Tbase) 转正"
                              onClick={() => onAnalyzeNegative(activePhoto)}
                              className="metal-bevel flex h-7 items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[#E8A849]/50 disabled:opacity-45"
                            >
                              <Sparkles className="h-3.5 w-3.5 text-[#E8A849]" strokeWidth={1.6} />
                              {negBusy ? "分析中..." : "自动去色罩"}
                            </button>
                            <button
                              type="button"
                              disabled={negBusy}
                              title="开启后点击底片边缘未曝光的橙色片基区域进行精准采样"
                              onClick={() => setNegSampling((v) => !v)}
                              className={`metal-bevel flex h-7 items-center justify-center gap-1 rounded-lg border text-[11.5px] font-medium transition disabled:opacity-45 ${
                                negSampling
                                  ? "border-[#E8A849] bg-[#E8A849]/20 text-[#E8A849]"
                                  : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              <Pipette className="h-3.5 w-3.5" strokeWidth={1.6} />
                              {negSampling ? "请点片基..." : "吸管采片基"}
                            </button>
                          </div>

                          <div className="grid grid-cols-3 gap-1">
                            <button
                              type="button"
                              disabled={negBusy}
                              onClick={() =>
                                onAnalyzeNegative(activePhoto, [0.86, 0.56, 0.35], "color")
                              }
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1 text-[11px] text-[var(--text-secondary)] transition hover:border-[#E8A849]/50 hover:text-[var(--text-primary)] disabled:opacity-45"
                            >
                              柯达暖橙
                            </button>
                            <button
                              type="button"
                              disabled={negBusy}
                              onClick={() =>
                                onAnalyzeNegative(activePhoto, [0.80, 0.58, 0.38], "color")
                              }
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1 text-[11px] text-[var(--text-secondary)] transition hover:border-[#34C759]/50 hover:text-[var(--text-primary)] disabled:opacity-45"
                            >
                              富士绿调
                            </button>
                            <button
                              type="button"
                              disabled={negBusy}
                              onClick={() =>
                                onAnalyzeNegative(activePhoto, [0.88, 0.88, 0.88], "bw")
                              }
                              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1 text-[11px] text-[var(--text-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-45"
                            >
                              黑白透明
                            </button>
                          </div>

                          {activeEdit.negEnabled && (
                            <div className="space-y-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 p-2.5">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onCommitEdit(activePhoto, {
                                        ...activeEdit,
                                        negMode: "color",
                                      })
                                    }
                                    className={`flex-1 rounded py-0.5 transition ${
                                      activeEdit.negMode === "color"
                                        ? "bg-[var(--active-bg)] font-medium text-[var(--text-primary)]"
                                        : "text-[var(--text-muted)]"
                                    }`}
                                  >
                                    彩色负片
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onCommitEdit(activePhoto, {
                                        ...activeEdit,
                                        negMode: "bw",
                                      })
                                    }
                                    className={`flex-1 rounded py-0.5 transition ${
                                      activeEdit.negMode === "bw"
                                        ? "bg-[var(--active-bg)] font-medium text-[var(--text-primary)]"
                                        : "text-[var(--text-muted)]"
                                    }`}
                                  >
                                    黑白负片
                                  </button>
                                </div>
                                <span
                                  title={`当前片基色罩 RGB(${Math.round(activeEdit.negBaseRgb[0] * 255)}, ${Math.round(activeEdit.negBaseRgb[1] * 255)}, ${Math.round(activeEdit.negBaseRgb[2] * 255)})`}
                                  className="h-5 w-5 shrink-0 rounded border border-[var(--border-strong)]"
                                  style={{
                                    backgroundColor: `rgb(${Math.round(activeEdit.negBaseRgb[0] * 255)}, ${Math.round(activeEdit.negBaseRgb[1] * 255)}, ${Math.round(activeEdit.negBaseRgb[2] * 255)})`,
                                  }}
                                />
                              </div>

                              <ProSlider
                                label="相纸反差"
                                value={activeEdit.negGamma}
                                min={0.6}
                                max={1.6}
                                step={0.05}
                                defaultValue={1.05}
                                formatValue={(v) => v.toFixed(2)}
                                onChange={(v) => onDraftEdit({ ...activeEdit, negGamma: v })}
                                onCommit={(v) =>
                                  onCommitEdit(activePhoto, { ...activeEdit, negGamma: v })
                                }
                              />
                              <ProSlider
                                label="黑场密度"
                                value={activeEdit.negBlack}
                                min={-0.25}
                                max={0.25}
                                step={0.01}
                                defaultValue={0}
                                formatValue={(v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}`}
                                onChange={(v) => onDraftEdit({ ...activeEdit, negBlack: v })}
                                onCommit={(v) =>
                                  onCommitEdit(activePhoto, { ...activeEdit, negBlack: v })
                                }
                              />
                              <ProSlider
                                label="高光柔化"
                                value={activeEdit.negRoll}
                                min={0}
                                max={100}
                                step={1}
                                defaultValue={30}
                                formatValue={(v) => `${Math.round(v)}%`}
                                onChange={(v) => onDraftEdit({ ...activeEdit, negRoll: v })}
                                onCommit={(v) =>
                                  onCommitEdit(activePhoto, { ...activeEdit, negRoll: v })
                                }
                              />
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              onCommitEdit(activePhoto, {
                                ...activeEdit,
                                invert: !activeEdit.invert,
                                negEnabled: !activeEdit.invert ? false : activeEdit.negEnabled,
                              })
                            }
                            title="线性反相（适合黑白片或创意反相，不去除橙色色罩）"
                            className={`flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border text-[11px] font-medium transition ${
                              activeEdit.invert
                                ? "border-[#0A84FF]/70 bg-[#0A84FF]/20 text-[#64B5FF]"
                                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            }`}
                          >
                            <Contrast className="h-3.5 w-3.5" />
                            {activeEdit.invert
                              ? "已开启简易线性反相"
                              : "简易线性反相（黑白/创意）"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Layer 4: 同步到当前项目 */}
                {!isCollectionView && (
                  <div>
                    <button
                      type="button"
                      onClick={() => toggleEditSection("sync")}
                      className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-[12px] font-medium text-[var(--text-primary)]"
                    >
                      {editSections.sync ? (
                        <ChevronDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                      )}
                      <span>同步到当前项目</span>
                    </button>
                    {editSections.sync && (
                      <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)]/40 px-3 py-3">
                        <p className="text-[11px] text-[var(--text-muted)]">
                          同步基本调色、曲线与负片去色罩（保留各图裁剪）
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            disabled={counts.picked === 0}
                            onClick={() => onSyncColorToRoll("picked")}
                            className="metal-bevel rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-30"
                          >
                            精选片 ({counts.picked})
                          </button>
                          <button
                            type="button"
                            onClick={() => onSyncColorToRoll("all")}
                            className="metal-bevel rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-1.5 text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)]"
                          >
                            全部 ({counts.all})
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {!isCollectionView && (
                <button
                  type="button"
                  disabled={orientBusy || !hasPhotos}
                  onClick={onAutoOrientRoll}
                  title="批量识别躺倒/倒置照片并自动转正（离线模型，可随时撤销）"
                  className="flex h-7 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 text-[11px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:opacity-45"
                >
                  <Compass
                    className={`h-3 w-3 ${orientBusy ? "animate-spin" : "text-[var(--text-muted)]"}`}
                  />
                  {orientProgress
                    ? `离线智能扶正中 ${orientProgress.done}/${orientProgress.total}`
                    : orientBusy
                    ? "加载模型中..."
                    : "一键离线智能扶正整卷"}
                </button>
              )}
              <div>
                <div className="mb-2 text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)] uppercase">
                  旋转与翻转
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    onClick={() =>
                      onCommitEdit(activePhoto, activeEdit, activePhoto.rotation - 90)
                    }
                    title="左转 90° (L)"
                    className="metal-bevel flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 text-[11px] text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                    左转
                  </button>
                  <button
                    onClick={() =>
                      onCommitEdit(activePhoto, activeEdit, activePhoto.rotation + 90)
                    }
                    title="右转 90° (R)"
                    className="metal-bevel flex flex-col items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 text-[11px] text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)]"
                  >
                    <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                    右转
                  </button>
                  <button
                    onClick={() =>
                      onCommitEdit(activePhoto, { ...activeEdit, flipH: !activeEdit.flipH })
                    }
                    title="水平翻转"
                    className={`metal-bevel flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-[11px] transition ${
                      activeEdit.flipH
                        ? "border-[var(--border-strong)] bg-[var(--active-bg)] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    水平
                  </button>
                  <button
                    onClick={() =>
                      onCommitEdit(activePhoto, { ...activeEdit, flipV: !activeEdit.flipV })
                    }
                    title="垂直翻转"
                    className={`metal-bevel flex flex-col items-center justify-center gap-1 rounded-lg border py-2 text-[11px] transition ${
                      activeEdit.flipV
                        ? "border-[var(--border-strong)] bg-[var(--active-bg)] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <FlipVertical2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                    垂直
                  </button>
                </div>
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <ProSlider
                  label="拉直角度"
                  value={activeEdit.straighten}
                  min={-45}
                  max={45}
                  step={0.5}
                  formatValue={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}°`}
                  onChange={(v) => onDraftEdit({ ...activeEdit, straighten: v })}
                  onCommit={(v) =>
                    onCommitEdit(activePhoto, { ...activeEdit, straighten: v })
                  }
                />
              </div>

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium tracking-[0.08em] text-[var(--text-muted)] uppercase">
                    裁剪比例
                  </span>
                  {(() => {
                    const canOrient =
                      activeEdit.aspectRatio !== "free" && activeEdit.aspectRatio !== "1:1";
                    const curPortrait = isAspectPortrait(
                      activeEdit.aspectRatio,
                      imgBox.w,
                      imgBox.h
                    );
                    return (
                      <div className="flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-[11px]">
                        <button
                          type="button"
                          disabled={!canOrient}
                          onClick={() => onToggleCropOrientation(activePhoto, "landscape")}
                          className={`rounded px-2 py-0.5 transition disabled:opacity-35 ${
                            canOrient && !curPortrait
                              ? "bg-white/[0.14] font-medium text-white"
                              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          横向
                        </button>
                        <button
                          type="button"
                          disabled={!canOrient}
                          onClick={() => onToggleCropOrientation(activePhoto, "portrait")}
                          className={`rounded px-2 py-0.5 transition disabled:opacity-35 ${
                            canOrient && curPortrait
                              ? "bg-white/[0.14] font-medium text-white"
                              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          竖向
                        </button>
                      </div>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {ASPECT_RATIO_PRESETS.map((preset) => {
                    const active = matchesAspectFamily(activeEdit.aspectRatio, preset.key);
                    const displayLabel =
                      active &&
                      preset.key !== "original" &&
                      preset.key !== "free" &&
                      preset.key !== "1:1"
                        ? activeEdit.aspectRatio
                        : preset.label;
                    return (
                      <button
                        key={preset.key}
                        onClick={() => onApplyAspectPreset(activePhoto, preset.key)}
                        className={`rounded-lg border px-2.5 py-1.5 text-left text-[12px] font-medium transition ${
                          active
                            ? "metal-bevel border-white/[0.26] bg-white/[0.13] text-white"
                            : "border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {displayLabel}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-3 text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                  拖动白框四角或内部即可重新构图；切换右上「横向 / 竖向」或再次点击当前比例可翻转方向。
                </p>
              </div>
            </div>
          )}
        </div>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-6 bg-gradient-to-t from-[var(--bg-chrome)] to-transparent" />
      </div>

      <div className="border-t border-[var(--border-subtle)] p-3">
        <button
          onClick={onClose}
          className="metal-bevel h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[12px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)]"
        >
          完成编辑 (E)
        </button>
      </div>
    </aside>
  );
}

export default React.memo(EditPanel);
