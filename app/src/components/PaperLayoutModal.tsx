import { useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpToLine,
  BookOpen,
  CheckCircle2,
  Download,
  FolderOpen,
  ImagePlus,
  Maximize2,
  Minimize2,
  Trash2,
  Type,
  X,
} from "lucide-react";
import ColorGradeFilter from "./ColorGradeFilter";
import { hasColorEdits, parsePhotoEdit, PhotoItem, RollSummary } from "../types";

interface PaperLayoutModalProps {
  roll: RollSummary;
  photos: PhotoItem[];
  libraryRoot: string | null;
  onClose: () => void;
}

interface PaperPreset {
  id: string;
  label: string;
  sub: string;
  w: number;
  h: number;
}

const PAPER_PRESETS: PaperPreset[] = [
  { id: "a4_v", label: "A4 竖版", sub: "210×297mm", w: 2480, h: 3508 },
  { id: "a4_h", label: "A4 横版", sub: "297×210mm", w: 3508, h: 2480 },
  { id: "a5_v", label: "A5 竖版", sub: "148×210mm", w: 1748, h: 2480 },
  { id: "4x6", label: "6寸照片", sub: "4×6 in", w: 1800, h: 2700 },
  { id: "3x4", label: "竖版 3:4", sub: "竖版", w: 2160, h: 2880 },
  { id: "4x5", label: "画册 4:5", sub: "2400×3000", w: 2400, h: 3000 },
  { id: "1x1", label: "方形 1:1", sub: "2400×2400", w: 2400, h: 2400 },
];

const PAPER_COLORS = [
  { hex: "#FFFFFF", label: "纯白" },
  { hex: "#F7F4EE", label: "米白" },
  { hex: "#ECEAE4", label: "浅灰" },
  { hex: "#141417", label: "黑色" },
  { hex: "#1C201D", label: "深绿" },
];

const TEXT_COLORS = ["#1A1A1A", "#5A5750", "#8C6B32", "#F5F5F7", "#A8A59E", "#E5A93B"];

interface PhotoSlot {
  id: string;
  photoId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fit: "cover" | "contain";
}

interface TextItem {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSizeRatio: number;
  fontFamily: "sans_bold" | "sans" | "serif" | "mono";
  color: string;
  align: "left" | "center" | "right";
  letterSpacing: number;
}

