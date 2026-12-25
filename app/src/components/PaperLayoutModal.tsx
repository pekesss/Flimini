import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpToLine,
  BookOpen,
  Check,
  CheckCircle2,
  Download,
  FolderOpen,
  ImagePlus,
  Maximize2,
  Minimize2,
  Ruler,
  Save,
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
  externalModalOpen?: boolean;
  onClose: () => void;
}

interface PaperPreset {
  id: string;
  label: string;
  sub: string;
  w: number;
  h: number;
  mmW: number;
  mmH: number;
}

const PAPER_PRESETS: PaperPreset[] = [
  { id: "a4_v", label: "A4 竖版", sub: "210×297mm", w: 2480, h: 3508, mmW: 210, mmH: 297 },
  { id: "a4_h", label: "A4 横版", sub: "297×210mm", w: 3508, h: 2480, mmW: 297, mmH: 210 },
  { id: "a5_v", label: "A5 竖版", sub: "148×210mm", w: 1748, h: 2480, mmW: 148, mmH: 210 },
  { id: "4x6", label: "6寸照片", sub: "4×6 in", w: 1800, h: 2700, mmW: 102, mmH: 152 },
  { id: "3x4", label: "竖版 3:4", sub: "竖版", w: 2160, h: 2880, mmW: 180, mmH: 240 },
  { id: "4x5", label: "画册 4:5", sub: "2400×3000", w: 2400, h: 3000, mmW: 200, mmH: 250 },
  { id: "1x1", label: "方形 1:1", sub: "2400×2400", w: 2400, h: 2400, mmW: 200, mmH: 200 },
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

interface LayoutDraft {
  paperId: string;
  paperColor: string;
  slots: PhotoSlot[];
  texts: TextItem[];
}

interface Snapshot {
  slots: PhotoSlot[];
  texts: TextItem[];
}

type Selection = { kind: "photo"; id: string } | { kind: "text"; id: string } | null;
type ResizeHandle = "nw" | "ne" | "sw" | "se" | "n" | "s" | "w" | "e";
type ClipboardItem =
  | { kind: "photo"; data: Omit<PhotoSlot, "id"> }
  | { kind: "text"; data: Omit<TextItem, "id"> }
  | null;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function safeSegment(raw: string): string {
  return raw.trim().replace(/[<>:"/\\|?*]+/g, "_") || "Layout";
}

function cssFontFamily(family: TextItem["fontFamily"]): string {
  if (family === "serif") return "FliminiSerif, Georgia, serif";
  if (family === "mono") return "FliminiMono, monospace";
  return "FliminiSans, sans-serif";
}

function cloneSnap(slots: PhotoSlot[], texts: TextItem[]): Snapshot {
  return {
    slots: slots.map((s) => ({ ...s })),
    texts: texts.map((t) => ({ ...t })),
  };
}

function draftKey(rollId: string): string {
  return `flimini.paperLayout.${rollId}`;
}

function loadDraft(rollId: string, photos: PhotoItem[]): LayoutDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(rollId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LayoutDraft>;
    const validIds = new Set(photos.map((p) => p.id));
    const slots = Array.isArray(parsed.slots)
      ? parsed.slots.filter((s) => s && validIds.has(s.photoId))
      : [];
    const texts = Array.isArray(parsed.texts) ? parsed.texts : [];
    const paperId =
      typeof parsed.paperId === "string" && PAPER_PRESETS.some((p) => p.id === parsed.paperId)
        ? parsed.paperId
        : "a4_v";
    const paperColor =
      typeof parsed.paperColor === "string" ? parsed.paperColor : "#FFFFFF";
    return { paperId, paperColor, slots, texts };
  } catch {
    return null;
  }
}

export default function PaperLayoutModal({
  roll,
  photos,
  libraryRoot,
  externalModalOpen = false,
  onClose,
}: PaperLayoutModalProps) {
  const initialDraft = useMemo(
    () => loadDraft(roll.id, photos),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [paperId, setPaperId] = useState<string>(initialDraft?.paperId ?? "a4_v");
  const [paperColor, setPaperColor] = useState<string>(initialDraft?.paperColor ?? "#FFFFFF");
  const [maximized, setMaximized] = useState(false);
  const [showRulers, setShowRulers] = useState(true);
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("flimini.paperLeftWidth"));
      return Number.isFinite(v) && v >= 156 && v <= 300 ? v : 188;
    } catch {
      return 188;
    }
  });

  const paper = useMemo(
    () => PAPER_PRESETS.find((p) => p.id === paperId) ?? PAPER_PRESETS[0],
    [paperId]
  );
  const isDarkPaper = paperColor === "#141417" || paperColor === "#1C201D";

  const [slots, setSlots] = useState<PhotoSlot[]>(initialDraft?.slots ?? []);
  const [texts, setTexts] = useState<TextItem[]>(initialDraft?.texts ?? []);
  const [selection, setSelection] = useState<Selection>(null);
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });
  const [cursorNorm, setCursorNorm] = useState<{ x: number; y: number } | null>(null);
  const [dropGhost, setDropGhost] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [dragPayload, setDragPayload] = useState<{
    photoId: string;
    src: string | null;
    rotation: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [activeSizeBadge, setActiveSizeBadge] = useState<{ id: string; text: string } | null>(null);
  const [draftSavedTip, setDraftSavedTip] = useState(false);

  const [, setHistory] = useState<Snapshot[]>([]);
  const [, setFuture] = useState<Snapshot[]>([]);
  const clipboardRef = useRef<ClipboardItem>(null);
  const photoDimsRef = useRef<Map<string, { w: number; h: number }>>(new Map());
  const slotsRef = useRef(slots);
  const textsRef = useRef(texts);
  slotsRef.current = slots;
  textsRef.current = texts;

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
  const [paperPxSize, setPaperPxSize] = useState<{ w: number; h: number }>({ w: 440, h: 622 });

  const photoMap = useMemo(() => {
    const m = new Map<string, PhotoItem>();
    for (const p of photos) m.set(p.id, p);
    return m;
  }, [photos]);

  const pushHistory = useCallback((snap?: Snapshot) => {
    const entry = snap ?? cloneSnap(slotsRef.current, textsRef.current);
    setHistory((prev) => [...prev.slice(-39), entry]);
    setFuture([]);
  }, []);

  const handleSaveDraft = useCallback(() => {
    try {
      const payload: LayoutDraft = {
        paperId,
        paperColor,
        slots: slotsRef.current,
        texts: textsRef.current,
      };
      localStorage.setItem(draftKey(roll.id), JSON.stringify(payload));
      setDraftSavedTip(true);
      setTimeout(() => setDraftSavedTip(false), 2000);
    } catch {
      setError("保存草稿失败，请检查本地存储空间");
    }
  }, [paperId, paperColor, roll.id]);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setFuture((f) => [...f, cloneSnap(slotsRef.current, textsRef.current)]);
      setSlots(last.slots);
      setTexts(last.texts);
      setSelection(null);
      return prev.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setFuture((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setHistory((h) => [...h, cloneSnap(slotsRef.current, textsRef.current)]);
      setSlots(next.slots);
      setTexts(next.texts);
      setSelection(null);
      return prev.slice(0, -1);
    });
  }, []);

  useEffect(() => {
    const updateSize = () => {
      if (paperRef.current) {
        setPaperPxSize({
          w: paperRef.current.clientWidth || 440,
          h: paperRef.current.clientHeight || 622,
        });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (paperRef.current) ro.observe(paperRef.current);
    return () => ro.disconnect();
  }, [paperId, maximized, showRulers, leftWidth]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (externalModalOpen) return;
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveDraft();
        return;
      }

      if (isEditingInput) {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          target.blur();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && selection) {
        e.preventDefault();
        if (selection.kind === "photo") {
          const s = slotsRef.current.find((item) => item.id === selection.id);
          if (s) {
            const { id: _, ...rest } = s;
            clipboardRef.current = { kind: "photo", data: rest };
          }
        } else {
          const t = textsRef.current.find((item) => item.id === selection.id);
          if (t) {
            const { id: _, ...rest } = t;
            clipboardRef.current = { kind: "text", data: rest };
          }
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x" && selection) {
        e.preventDefault();
        pushHistory();
        if (selection.kind === "photo") {
          const s = slotsRef.current.find((item) => item.id === selection.id);
          if (s) {
            const { id: _, ...rest } = s;
            clipboardRef.current = { kind: "photo", data: rest };
            setSlots((prev) => prev.filter((item) => item.id !== selection.id));
          }
        } else {
          const t = textsRef.current.find((item) => item.id === selection.id);
          if (t) {
            const { id: _, ...rest } = t;
            clipboardRef.current = { kind: "text", data: rest };
            setTexts((prev) => prev.filter((item) => item.id !== selection.id));
          }
        }
        setSelection(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && clipboardRef.current) {
        e.preventDefault();
        pushHistory();
        const clip = clipboardRef.current;
        if (clip.kind === "photo") {
          const id = uid("p");
          const nx = Math.min(1 - clip.data.w, clip.data.x + 0.025);
          const ny = Math.min(1 - clip.data.h, clip.data.y + 0.025);
          setSlots((prev) => [...prev, { id, ...clip.data, x: nx, y: ny }]);
          setSelection({ kind: "photo", id });
        } else {
          const id = uid("t");
          const nx = Math.min(0.95, clip.data.x + 0.025);
          const ny = Math.min(0.95, clip.data.y + 0.025);
          setTexts((prev) => [...prev, { id, ...clip.data, x: nx, y: ny }]);
          setSelection({ kind: "text", id });
        }
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (selection) setSelection(null);
        else onClose();
        return;
      }
      if ((e.key === "Delete" || e.key === "Backspace") && selection) {
        e.preventDefault();
        pushHistory();
        if (selection.kind === "photo") {
          setSlots((prev) => prev.filter((s) => s.id !== selection.id));
        } else {
          setTexts((prev) => prev.filter((t) => t.id !== selection.id));
        }
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [externalModalOpen, selection, onClose, handleSaveDraft, handleUndo, handleRedo, pushHistory]);

  const getPhotoDisplayAspect = useCallback(
    (photoId: string) => {
      const photo = photoMap.get(photoId);
      const dims = photoDimsRef.current.get(photoId);
      let natW = dims?.w ?? 0;
      let natH = dims?.h ?? 0;
      if (natW <= 0 || natH <= 0) {
        natW = 3;
        natH = 2;
      }
      const rot = (((photo?.rotation ?? 0) % 360) + 360) % 360;
      const isQuarter = rot === 90 || rot === 270;
      const dispW = isQuarter ? natH : natW;
      const dispH = isQuarter ? natW : natH;
      return Math.max(0.2, Math.min(5, dispW / Math.max(1, dispH)));
    },
    [photoMap]
  );

  const computeDefaultSlotSize = useCallback(
    (photoId: string) => {
      const aspect = getPhotoDisplayAspect(photoId);
      const paperAspect = paper.w / paper.h;
      let w: number;
      let h: number;
      if (aspect >= 1) {
        w = 0.44;
        h = (w * paperAspect) / aspect;
        if (h > 0.52) {
          h = 0.52;
          w = (h * aspect) / paperAspect;
        }
      } else {
        h = 0.42;
        w = (h * aspect) / paperAspect;
        if (w > 0.56) {
          w = 0.56;
          h = (w * paperAspect) / aspect;
        }
      }
      return {
        w: Math.max(0.12, Math.min(0.8, w)),
        h: Math.max(0.12, Math.min(0.8, h)),
      };
    },
    [getPhotoDisplayAspect, paper.w, paper.h]
  );

  const fitSlotToAspect = useCallback(
    (slot: PhotoSlot, targetAspect: number, paperAspect: number): PhotoSlot => {
      const cx = slot.x + slot.w / 2;
      const cy = slot.y + slot.h / 2;
      const oldArea = Math.max(0.01, slot.w * slot.h);
      let nextW = Math.sqrt((oldArea * targetAspect) / paperAspect);
      let nextH = (nextW * paperAspect) / targetAspect;
      if (nextW > 0.96) {
        const s = 0.96 / nextW;
        nextW *= s;
        nextH *= s;
      }
      if (nextH > 0.96) {
        const s = 0.96 / nextH;
        nextW *= s;
        nextH *= s;
      }
      nextW = Math.max(0.06, nextW);
      nextH = Math.max(0.06, nextH);
      const nextX = Math.max(0, Math.min(1 - nextW, cx - nextW / 2));
      const nextY = Math.max(0, Math.min(1 - nextH, cy - nextH / 2));
      return { ...slot, x: nextX, y: nextY, w: nextW, h: nextH };
    },
    []
  );

  const handleChangePaper = useCallback(
    (nextPaper: PaperPreset) => {
      if (nextPaper.id === paper.id) return;
      const oldPaperAspect = paper.w / paper.h;
      const nextPaperAspect = nextPaper.w / nextPaper.h;
      setSlots((prev) =>
        prev.map((s) => {
          const targetAspect =
            s.fit === "contain"
              ? getPhotoDisplayAspect(s.photoId)
              : Math.max(0.15, Math.min(6, (s.w * oldPaperAspect) / Math.max(0.001, s.h)));
          return fitSlotToAspect(s, targetAspect, nextPaperAspect);
        })
      );
      setPaperId(nextPaper.id);
      setFileName(`${safeSegment(roll.title)}_${nextPaper.id.toUpperCase()}`);
    },
    [paper.id, paper.w, paper.h, roll.title, getPhotoDisplayAspect, fitSlotToAspect]
  );

  const handleAddOrReplacePhoto = (photoId: string, forceAdd = false, dropNorm?: { x: number; y: number }) => {
    if (!forceAdd && !dropNorm && selection?.kind === "photo") {
      pushHistory();
      const paperAspect = paper.w / paper.h;
      const targetAspect = getPhotoDisplayAspect(photoId);
      setSlots((prev) =>
        prev.map((s) => {
          if (s.id !== selection.id) return s;
          const updated = { ...s, photoId };
          return s.fit === "contain" ? fitSlotToAspect(updated, targetAspect, paperAspect) : updated;
        })
      );
      return;
    }
    pushHistory();
    const id = uid("p");
    const { w, h } = computeDefaultSlotSize(photoId);
    let x = Math.min(1 - w, Math.max(0, 0.5 - w / 2 + (slots.length % 5) * 0.025));
    let y = Math.min(1 - h, Math.max(0, 0.5 - h / 2 + (slots.length % 5) * 0.025));
    if (dropNorm) {
      x = Math.min(1 - w, Math.max(0, dropNorm.x - w / 2));
      y = Math.min(1 - h, Math.max(0, dropNorm.y - h / 2));
    }
    setSlots((prev) => [
      ...prev,
      { id, photoId, x, y, w, h, fit: "contain" },
    ]);
    setSelection({ kind: "photo", id });
  };

  const handleAddText = () => {
    pushHistory();
    const id = uid("t");
    const offset = (texts.length % 4) * 0.04;
    setTexts((prev) => [
      ...prev,
      {
        id,
        text: "输入文字",
        x: 0.5,
        y: Math.min(0.9, 0.5 + offset),
        fontSizeRatio: 0.028,
        fontFamily: "sans_bold",
        color: isDarkPaper ? "#F2F0EC" : "#1A1A1A",
        align: "center",
        letterSpacing: 0.04,
      },
    ]);
    setSelection({ kind: "text", id });
  };

  const handleClearCanvas = () => {
    if (slots.length === 0 && texts.length === 0) return;
    pushHistory();
    setSlots([]);
    setTexts([]);
    setSelection(null);
  };

  const getSnapTargets = (excludeId?: string) => {
    const vx: number[] = [0.05, 0.5, 0.95];
    const hy: number[] = [0.05, 0.5, 0.95];
    for (const s of slotsRef.current) {
      if (s.id === excludeId) continue;
      vx.push(s.x, s.x + s.w / 2, s.x + s.w);
      hy.push(s.y, s.y + s.h / 2, s.y + s.h);
    }
    return { vx, hy };
  };

  const startDragPhoto = (e: React.PointerEvent, slot: PhotoSlot) => {
    e.stopPropagation();
    setSelection({ kind: "photo", id: slot.id });
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const beforeSnap = cloneSnap(slotsRef.current, textsRef.current);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = slot.x;
    const origY = slot.y;
    let moved = false;
    const { vx, hy } = getSnapTargets(slot.id);
    const tol = 0.012;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) > 1 || Math.abs(ev.clientY - startY) > 1) moved = true;
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      let nx = Math.max(0, Math.min(1 - slot.w, origX + dx));
      let ny = Math.max(0, Math.min(1 - slot.h, origY + dy));
      const matchedV: number[] = [];
      const matchedH: number[] = [];

      const xAnchors = [0, slot.w / 2, slot.w];
      for (const target of vx) {
        for (const anchor of xAnchors) {
          if (Math.abs(nx + anchor - target) < tol) {
            nx = Math.max(0, Math.min(1 - slot.w, target - anchor));
            matchedV.push(target);
            break;
          }
        }
        if (matchedV.length > 0) break;
      }

      const yAnchors = [0, slot.h / 2, slot.h];
      for (const target of hy) {
        for (const anchor of yAnchors) {
          if (Math.abs(ny + anchor - target) < tol) {
            ny = Math.max(0, Math.min(1 - slot.h, target - anchor));
            matchedH.push(target);
            break;
          }
        }
        if (matchedH.length > 0) break;
      }

      setGuides({ v: matchedV, h: matchedH });
      setSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, x: nx, y: ny } : s)));
      setActiveSizeBadge({
        id: slot.id,
        text: `${Math.round(slot.w * paper.mmW)} × ${Math.round(slot.h * paper.mmH)} mm`,
      });
    };
    const onUp = () => {
      setGuides({ v: [], h: [] });
      setActiveSizeBadge(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) pushHistory(beforeSnap);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startResizePhoto = (e: React.PointerEvent, slot: PhotoSlot, handle: ResizeHandle) => {
    e.stopPropagation();
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const beforeSnap = cloneSnap(slotsRef.current, textsRef.current);
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = { x: slot.x, y: slot.y, w: slot.w, h: slot.h };
    const origRatioPx = (orig.w * paper.w) / Math.max(1, orig.h * paper.h);
    const isCorner = handle.length === 2;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      moved = true;
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      let { x, y, w, h } = orig;
      const minW = 0.06;
      const minH = 0.06;

      if (handle.includes("e")) w = Math.max(minW, Math.min(1 - orig.x, orig.w + dx));
      if (handle.includes("s")) h = Math.max(minH, Math.min(1 - orig.y, orig.h + dy));
      if (handle.includes("w")) {
        const nextW = Math.max(minW, Math.min(orig.x + orig.w, orig.w - dx));
        x = orig.x + (orig.w - nextW);
        w = nextW;
      }
      if (handle.includes("n")) {
        const nextH = Math.max(minH, Math.min(orig.y + orig.h, orig.h - dy));
        y = orig.y + (orig.h - nextH);
        h = nextH;
      }

      if (isCorner && (slot.fit === "contain" || !ev.shiftKey)) {
        const targetH = ((w * paper.w) / origRatioPx) / paper.h;
        if (handle.includes("s")) {
          if (y + targetH <= 1 && targetH >= minH) {
            h = targetH;
          } else {
            h = Math.max(minH, Math.min(1 - y, targetH));
            w = ((h * paper.h * origRatioPx) / paper.w);
            if (handle.includes("w")) x = orig.x + orig.w - w;
          }
        } else {
          const bottom = orig.y + orig.h;
          if (bottom - targetH >= 0 && targetH >= minH) {
            h = targetH;
            y = bottom - h;
          } else {
            h = Math.max(minH, bottom);
            y = bottom - h;
            w = ((h * paper.h * origRatioPx) / paper.w);
            if (handle.includes("w")) x = orig.x + orig.w - w;
          }
        }
        x = Math.max(0, Math.min(1 - w, x));
        y = Math.max(0, Math.min(1 - h, y));
      }

      setSlots((prev) => prev.map((s) => (s.id === slot.id ? { ...s, x, y, w, h } : s)));
      setActiveSizeBadge({
        id: slot.id,
        text: `${Math.round(w * paper.mmW)} × ${Math.round(h * paper.mmH)} mm`,
      });
    };
    const onUp = () => {
      setActiveSizeBadge(null);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) pushHistory(beforeSnap);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startDragText = (e: React.PointerEvent, item: TextItem) => {
    e.stopPropagation();
    setSelection({ kind: "text", id: item.id });
    const rect = paperRef.current?.getBoundingClientRect();
    if (!rect) return;
    const beforeSnap = cloneSnap(slotsRef.current, textsRef.current);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = item.x;
    const origY = item.y;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - startX) > 1 || Math.abs(ev.clientY - startY) > 1) moved = true;
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      let nx = Math.max(0.02, Math.min(0.98, origX + dx));
      let ny = Math.max(0.02, Math.min(0.96, origY + dy));
      const matchedV: number[] = [];
      const matchedH: number[] = [];
      if (Math.abs(nx - 0.5) < 0.015) {
        nx = 0.5;
        matchedV.push(0.5);
      }
      if (Math.abs(ny - 0.5) < 0.015) {
        ny = 0.5;
        matchedH.push(0.5);
      }
      setGuides({ v: matchedV, h: matchedH });
      setTexts((prev) => prev.map((t) => (t.id === item.id ? { ...t, x: nx, y: ny } : t)));
    };
    const onUp = () => {
      setGuides({ v: [], h: [] });
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      if (moved) pushHistory(beforeSnap);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startLeftResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = leftWidth;
    let latest = origW;
    document.body.style.userSelect = "none";
    document.body.style.cursor = "col-resize";
    const onMove = (ev: PointerEvent) => {
      latest = Math.min(300, Math.max(156, Math.round(origW + ev.clientX - startX)));
      setLeftWidth(latest);
    };
    const onUp = () => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      try {
        localStorage.setItem("flimini.paperLeftWidth", String(latest));
      } catch {}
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

  const majorStepMm = paper.mmW >= 240 ? 50 : 20;
  const hTicks = useMemo(() => {
    const list: { mm: number; pct: number; major: boolean }[] = [];
    for (let mm = 0; mm <= paper.mmW; mm += 10) {
      list.push({ mm, pct: (mm / paper.mmW) * 100, major: mm % majorStepMm === 0 });
    }
    return list;
  }, [paper.mmW, majorStepMm]);

  const vTicks = useMemo(() => {
    const list: { mm: number; pct: number; major: boolean }[] = [];
    for (let mm = 0; mm <= paper.mmH; mm += 10) {
      list.push({ mm, pct: (mm / paper.mmH) * 100, major: mm % majorStepMm === 0 });
    }
    return list;
  }, [paper.mmH, majorStepMm]);

  const startDragFromSidebar = (
    e: React.PointerEvent,
    photo: PhotoItem,
    src: string | null
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement | null)?.closest("[data-add-btn]")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    let dragging = false;

    const onMove = (ev: PointerEvent) => {
      if (!dragging && Math.hypot(ev.clientX - startX, ev.clientY - startY) > 5) {
        dragging = true;
        document.body.style.userSelect = "none";
        document.body.style.cursor = "grabbing";
      }
      if (!dragging) return;
      setDragPayload({
        photoId: photo.id,
        src,
        rotation: photo.rotation,
        clientX: ev.clientX,
        clientY: ev.clientY,
      });
      const rect = paperRef.current?.getBoundingClientRect();
      if (
        rect &&
        ev.clientX >= rect.left &&
        ev.clientX <= rect.right &&
        ev.clientY >= rect.top &&
        ev.clientY <= rect.bottom
      ) {
        const nx = (ev.clientX - rect.left) / rect.width;
        const ny = (ev.clientY - rect.top) / rect.height;
        const { w, h } = computeDefaultSlotSize(photo.id);
        setDropGhost({
          x: Math.min(1 - w, Math.max(0, nx - w / 2)),
          y: Math.min(1 - h, Math.max(0, ny - h / 2)),
          w,
          h,
        });
      } else {
        setDropGhost(null);
      }
    };

    const onUp = (ev: PointerEvent) => {
      document.body.style.userSelect = "";
      document.body.style.cursor = "";
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setDragPayload(null);
      setDropGhost(null);

      if (!dragging) {
        handleAddOrReplacePhoto(photo.id, false);
        return;
      }
      const rect = paperRef.current?.getBoundingClientRect();
      if (
        rect &&
        ev.clientX >= rect.left &&
        ev.clientX <= rect.right &&
        ev.clientY >= rect.top &&
        ev.clientY <= rect.bottom
      ) {
        const nx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
        handleAddOrReplacePhoto(photo.id, true, { x: nx, y: ny });
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const hasContent = slots.length > 0 || texts.length > 0;

  return (
    <div
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md ${
        maximized ? "p-2" : "p-4"
      }`}
    >
      <div
        className={`flex flex-col overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl transition-all duration-150 ${
          maximized ? "h-full w-full rounded-xl" : "h-[740px] w-full max-w-[1220px] rounded-2xl"
        }`}
      >
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-[#E8A849]" />
            <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
              页面排版 · {paper.label} ({paper.mmW}×{paper.mmH}mm)
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowRulers((v) => !v)}
              title={showRulers ? "隐藏标尺" : "显示标尺"}
              className={`flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11.5px] transition ${
                showRulers
                  ? "border-[#0A84FF]/45 bg-[#0A84FF]/14 text-[#0A84FF]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Ruler className="h-3.5 w-3.5" />
              标尺
            </button>
            <button
              type="button"
              disabled={!hasContent}
              onClick={handleClearCanvas}
              title="清空纸张上的所有图片与文字"
              className="flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-2.5 text-[11.5px] text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[#FF453A] disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清空
            </button>
            <button
              type="button"
              onClick={handleSaveDraft}
              title="保存当前整页排版草稿，下次打开可继续编辑 (Ctrl+S)"
              className={`flex h-7 items-center gap-1.5 rounded-lg border px-3 text-[11.5px] font-medium transition ${
                draftSavedTip
                  ? "border-[#30D158]/50 bg-[#30D158]/16 text-[#30D158]"
                  : "border-[#0A84FF]/45 bg-[#0A84FF]/14 text-[#0A84FF] hover:bg-[#0A84FF]/22"
              }`}
            >
              {draftSavedTip ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
              {draftSavedTip ? "已保存排版" : "保存排版"}
            </button>
            <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => setMaximized((m) => !m)}
              title={maximized ? "还原大小" : "最大化窗口"}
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
          <div
            style={{ width: leftWidth }}
            className="relative flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)]"
          >
            <div
              onPointerDown={startLeftResize}
              onDoubleClick={() => {
                setLeftWidth(188);
                try {
                  localStorage.setItem("flimini.paperLeftWidth", "188");
                } catch {}
              }}
              title="拖动调整素材栏宽度（双击恢复默认）"
              className="group absolute top-0 -right-[2px] bottom-0 z-20 w-[5px] cursor-col-resize"
            >
              <div className="mx-auto h-full w-[2px] transition-colors group-hover:bg-[#0A84FF]/70" />
            </div>
            <div className="border-b border-[var(--border-subtle)] px-3 py-2 text-[11px] font-medium text-[var(--text-muted)]">
              {selection?.kind === "photo"
                ? "拖动入纸，或点击替换"
                : `拖动照片到纸面（${photos.length}）`}
            </div>
            <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
              {photos.map((p) => {
                const src = p.thumbPath ? convertFileSrc(p.thumbPath) : null;
                return (
                  <div
                    key={p.id}
                    onPointerDown={(e) => startDragFromSidebar(e, p, src)}
                    className="group relative cursor-grab overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-black/50 select-none transition active:cursor-grabbing hover:border-[#0A84FF]/70"
                  >
                    <div className="block aspect-[3/2] w-full overflow-hidden">
                      {src && (
                        <img
                          src={src}
                          alt=""
                          draggable={false}
                          onLoad={(e) => {
                            if (e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalHeight > 0) {
                              photoDimsRef.current.set(p.id, {
                                w: e.currentTarget.naturalWidth,
                                h: e.currentTarget.naturalHeight,
                              });
                            }
                          }}
                          style={{ transform: `rotate(${p.rotation}deg)` }}
                          className="pointer-events-none h-full w-full object-cover"
                        />
                      )}
                    </div>
                    <span className="pointer-events-none absolute top-1 left-1 rounded bg-black/70 px-1 py-0.5 font-mono text-[11px] text-white/90">
                      {String(p.frameIndex).padStart(2, "0")}
                    </span>
                    <button
                      type="button"
                      data-add-btn="1"
                      title="添加到纸面"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleAddOrReplacePhoto(p.id, true);
                      }}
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
              backgroundColor: "#25252B",
              backgroundImage: "radial-gradient(rgba(255,255,255,0.055) 1px, transparent 1px)",
              backgroundSize: "16px 16px",
            }}
            className="flex flex-1 items-center justify-center overflow-auto p-6"
          >
            <div className="relative flex flex-col items-start justify-center">
              {showRulers && (
                <div className="flex items-end">
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center border-r border-b border-white/15 bg-[#1B1B20] font-mono text-[8.5px] text-white/45">
                    mm
                  </div>
                  <div
                    style={{ width: paperPxSize.w }}
                    className="relative h-6 overflow-hidden border-b border-white/15 bg-[#1B1B20]"
                  >
                    {hTicks.map((t) => (
                      <div
                        key={t.mm}
                        style={{ left: `${t.pct}%` }}
                        className="absolute bottom-0 flex flex-col items-start"
                      >
                        {t.major && t.mm > 0 && t.mm < paper.mmW && (
                          <span className="mb-0.5 ml-1 font-mono text-[8.5px] leading-none text-white/55">
                            {t.mm}
                          </span>
                        )}
                        <span
                          className={`w-px ${t.major ? "h-2 bg-white/45" : "h-1.5 bg-white/20"}`}
                        />
                      </div>
                    ))}
                    {cursorNorm && (
                      <div
                        style={{ left: `${cursorNorm.x * 100}%` }}
                        className="pointer-events-none absolute top-0 bottom-0 w-px bg-[#0A84FF]"
                      />
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-stretch">
                {showRulers && (
                  <div
                    style={{ height: paperPxSize.h }}
                    className="relative w-6 shrink-0 overflow-hidden border-r border-white/15 bg-[#1B1B20]"
                  >
                    {vTicks.map((t) => (
                      <div
                        key={t.mm}
                        style={{ top: `${t.pct}%` }}
                        className="absolute right-0 flex items-start"
                      >
                        {t.major && t.mm > 0 && t.mm < paper.mmH && (
                          <span
                            style={{ writingMode: "vertical-rl" }}
                            className="mr-1 rotate-180 font-mono text-[8.5px] leading-none text-white/55"
                          >
                            {t.mm}
                          </span>
                        )}
                        <span
                          className={`h-px ${t.major ? "w-2 bg-white/45" : "w-1.5 bg-white/20"}`}
                        />
                      </div>
                    ))}
                    {cursorNorm && (
                      <div
                        style={{ top: `${cursorNorm.y * 100}%` }}
                        className="pointer-events-none absolute right-0 left-0 h-px bg-[#0A84FF]"
                      />
                    )}
                  </div>
                )}

                <div
                  ref={paperRef}
                  onPointerMove={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    if (rect.width > 0 && rect.height > 0) {
                      setCursorNorm({
                        x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
                        y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
                      });
                    }
                  }}
                  onPointerLeave={() => setCursorNorm(null)}
                  style={{
                    backgroundColor: paperColor,
                    aspectRatio: `${paper.w} / ${paper.h}`,
                    height: paper.h >= paper.w ? (maximized ? "calc(100vh - 140px)" : "600px") : undefined,
                    width: paper.w > paper.h ? (maximized ? "min(calc(100vw - 580px), 860px)" : "620px") : undefined,
                  }}
                  className="relative select-none rounded-[2px] shadow-[0_24px_60px_rgba(0,0,0,0.58)] ring-1 ring-white/15"
                >
                  {!hasContent && !dropGhost && (
                    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 text-center">
                      <ImagePlus
                        className={`h-7 w-7 opacity-25 ${isDarkPaper ? "text-white" : "text-black"}`}
                        strokeWidth={1.3}
                      />
                      <span
                        className={`text-[12px] opacity-35 ${isDarkPaper ? "text-white" : "text-black"}`}
                      >
                        从左侧拖动照片到这里，或在右侧添加文字
                      </span>
                    </div>
                  )}

                  {guides.v.map((vx, i) => (
                    <div
                      key={`v-${i}`}
                      style={{ left: `${vx * 100}%` }}
                      className="pointer-events-none absolute inset-y-0 z-40 w-px border-l border-dashed border-[#E8A849]"
                    />
                  ))}
                  {guides.h.map((hy, i) => (
                    <div
                      key={`h-${i}`}
                      style={{ top: `${hy * 100}%` }}
                      className="pointer-events-none absolute inset-x-0 z-40 h-px border-t border-dashed border-[#E8A849]"
                    />
                  ))}

                  {dropGhost && (
                    <div
                      style={{
                        left: `${dropGhost.x * 100}%`,
                        top: `${dropGhost.y * 100}%`,
                        width: `${dropGhost.w * 100}%`,
                        height: `${dropGhost.h * 100}%`,
                      }}
                      className="pointer-events-none absolute z-30 rounded-[2px] border border-dashed border-[#0A84FF] bg-[#0A84FF]/15"
                    />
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
                        className={`absolute cursor-move ${
                          active
                            ? "z-20 outline outline-1 outline-[#0A84FF]"
                            : "z-10 hover:outline hover:outline-1 hover:outline-[#0A84FF]/55"
                        }`}
                      >
                        <div className="relative h-full w-full overflow-hidden">
                          {graded && edit && <ColorGradeFilter id={filterId} edit={edit} />}
                          {src ? (
                            (() => {
                              const rot = photo?.rotation ?? 0;
                              const normRot = ((rot % 360) + 360) % 360;
                              const isQuarter = normRot === 90 || normRot === 270;
                              const slotPxW = Math.max(1, slot.w * paperPxSize.w);
                              const slotPxH = Math.max(1, slot.h * paperPxSize.h);
                              return (
                                <img
                                  src={src}
                                  alt=""
                                  draggable={false}
                                  onLoad={(e) => {
                                    if (photo && e.currentTarget.naturalWidth > 0 && e.currentTarget.naturalHeight > 0) {
                                      photoDimsRef.current.set(photo.id, {
                                        w: e.currentTarget.naturalWidth,
                                        h: e.currentTarget.naturalHeight,
                                      });
                                      if (slot.fit === "contain") {
                                        const rotVal = (((photo.rotation ?? 0) % 360) + 360) % 360;
                                        const isQ = rotVal === 90 || rotVal === 270;
                                        const dw = isQ ? e.currentTarget.naturalHeight : e.currentTarget.naturalWidth;
                                        const dh = isQ ? e.currentTarget.naturalWidth : e.currentTarget.naturalHeight;
                                        const realAspect = dw / Math.max(1, dh);
                                        const paperAspect = paper.w / paper.h;
                                        const slotAspect = (slot.w * paperAspect) / Math.max(0.001, slot.h);
                                        if (Math.abs(slotAspect - realAspect) / realAspect > 0.025) {
                                          setSlots((prev) =>
                                            prev.map((s) =>
                                              s.id === slot.id
                                                ? fitSlotToAspect(s, realAspect, paperAspect)
                                                : s
                                            )
                                          );
                                        }
                                      }
                                    }
                                  }}
                                  style={
                                    isQuarter
                                      ? {
                                          position: "absolute",
                                          left: "50%",
                                          top: "50%",
                                          width: `${slotPxH}px`,
                                          height: `${slotPxW}px`,
                                          maxWidth: "none",
                                          maxHeight: "none",
                                          transform: `translate(-50%, -50%) rotate(${rot}deg)`,
                                          filter: graded ? `url(#${filterId})` : undefined,
                                        }
                                      : {
                                          transform: `rotate(${rot}deg)`,
                                          filter: graded ? `url(#${filterId})` : undefined,
                                        }
                                  }
                                  className={`${
                                    isQuarter ? "" : "h-full w-full "
                                  }${slot.fit === "contain" ? "object-contain" : "object-cover"}`}
                                />
                              );
                            })()
                          ) : (
                            <div className="flex h-full w-full items-center justify-center bg-black/15 text-[11px] text-black/45">
                              空图框
                            </div>
                          )}
                        </div>

                        {active && (
                          <>
                            {(
                              [
                                { h: "nw", cls: "-top-[5px] -left-[5px] cursor-nwse-resize" },
                                { h: "ne", cls: "-top-[5px] -right-[5px] cursor-nesw-resize" },
                                { h: "sw", cls: "-bottom-[5px] -left-[5px] cursor-nesw-resize" },
                                { h: "se", cls: "-bottom-[5px] -right-[5px] cursor-nwse-resize" },
                              ] as { h: ResizeHandle; cls: string }[]
                            ).map(({ h, cls }) => (
                              <div
                                key={h}
                                onPointerDown={(e) => startResizePhoto(e, slot, h)}
                                title="等比缩放（按住 Shift 自由缩放）"
                                className={`absolute h-[10px] w-[10px] rounded-full border-[1.5px] border-[#0A84FF] bg-white shadow-sm ${cls}`}
                              />
                            ))}
                            {slot.fit === "cover" && (
                              <>
                                <div
                                  onPointerDown={(e) => startResizePhoto(e, slot, "n")}
                                  className="absolute -top-[3px] left-1/2 h-[5px] w-5 -translate-x-1/2 cursor-ns-resize rounded-full border border-[#0A84FF] bg-white shadow-sm"
                                />
                                <div
                                  onPointerDown={(e) => startResizePhoto(e, slot, "s")}
                                  className="absolute -bottom-[3px] left-1/2 h-[5px] w-5 -translate-x-1/2 cursor-ns-resize rounded-full border border-[#0A84FF] bg-white shadow-sm"
                                />
                                <div
                                  onPointerDown={(e) => startResizePhoto(e, slot, "w")}
                                  className="absolute top-1/2 -left-[3px] h-5 w-[5px] -translate-y-1/2 cursor-ew-resize rounded-full border border-[#0A84FF] bg-white shadow-sm"
                                />
                                <div
                                  onPointerDown={(e) => startResizePhoto(e, slot, "e")}
                                  className="absolute top-1/2 -right-[3px] h-5 w-[5px] -translate-y-1/2 cursor-ew-resize rounded-full border border-[#0A84FF] bg-white shadow-sm"
                                />
                              </>
                            )}
                          </>
                        )}

                        {activeSizeBadge?.id === slot.id && (
                          <div className="pointer-events-none absolute -bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-black/80 px-2 py-0.5 font-mono text-[10.5px] text-white shadow">
                            {activeSizeBadge.text}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {texts.map((item) => {
                    const active = selection?.kind === "text" && selection.id === item.id;
                    const fontPx = Math.max(8, item.fontSizeRatio * paperPxSize.w);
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
                        className={`absolute z-30 cursor-move whitespace-pre ${
                          active ? "border-b border-dashed border-[#0A84FF]/65" : ""
                        }`}
                      >
                        {item.text || " "}
                      </div>
                    );
                  })}
                </div>
              </div>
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
                      onClick={() => handleChangePaper(p)}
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

              <div className="border-t border-[var(--border-subtle)] pt-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-[var(--text-muted)]">文字</span>
                </div>
                <button
                  type="button"
                  onClick={handleAddText}
                  className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[12px] font-medium text-[var(--text-primary)] transition hover:border-[#0A84FF]/60 hover:bg-[var(--hover-bg)]"
                >
                  <Type className="h-3.5 w-3.5 text-[#E8A849]" />
                  添加文字
                </button>
              </div>

              {selectedPhoto && (
                <div className="space-y-2.5 rounded-xl border border-[#0A84FF]/35 bg-[#0A84FF]/[0.06] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-medium text-[var(--text-primary)]">选中照片图层</span>
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
                        setSlots((prev) => prev.filter((s) => s.id !== selectedPhoto.id));
                        setSelection(null);
                      }}
                      className="flex items-center gap-1 text-[11px] text-[#FF453A] hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      删除
                    </button>
                  </div>
                  <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)]">
                    尺寸：{Math.round(selectedPhoto.w * paper.mmW)} ×{" "}
                    {Math.round(selectedPhoto.h * paper.mmH)} mm
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["cover", "contain"] as const).map((fit) => (
                      <button
                        key={fit}
                        type="button"
                        onClick={() => {
                          pushHistory();
                          setSlots((prev) =>
                            prev.map((s) => (s.id === selectedPhoto.id ? { ...s, fit } : s))
                          );
                        }}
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
                      onClick={() => {
                        pushHistory();
                        setSlots((prev) =>
                          prev.map((s) =>
                            s.id === selectedPhoto.id ? { ...s, x: 0.5 - s.w / 2 } : s
                          )
                        );
                      }}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] py-1 text-[11px] text-[var(--text-primary)] hover:bg-white/[0.09]"
                    >
                      水平居中
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
                        setSlots((prev) => [
                          ...prev.filter((s) => s.id !== selectedPhoto.id),
                          selectedPhoto,
                        ]);
                      }}
                      className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] py-1 text-[11px] text-[var(--text-primary)] hover:bg-white/[0.09]"
                    >
                      <ArrowUpToLine className="h-3 w-3" />
                      置顶图层
                    </button>
                  </div>
                </div>
              )}

              {selectedText && (
                <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-medium text-[var(--text-primary)]">编辑文字</span>
                    <button
                      type="button"
                      onClick={() => {
                        pushHistory();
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
                            : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]"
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
                  <div className="flex items-center justify-between gap-2">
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
                    <button
                      type="button"
                      onClick={() => setSelection(null)}
                      className="shrink-0 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--text-primary)] hover:bg-[var(--hover-bg)]"
                    >
                      完成
                    </button>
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
                disabled={exporting || !hasContent}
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

      {dragPayload && (
        <div
          style={{
            left: dragPayload.clientX + 12,
            top: dragPayload.clientY + 12,
          }}
          className="pointer-events-none fixed z-[80] h-14 w-20 overflow-hidden rounded-lg border border-[#0A84FF] bg-black/80 shadow-2xl opacity-90"
        >
          {dragPayload.src && (
            <img
              src={dragPayload.src}
              alt=""
              style={{ transform: `rotate(${dragPayload.rotation}deg)` }}
              className="h-full w-full object-cover"
            />
          )}
        </div>
      )}
    </div>
  );
}