type Selection = { kind: "photo"; id: string } | { kind: "text"; id: string } | null;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function safeSegment(raw: string): string {
  return raw.trim().replace(/[<>:"/\\|?*]+/g, "_") || "Layout";
}

function buildTemplate(
  tpl: "gallery" | "pair" | "magazine" | "grid4" | "blank",
  photos: PhotoItem[],
  roll: RollSummary,
  isDarkPaper: boolean,
  isLandscapePaper: boolean
): { slots: PhotoSlot[]; texts: TextItem[] } {
  const textCol = isDarkPaper ? "#F2F0EC" : "#1A1A1A";
  const subCol = isDarkPaper ? "#A8A59E" : "#6E6A62";
  const pick = (i: number) => photos[i % Math.max(photos.length, 1)]?.id ?? "";
  const titleText = roll.title || "UNTITLED ROLL";
  const subText = [roll.filmStock, roll.camera].filter(Boolean).join(" · ") || "35MM FILM ARCHIVE";

  if (tpl === "blank" || photos.length === 0) {
    return { slots: [], texts: [] };
  }

  if (tpl === "gallery") {
    return {
      slots: [
        {
          id: uid("p"),
          photoId: pick(0),
          x: 0.1,
          y: 0.09,
          w: 0.8,
          h: 0.7,
          fit: "contain",
        },
      ],
      texts: [
        {
          id: uid("t"),
          text: titleText,
          x: 0.5,
          y: 0.84,
          fontSizeRatio: 0.032,
          fontFamily: "serif",
          color: textCol,
          align: "center",
          letterSpacing: 0.06,
        },
        {
          id: uid("t"),
          text: subText.toUpperCase(),
          x: 0.5,
          y: 0.895,
          fontSizeRatio: 0.016,
          fontFamily: "mono",
          color: subCol,
          align: "center",
          letterSpacing: 0.14,
        },
      ],
    };
  }

  if (tpl === "pair") {
    const slots: PhotoSlot[] = isLandscapePaper
      ? [
          { id: uid("p"), photoId: pick(0), x: 0.06, y: 0.12, w: 0.42, h: 0.68, fit: "cover" },
          { id: uid("p"), photoId: pick(1), x: 0.52, y: 0.12, w: 0.42, h: 0.68, fit: "cover" },
        ]
      : [
          { id: uid("p"), photoId: pick(0), x: 0.09, y: 0.07, w: 0.82, h: 0.37, fit: "cover" },
          { id: uid("p"), photoId: pick(1), x: 0.09, y: 0.47, w: 0.82, h: 0.37, fit: "cover" },
        ];
    return {
      slots,
      texts: [
        {
          id: uid("t"),
          text: `${titleText}  —  ${subText}`,
          x: 0.5,
          y: 0.89,
          fontSizeRatio: 0.019,
          fontFamily: "mono",
          color: subCol,
          align: "center",
          letterSpacing: 0.1,
        },
      ],
    };
  }

  if (tpl === "magazine") {
    return {
      slots: [
        { id: uid("p"), photoId: pick(0), x: 0.07, y: 0.07, w: 0.86, h: 0.44, fit: "cover" },
        { id: uid("p"), photoId: pick(1), x: 0.07, y: 0.54, w: 0.415, h: 0.3, fit: "cover" },
        { id: uid("p"), photoId: pick(2), x: 0.515, y: 0.54, w: 0.415, h: 0.3, fit: "cover" },
      ],
      texts: [
        {
          id: uid("t"),
          text: titleText,
          x: 0.07,
          y: 0.875,
          fontSizeRatio: 0.028,
          fontFamily: "sans_bold",
          color: textCol,
          align: "left",
          letterSpacing: 0.04,
        },
        {
          id: uid("t"),
          text: subText.toUpperCase(),
          x: 0.93,
          y: 0.885,
          fontSizeRatio: 0.015,
          fontFamily: "mono",
          color: subCol,
          align: "right",
          letterSpacing: 0.12,
        },
      ],
    };
  }

  return {
    slots: [
      { id: uid("p"), photoId: pick(0), x: 0.07, y: 0.07, w: 0.415, h: 0.38, fit: "cover" },
      { id: uid("p"), photoId: pick(1), x: 0.515, y: 0.07, w: 0.415, h: 0.38, fit: "cover" },
      { id: uid("p"), photoId: pick(2), x: 0.07, y: 0.48, w: 0.415, h: 0.38, fit: "cover" },
      { id: uid("p"), photoId: pick(3), x: 0.515, y: 0.48, w: 0.415, h: 0.38, fit: "cover" },
    ],
    texts: [
      {
        id: uid("t"),
        text: `${titleText}  ·  ${subText}`,
        x: 0.5,
        y: 0.9,
        fontSizeRatio: 0.018,
        fontFamily: "mono",
        color: subCol,
        align: "center",
        letterSpacing: 0.1,
      },
    ],
  };
}

function cssFontFamily(family: TextItem["fontFamily"]): string {
  if (family === "serif") return "FliminiSerif, Georgia, serif";
  if (family === "mono") return "FliminiMono, monospace";
  return "FliminiSans, sans-serif";
}

export default function PaperLayoutModal({
  roll,
  photos,
  libraryRoot,
  onClose,
}: PaperLayoutModalProps) {
  const [paperId, setPaperId] = useState<string>("a4_v");
  const [paperColor, setPaperColor] = useState<string>("#F7F4EE");
  const [maximized, setMaximized] = useState(false);
  const paper = useMemo(
    () => PAPER_PRESETS.find((p) => p.id === paperId) ?? PAPER_PRESETS[0],
    [paperId]
  );
  const isDarkPaper = paperColor === "#141417" || paperColor === "#1C201D";

  const initial = useMemo(
    () => buildTemplate("magazine", photos, roll, false, false),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [slots, setSlots] = useState<PhotoSlot[]>(initial.slots);
  const [texts, setTexts] = useState<TextItem[]>(initial.texts);
  const [selection, setSelection] = useState<Selection>(null);
  const [snapGuide, setSnapGuide] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });

  const [format, setFormat] = useState<"jpg" | "png">("jpg");
  const [outputDir, setOutputDir] = useState<string>(() => {
    const base = libraryRoot ? `${libraryRoot}\\Exports` : "D:\\FliminiLibrary\\Exports";
    return `${base}\\${safeSegment(roll.title)}`;
  });
  const [fileName, setFileName] = useState<string>(`${safeSegment(roll.title)}_A4_Layout`);
  const [exporting, setExporting] = useState(false);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null);
  const [paperPxWidth, setPaperPxWidth] = useState(440);

  const photoMap = useMemo(() => {
    const m = new Map<string, PhotoItem>();
    for (const p of photos) m.set(p.id, p);
    return m;
  }, [photos]);

  useEffect(() => {
    const updateSize = () => {
      if (paperRef.current) {
        setPaperPxWidth(paperRef.current.clientWidth || 440);
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (paperRef.current) ro.observe(paperRef.current);
    return () => ro.disconnect();
  }, [paperId, maximized]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selection) {
        e.preventDefault();
        if (selection.kind === "photo") {
          setSlots((prev) => prev.filter((s) => s.id !== selection.id));
        } else {
          setTexts((prev) => prev.filter((t) => t.id !== selection.id));
        }
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selection]);

  const applyTemplate = (tpl: "gallery" | "pair" | "magazine" | "grid4" | "blank") => {
    const next = buildTemplate(tpl, photos, roll, isDarkPaper, paper.w > paper.h);
    setSlots(next.slots);
    setTexts(next.texts);
    setSelection(null);
  };

  const handleAddOrReplacePhoto = (photoId: string, forceAdd = false) => {
    if (!forceAdd && selection?.kind === "photo") {
      setSlots((prev) =>
        prev.map((s) => (s.id === selection.id ? { ...s, photoId } : s))
      );
      return;
    }
    const id = uid("p");
    const offset = (slots.length % 5) * 0.03;
    setSlots((prev) => [
      ...prev,
      {
        id,
        photoId,
        x: Math.min(0.55, 0.14 + offset),
        y: Math.min(0.55, 0.14 + offset),
        w: 0.42,
        h: 0.32,
        fit: "cover",
      },
    ]);
    setSelection({ kind: "photo", id });
  };

  const handleAddText = () => {
    const id = uid("t");
    setTexts((prev) => [
      ...prev,
      {
        id,
        text: "点击右侧编辑文字",
        x: 0.5,
        y: 0.86,
        fontSizeRatio: 0.026,
        fontFamily: "sans_bold",
        color: isDarkPaper ? "#F2F0EC" : "#1A1A1A",
        align: "center",
        letterSpacing: 0.04,
      },
    ]);
    setSelection({ kind: "text", id });
  };

  const startDragPhoto = (e: React.PointerEvent, slot: PhotoSlot) => {
    e.stopPropagation();
    setSelection({ kind: "photo", id: slot.id });
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = slot.x;
    const origY = slot.y;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      let nx = Math.max(0, Math.min(1 - slot.w, origX + dx));
      let ny = Math.max(0, Math.min(1 - slot.h, origY + dy));
      let snapV = false;
      let snapH = false;
      if (Math.abs(nx + slot.w / 2 - 0.5) < 0.015) {
        nx = 0.5 - slot.w / 2;
        snapV = true;
      }
      if (Math.abs(ny + slot.h / 2 - 0.5) < 0.015) {
        ny = 0.5 - slot.h / 2;
        snapH = true;
      }
      setSnapGuide({ v: snapV, h: snapH });
      setSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, x: nx, y: ny } : s)));
    };
    const onUp = () => {
      setSnapGuide({ v: false, h: false });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startResizePhoto = (e: React.PointerEvent, slot: PhotoSlot) => {
    e.stopPropagation();
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origW = slot.w;
    const origH = slot.h;

    const onMove = (ev: PointerEvent) => {
      const dw = (ev.clientX - startX) / rect.width;
      const dh = (ev.clientY - startY) / rect.height;
      const nw = Math.max(0.08, Math.min(1 - slot.x, origW + dw));
      const nh = Math.max(0.08, Math.min(1 - slot.y, origH + dh));
      setSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, w: nw, h: nh } : s)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startDragText = (e: React.PointerEvent, item: TextItem) => {
    e.stopPropagation();
    setSelection({ kind: "text", id: item.id });
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;

    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      let nx = Math.max(0.02, Math.min(0.98, origX + dx));
      const ny = Math.max(0.02, Math.min(0.96, origY + dy));
      let snapV = false;
      if (Math.abs(nx - 0.5) < 0.015) {
        nx = 0.5;
        snapV = true;
      }
      setSnapGuide({ v: snapV, h: false });
      setTexts((prev) => prev.map((t) => (t.id === item.id ? { ...t, x: nx, y: ny } : t)));
    };
    const onUp = () => {
      setSnapGuide({ v: false, h: false });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const selectedPhoto =
    selection?.kind === "photo" ? slots.find((s) => s.id === selection.id) ?? null : null;
  const selectedText =
    selection?.kind === "text" ? texts.find((t) => t.id === selection.id) ?? null : null;

  const handleChooseDir = async () => {
    const picked = await open({ directory: true, multiple: false, title: "选择导出目录" });
    if (picked && typeof picked === "string") setOutputDir(picked);
  };

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    setSavedPath(null);
    try {
      const out = await invoke<string>("export_paper_layout", {
        request: {
          outputDir,
          fileName,
          format,
          paperW: paper.w,
          paperH: paper.h,
          paperColor,
          slots: slots.map((s) => ({
            photoId: s.photoId,
            x: s.x,
            y: s.y,
            w: s.w,
            h: s.h,
            fit: s.fit,
          })),
          texts: texts.map((t) => ({
            text: t.text,
            x: t.x,
            y: t.y,
            fontSizeRatio: t.fontSizeRatio,
            fontFamily: t.fontFamily,
            color: t.color,
            align: t.align,
            letterSpacing: t.letterSpacing,
          })),
        },
      });
      setSavedPath(out);
    } catch (err) {
      setError(String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md ${
        maximized ? "p-2" : "p-4"
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl transition-all duration-150 ${
          maximized ? "h-full w-full rounded-xl" : "h-[740px] w-full max-w-[1180px] rounded-2xl"
        }`}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-[#E8A849]" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              纸张排版设计工作台 · {paper.label} ({paper.w}×{paper.h}px)
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddText}
              className="flex h-7 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-white/[0.05] px-2.5 text-[11.5px] text-[var(--text-primary)] transition hover:bg-[var(--hover-bg)]"
            >
              <Type className="h-3.5 w-3.5 text-[#E8A849]" />
              添加文字
            </button>
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              title={maximized ? "还原大小" : "最大化工作台"}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              {maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={exporting}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)] disabled:opacity-40"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <div className="flex w-[184px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)]">
            <div className="border-b border-[var(--border-subtle)] px-3 py-2 text-[11px] font-medium text-[var(--text-muted)]">
              {selection?.kind === "photo"
                ? "点击照片替换当前框"
                : `本卷照片（${photos.length}）点击放入`}
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
              {photos.map((p) => {
                const src = p.thumbPath ? convertFileSrc(p.thumbPath) : null;
                return (
                  <div
                    key={p.id}
                    className="group relative overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-black/50 transition hover:border-[#0A84FF]/70"
                  >
                    <button
                      type="button"
                      onClick={() => handleAddOrReplacePhoto(p.id, false)}
                      className="block aspect-[3/2] w-full overflow-hidden"
                    >
                      {src && (
                        <img
                          src={src}
                          alt=""
                          style={{ transform: `rotate(${p.rotation}deg)` }}
                          className="h-full w-full object-cover"
                        />
                      )}
                    </button>
                    <span className="pointer-events-none absolute top-1 left-1 rounded bg-black/70 px-1 py-0.5 font-mono text-[11px] text-white/90">
                      {String(p.frameIndex).padStart(2, "0")}
                    </span>
                    <button
                      type="button"
                      title="作为新图层添加到纸面"
                      onClick={() => handleAddOrReplacePhoto(p.id, true)}
                      className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded bg-[#0A84FF] text-white opacity-0 shadow transition group-hover:opacity-100"
                    >
                      <ImagePlus className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <div
            ref={stageRef}
            onPointerDown={() => setSelection(null)}
            style={{
              backgroundColor: "#2A2A31",
              backgroundImage: "radial-gradient(rgba(255,255,255,0.06) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
            className="flex flex-1 items-center justify-center overflow-auto p-6"
          >
            <div
              ref={paperRef}
              style={{
                backgroundColor: paperColor,
                aspectRatio: `${paper.w} / ${paper.h}`,
                height: paper.h >= paper.w ? "100%" : undefined,
                width: paper.w > paper.h ? "100%" : undefined,
                maxHeight: "100%",
                maxWidth: "100%",
              }}
              className="relative select-none overflow-hidden rounded-[2px] shadow-[0_24px_60px_rgba(0,0,0,0.6)] ring-1 ring-white/15"
            >
              {snapGuide.v && (
                <div className="pointer-events-none absolute inset-y-0 left-1/2 z-40 w-px border-l border-dashed border-[#E8A849]" />
              )}
              {snapGuide.h && (
                <div className="pointer-events-none absolute inset-x-0 top-1/2 z-40 h-px border-t border-dashed border-[#E8A849]" />
              )}

              {slots.map((slot) => {
                const photo = photoMap.get(slot.photoId);
                const src = photo?.previewPath
                  ? convertFileSrc(photo.previewPath)
                  : photo?.thumbPath
                    ? convertFileSrc(photo.thumbPath)
                    : null;
                const edit = photo ? parsePhotoEdit(photo.editJson) : null;
                const usingRenderedThumbFallback =
                  !photo?.previewPath && Boolean(src && src.includes("rendered_thumb"));
                const graded = edit ? hasColorEdits(edit) && !usingRenderedThumbFallback : false;
                const filterId = `paper-grade-${slot.id}`;
                const active = selection?.kind === "photo" && selection.id === slot.id;
                return (
                  <div
                    key={slot.id}
                    onPointerDown={(e) => startDragPhoto(e, slot)}
                    style={{
                      left: `${slot.x * 100}%`,
                      top: `${slot.y * 100}%`,
                      width: `${slot.w * 100}%`,
                      height: `${slot.h * 100}%`,
                    }}
                    className={`absolute cursor-move overflow-hidden ${
                      active ? "z-20 ring-2 ring-[#0A84FF]" : "z-10 hover:ring-1 hover:ring-[#0A84FF]/60"
                    }`}
                  >
                    {graded && edit && <ColorGradeFilter id={filterId} edit={edit} />}
                    {src ? (
                      <img
                        src={src}
                        alt=""
                        draggable={false}
                        style={{
                          transform: `rotate(${photo?.rotation ?? 0}deg)`,
                          filter: graded ? `url(#${filterId})` : undefined,
                        }}
                        className={`h-full w-full ${
                          slot.fit === "contain" ? "object-contain" : "object-cover"
                        }`}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-black/15 text-[11px] text-black/45">
                        空图框
                      </div>
                    )}
                    {active && (
                      <div
                        onPointerDown={(e) => startResizePhoto(e, slot)}
                        title="拖动缩放尺寸"
                        className="absolute right-0 bottom-0 h-3.5 w-3.5 cursor-nwse-resize rounded-tl bg-[#0A84FF] ring-2 ring-white"
                      />
                    )}
                  </div>
                );
              })}

              {texts.map((item) => {
                const active = selection?.kind === "text" && selection.id === item.id;
                const fontPx = Math.max(8, item.fontSizeRatio * paperPxWidth);
                const translateX =
                  item.align === "center"
                    ? "-50%"
                    : item.align === "right"
                      ? "-100%"
                      : "0%";
                return (
                  <div
                    key={item.id}
                    onPointerDown={(e) => startDragText(e, item)}
                    style={{
                      left: `${item.x * 100}%`,
                      top: `${item.y * 100}%`,
                      transform: `translateX(${translateX})`,
                      fontSize: `${fontPx}px`,
                      fontFamily: cssFontFamily(item.fontFamily),
                      fontWeight: item.fontFamily === "sans_bold" ? 600 : 400,
                      color: item.color,
                      letterSpacing: `${item.letterSpacing}em`,
                      textAlign: item.align,
                      lineHeight: 1.42,
                    }}
                    className={`absolute z-30 cursor-move whitespace-pre rounded px-1 ${
                      active ? "ring-1 ring-[#0A84FF] bg-[#0A84FF]/10" : "hover:ring-1 hover:ring-[#0A84FF]/50"
                    }`}
                  >
                    {item.text || "（空文字）"}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex w-[288px] shrink-0 flex-col justify-between overflow-y-auto border-l border-[var(--border-subtle)] p-4">
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[11.5px] font-medium text-[var(--text-muted)]">
                  纸张尺寸（300 DPI）
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {PAPER_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPaperId(p.id);
                        setFileName(`${safeSegment(roll.title)}_${p.id.toUpperCase()}`);
                      }}
                      className={`rounded-lg border px-2 py-1.5 text-left transition ${
                        paperId === p.id
                          ? "border-[#0A84FF] bg-[#0A84FF]/16 text-[var(--text-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                      }`}
                    >
                      <div className="text-[11px] font-medium">{p.label}</div>
                      <div className="text-[11px] opacity-70">{p.sub}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11.5px] font-medium text-[var(--text-muted)]">
                  纸张底色
                </label>
                <div className="flex items-center gap-2">
                  {PAPER_COLORS.map((c) => (
                    <button
                      key={c.hex}
                      type="button"
                      title={c.label}
                      onClick={() => setPaperColor(c.hex)}
                      style={{ backgroundColor: c.hex }}
                      className={`h-6 w-6 rounded-full border transition ${
                        paperColor === c.hex
                          ? "scale-110 border-[#0A84FF] ring-2 ring-[#0A84FF]/40"
                          : "border-white/25"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-[11.5px] font-medium text-[var(--text-muted)]">
                  一键套版（可自由拖动缩放）
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: "gallery", label: "单图留白" },
                    { id: "pair", label: "双图并排" },
                    { id: "magazine", label: "杂志三图" },
                    { id: "grid4", label: "四宫格" },
                    { id: "blank", label: "清空画布" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() =>
                        applyTemplate(t.id as "gallery" | "pair" | "magazine" | "grid4" | "blank")
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] py-1.5 text-[11px] text-[var(--text-primary)] transition hover:border-white/25 hover:bg-[var(--hover-bg)]"
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {selectedPhoto && (
                <div className="space-y-2.5 rounded-xl border border-[#0A84FF]/35 bg-[#0A84FF]/[0.06] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-medium text-[var(--text-primary)]">选中照片图层</span>
                    <button
                      type="button"
                      onClick={() => {
                        setSlots((prev) => prev.filter((s) => s.id !== selectedPhoto.id));
                        setSelection(null);
                      }}
                      className="flex items-center gap-1 text-[11px] text-[#FF453A] hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      删除
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["cover", "contain"] as const).map((fit) => (
                      <button
                        key={fit}
                        type="button"
                        onClick={() =>
                          setSlots((prev) =>
                            prev.map((s) => (s.id === selectedPhoto.id ? { ...s, fit } : s))
                          )
                        }
                        className={`rounded-lg border py-1 text-[11px] transition ${
                          selectedPhoto.fit === fit
                            ? "border-[#0A84FF] bg-[#0A84FF]/20 text-[var(--text-primary)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {fit === "cover" ? "铺满裁切" : "完整留白"}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSlots((prev) =>
                          prev.map((s) =>
                            s.id === selectedPhoto.id ? { ...s, x: 0.5 - s.w / 2 } : s
                          )
                        )
                      }
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] py-1 text-[11px] text-[var(--text-primary)] hover:bg-white/[0.09]"
                    >
                      水平居中
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSlots((prev) => [
                          ...prev.filter((s) => s.id !== selectedPhoto.id),
                          selectedPhoto,
                        ])
                      }
                      className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] py-1 text-[11px] text-[var(--text-primary)] hover:bg-white/[0.09]"
                    >
                      <ArrowUpToLine className="h-3 w-3" />
                      置顶图层
                    </button>
                  </div>
                </div>
              )}

              {selectedText && (
                <div className="space-y-2.5 rounded-xl border border-[#0A84FF]/35 bg-[#0A84FF]/[0.06] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-medium text-[var(--text-primary)]">选中文字图层</span>
                    <button
                      type="button"
                      onClick={() => {
                        setTexts((prev) => prev.filter((t) => t.id !== selectedText.id));
                        setSelection(null);
                      }}
                      className="flex items-center gap-1 text-[11px] text-[#FF453A] hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      删除
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={selectedText.text}
                    onChange={(e) =>
                      setTexts((prev) =>
                        prev.map((t) =>
                          t.id === selectedText.id ? { ...t, text: e.target.value } : t
                        )
                      )
                    }
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] p-2 text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                  />
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: "sans_bold", label: "黑体" },
                        { id: "serif", label: "衬线" },
                        { id: "mono", label: "等宽" },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() =>
                          setTexts((prev) =>
                            prev.map((t) =>
                              t.id === selectedText.id ? { ...t, fontFamily: f.id } : t
                            )
                          )
                        }
                        className={`rounded-lg border py-1 text-[11px] ${
                          selectedText.fontFamily === f.id
                            ? "border-[#0A84FF] bg-[#0A84FF]/20 text-[var(--text-primary)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-[var(--text-muted)]">字号</span>
                    <input
                      type="range"
                      min={0.012}
                      max={0.08}
                      step={0.002}
                      value={selectedText.fontSizeRatio}
                      onChange={(e) =>
                        setTexts((prev) =>
                          prev.map((t) =>
                            t.id === selectedText.id
                              ? { ...t, fontSizeRatio: Number(e.target.value) }
                              : t
                          )
                        )
                      }
                      className="flex-1 accent-[#0A84FF]"
                    />
                    <div className="flex items-center gap-0.5">
                      {(
                        [
                          { id: "left", icon: AlignLeft },
                          { id: "center", icon: AlignCenter },
                          { id: "right", icon: AlignRight },
                        ] as const
                      ).map(({ id, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            setTexts((prev) =>
                              prev.map((t) =>
                                t.id === selectedText.id ? { ...t, align: id } : t
                              )
                            )
                          }
                          className={`flex h-6 w-6 items-center justify-center rounded ${
                            selectedText.align === id
                              ? "bg-[#0A84FF] text-white"
                              : "bg-white/[0.05] text-[var(--text-secondary)]"
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {TEXT_COLORS.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() =>
                          setTexts((prev) =>
                            prev.map((t) =>
                              t.id === selectedText.id ? { ...t, color: hex } : t
                            )
                          )
                        }
                        style={{ backgroundColor: hex }}
                        className={`h-5 w-5 rounded-full border ${
                          selectedText.color === hex
                            ? "border-[#0A84FF] ring-2 ring-[#0A84FF]/40"
                            : "border-white/25"
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <div className="grid grid-cols-2 gap-1.5">
                  {(["jpg", "png"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setFormat(fmt)}
                      className={`rounded-lg border py-1 text-[11px] font-medium uppercase ${
                        format === fmt
                          ? "border-[#0A84FF] bg-[#0A84FF]/18 text-[var(--text-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="输出文件名"
                  className="h-7 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                />
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={outputDir}
                    onChange={(e) => setOutputDir(e.target.value)}
                    className="h-7 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                  />
                  <button
                    type="button"
                    onClick={handleChooseDir}
                    title="选择目录"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-white/[0.05] text-[#0A84FF] hover:bg-[var(--hover-bg)]"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-3">
              {savedPath && (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-[#30D158]/15 px-2.5 py-1.5 text-[11px] text-[#30D158]">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">已导出至 {savedPath}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => invoke("reveal_in_explorer", { path: savedPath }).catch(() => {})}
                    className="shrink-0 rounded border border-[#30D158]/40 bg-[#30D158]/10 px-1.5 py-0.5 text-[11px] font-medium text-[#30D158] transition hover:bg-[#30D158]/20"
                  >
                    显示文件
                  </button>
                </div>
              )}
              {error && <p className="text-[11px] text-[#FF453A]">{error}</p>}
              <button
                type="button"
                disabled={exporting || (slots.length === 0 && texts.length === 0)}
                onClick={handleExport}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-full bg-[#0A84FF] text-[12.5px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-45"
              >
                <Download className="h-4 w-4" />
                {exporting ? "300 DPI 高清合成中..." : `导出 ${paper.label} ${format.toUpperCase()}`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
