import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Archive,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Command,
  Compass,
  Download,
  Eye,
  FastForward,
  Film,
  SplitSquareHorizontal,
  FolderHeart,
  FolderMinus,
  FolderOpen,
  FolderOutput,
  FolderPlus,
  Heart,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  PanelBottom,
  PanelLeft,
  Pencil,
  Play,
  RotateCcw,
  RotateCw,
  Scissors,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";
import CropOverlay from "./CropOverlay";
import EditPanel, { AutoEnhanceSession } from "./EditPanel";
import ExportModal from "./ExportModal";
import ColorGradeFilter from "./ColorGradeFilter";
import GradedImage from "./GradedImage";
import WindowControls from "./WindowControls";
import Filmstrip from "./Filmstrip";
import ContactSheet from "./ContactSheet";
import CollectionPickerModal from "./CollectionPickerModal";
import SlideshowOverlay from "./SlideshowOverlay";
import ContactSheetExportModal from "./ContactSheetExportModal";
import PaperLayoutModal from "./PaperLayoutModal";
import LightTableModal from "./LightTableModal";
import EditRollModal from "./EditRollModal";
import QuickSortModal from "./QuickSortModal";
import { PaletteCommand } from "./CommandPalette";
import { AppSettings, loadAppSettings } from "../settings";
import {
  FlagPickIcon,
  FlagRejectIcon,
  LightboxCompareIcon,
} from "./FliminiIcons";
import {
  CollectionSummary,
  computeStraightenScale,
  flipAspectRatioKey,
  formatBytes,
  hasColorEdits,
  isAspectPortrait,
  matchesAspectFamily,
  resolveAspectRatio,
  isPhotoEdited,
  parsePhotoEdit,
  PhotoEditParams,
  PhotoItem,
  RollCacheProgress,
  RollHistoryOptions,
  RollSummary,
} from "../types";

interface WorkbenchProps {
  roll: RollSummary;
  collection?: CollectionSummary | null;
  rolls?: RollSummary[];
  collections?: CollectionSummary[];
  history?: RollHistoryOptions;
  appSettings?: AppSettings;
  libraryRoot: string | null;
  onBack: () => void;
  onSwitchRoll?: (rollId: string) => void;
  onSwitchCollection?: (colId: string) => void;
  onOpenPalette?: () => void;
  onRegisterCommands?: (cmds: PaletteCommand[]) => void;
  onRollUpdated: () => void;
  externalModalOpen?: boolean;
  refreshTick?: number;
}

type FilterKey = "all" | "picked" | "rejected" | "unflagged";

interface UndoEntry {
  photoId: string;
  prevPick: PhotoItem["pickStatus"];
  prevRating: number;
  prevRotation: number;
  prevEditJson: string;
  nextPick: PhotoItem["pickStatus"];
  nextRating: number;
  nextRotation: number;
  nextEditJson: string;
  batchEdits?: Array<{
    photoId: string;
    rotation: number;
    prevEditJson: string;
    nextEditJson: string;
  }>;
}

interface PhotoEditHistoryEntry {
  prevRotation: number;
  prevEditJson: string;
  nextRotation: number;
  nextEditJson: string;
}

const EYEDROPPER_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none'%3E%3Cpath d='M3 21l3.6-.9L17.2 9.5a2.1 2.1 0 0 0-3-3L3.6 17.1 3 21z' fill='%2318181D' stroke='%23FFFFFF' stroke-width='1.4' stroke-linejoin='round'/%3E%3Cpath d='M12.5 7.2l4.3 4.3' stroke='%23E8A849' stroke-width='1.8' stroke-linecap='round'/%3E%3Ccircle cx='3' cy='21' r='1.3' fill='%23E8A849' stroke='%23111113' stroke-width='0.6'/%3E%3C/svg%3E") 3 21, crosshair`;

const SHORTCUT_GROUPS: { title: string; items: { key: string; desc: string }[] }[] = [
  {
    title: "选片与导航",
    items: [
      { key: "← / →", desc: "上一张 / 下一张" },
      { key: "P / X / U", desc: "精选 / 未选 / 清除标记" },
      { key: "1 ~ 5 / 0", desc: "打 1～5 星 / 清除星级" },
      { key: "Ctrl / Shift + 点击", desc: "底片带多选 / 区间连选导出" },
    ],
  },
  {
    title: "视图与观片",
    items: [
      { key: "G", desc: "网格视图（双击回单图）" },
      { key: "左键长按", desc: "放大镜查焦点（任意缩放可用，滚轮调倍率）" },
      { key: "Ctrl + 滚轮", desc: "以鼠标为中心放大 / 缩小照片" },
      { key: "Space + 左键", desc: "按住空格拖动平移画布" },
      { key: "Ctrl + 0 / ±", desc: "适应窗口 / 步进缩放" },
      { key: "C", desc: "进入 / 退出 2～4 张并排对比" },
      { key: "O", desc: "聚焦视图（压暗四周界面，右键退出）" },
      { key: "S", desc: "幻灯机放映" },
      { key: "F", desc: "全屏看图（右键或 Esc 退出）" },
      { key: "?", desc: "打开 / 关闭快捷键速查" },
    ],
  },
  {
    title: "调色与几何",
    items: [
      { key: "E", desc: "打开 / 收起右侧调色与几何面板" },
      { key: "Y", desc: "原图前后对比（滑动对比 / 左右对比）" },
      { key: "\\", desc: "按住瞬间对比未编辑原片（Before）" },
      { key: "L / R", desc: "逆时针 / 顺时针旋转 90°" },
      { key: "Ctrl + A / D", desc: "全选当前筛选照片 / 取消全选" },
      { key: "Ctrl + C / V", desc: "复制 / 粘贴调色参数（保留各图裁剪旋转）" },
      { key: "Ctrl + X", desc: "将选中照片标记为未选（不删原片）" },
      { key: "Ctrl + Z", desc: "撤销（Ctrl+Y / +Shift 重做）" },
    ],
  },
  {
    title: "导出",
    items: [{ key: "Ctrl + E", desc: "打开批量导出与铭牌水印面板" }],
  },
];

export default function Workbench({
  roll,
  collection = null,
  rolls = [],
  collections = [],
  history,
  appSettings,
  libraryRoot,
  onBack,
  onSwitchRoll,
  onSwitchCollection,
  onOpenPalette,
  onRegisterCommands,
  onRollUpdated,
  externalModalOpen = false,
  refreshTick = 0,
}: WorkbenchProps) {
  const [photos, setPhotos] = useState<PhotoItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [minRating, setMinRating] = useState<0 | 1 | 3 | 5>(0);
  const [folderFilter, setFolderFilter] = useState<string | null>(null);
  const [addingFolders, setAddingFolders] = useState(false);
  const [missingFolders, setMissingFolders] = useState<
    { folderPath: string; missingCount: number; totalCount: number }[]
  >([]);
  const [relocatingFolder, setRelocatingFolder] = useState<string | null>(null);
  const [cullHud, setCullHud] = useState<{
    text: string;
    tone: "pick" | "reject" | "star" | "neutral";
  } | null>(null);
  const cullHudTimerRef = useRef<number | null>(null);
  const [cullDoneBanner, setCullDoneBanner] = useState(false);
  const prevUnflaggedRef = useRef<number | null>(null);
  const isTemp = roll.status === "temp";

  const flashCullHud = useCallback(
    (text: string, tone: "pick" | "reject" | "star" | "neutral") => {
      setCullHud({ text, tone });
      if (cullHudTimerRef.current) window.clearTimeout(cullHudTimerRef.current);
      cullHudTimerRef.current = window.setTimeout(() => setCullHud(null), 680);
    },
    []
  );
  const [activeId, setActiveId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareMode, setCompareMode] = useState(false);
  const [gridMode, setGridMode] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [leftBarOpen, setLeftBarOpen] = useState(true);
  const [treeOpen, setTreeOpen] = useState<{
    folders: boolean;
    projects: boolean;
    collections: boolean;
  }>({ folders: true, projects: true, collections: true });
  const [bottomPanelOpen, setBottomPanelOpen] = useState<boolean>(
    () => loadAppSettings().defaultBottomPanel
  );
  const [editTab, setEditTab] = useState<"color" | "geometry">("color");
  const [autoBusy, setAutoBusy] = useState(false);
  const [autoSession, setAutoSession] = useState<AutoEnhanceSession | null>(null);
  const [negBusy, setNegBusy] = useState(false);
  const [negSampling, setNegSampling] = useState(false);
  const [gpuMode, setGpuMode] = useState<"webgl2" | "webgl" | "svg">("svg");
  const [orientBusy, setOrientBusy] = useState(false);
  const [orientProgress, setOrientProgress] = useState<{ done: number; total: number } | null>(
    null
  );
  const [orientBanner, setOrientBanner] = useState<{
    message: string;
    undoItems?: { photoId: string; rotation: number }[];
  } | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [showExport, setShowExport] = useState(false);
  const [showQuickSort, setShowQuickSort] = useState(false);
  const [showContactExport, setShowContactExport] = useState(false);
  const [showPaperLayout, setShowPaperLayout] = useState(false);
  const [showLightTable, setShowLightTable] = useState(false);
  const [showEditRoll, setShowEditRoll] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [slideshowOpen, setSlideshowOpen] = useState(false);
  const [collectionPickerIds, setCollectionPickerIds] = useState<string[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const lastSelectAnchorRef = useRef<number | null>(null);
  const [draftEdit, setDraftEdit] = useState<PhotoEditParams | null>(null);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [immersive, setImmersive] = useState(false);
  const [lightsOut, setLightsOut] = useState(false);
  const [mouseLoupeHeld, setMouseLoupeHeld] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [stageZoom, setStageZoom] = useState(1);
  const [stagePan, setStagePan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [filmstripHeight, setFilmstripHeight] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("flimini.filmstripHeight"));
      return Number.isFinite(v) && v >= 84 && v <= 220 ? v : 112;
    } catch {
      return 112;
    }
  });
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("flimini.wbLeftWidth"));
      return Number.isFinite(v) && v >= 168 && v <= 340 ? v : 204;
    } catch {
      return 204;
    }
  });
  const [editPanelWidth, setEditPanelWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("flimini.editPanelWidth"));
      return Number.isFinite(v) && v >= 264 && v <= 440 ? v : 288;
    } catch {
      return 288;
    }
  });
  const [loupeZoom, setLoupeZoom] = useState<number>(() => loadAppSettings().defaultLoupeZoom);
  const [showBefore, setShowBefore] = useState(false);
  const [splitCompare, setSplitCompare] = useState<"off" | "curtain" | "side">("off");
  const [splitRatio, setSplitRatio] = useState(0.5);
  const draggingSplitRef = useRef(false);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => {
    try {
      return localStorage.getItem("flimini.autoAdvance") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    if (!appSettings) return;
    setAutoAdvance(appSettings.autoAdvance);
    setLoupeZoom(appSettings.defaultLoupeZoom);
  }, [appSettings]);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [rollStatus, setRollStatus] = useState(roll.status);
  const [cacheProgress, setCacheProgress] = useState<RollCacheProgress | null>(null);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);
  const [editUndoMap, setEditUndoMap] = useState<Record<string, PhotoEditHistoryEntry[]>>({});
  const [editRedoMap, setEditRedoMap] = useState<Record<string, PhotoEditHistoryEntry[]>>({});

  const [loupePos, setLoupePos] = useState<{
    visible: boolean;
    clientX: number;
    clientY: number;
    relX: number;
    relY: number;
    imgW: number;
    imgH: number;
  }>({ visible: false, clientX: 0, clientY: 0, relX: 0, relY: 0, imgW: 0, imgH: 0 });
  const [compareLoupe, setCompareLoupe] = useState<{
    active: boolean;
    nx: number;
    ny: number;
    cardW: number;
    cardH: number;
  }>({
    active: false,
    nx: 0.5,
    ny: 0.5,
    cardW: 600,
    cardH: 600,
  });
  const compareCardRectRef = useRef<DOMRect | null>(null);
  const compareRafRef = useRef<number | null>(null);
  const compareNextPosRef = useRef<{ nx: number; ny: number; cardW: number; cardH: number } | null>(null);
  const loupeFlipRef = useRef<{ x: boolean; y: boolean }>({ x: false, y: false });
  const loupeRootRef = useRef<HTMLDivElement | null>(null);
  const loupeFrameSvgRef = useRef<SVGSVGElement | null>(null);
  const loupeImgWrapRef = useRef<HTMLDivElement | null>(null);
  const loupeBadgeRef = useRef<HTMLSpanElement | null>(null);
  const loupeFrameRectRef = useRef<DOMRect | null>(null);
  const loupeClientRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const loupeRafRef = useRef<number | null>(null);
  const loupeActiveRef = useRef(false);
  loupeActiveRef.current = mouseLoupeHeld;
  const loupeMetricsRef = useRef<{ baseW: number; baseH: number; effectiveZoom: number }>({
    baseW: 1,
    baseH: 1,
    effectiveZoom: 4,
  });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const lastStageWheelRef = useRef<number>(0);
  const requestedPreviewIds = useRef<Set<string>>(new Set());
  const copiedColorRef = useRef<Partial<PhotoEditParams> | null>(null);
  const [previewErrors, setPreviewErrors] = useState<Record<string, string>>({});
  const [previewRetryTick, setPreviewRetryTick] = useState(0);

  useEffect(() => {
    const win = getCurrentWindow();
    win.setFullscreen(immersive).catch(() => {});
    return () => {
      if (immersive) {
        win.setFullscreen(false).catch(() => {});
      }
    };
  }, [immersive]);

  const loupeActive = mouseLoupeHeld;

  const resetStageView = useCallback(() => {
    setStageZoom(1);
    setStagePan({ x: 0, y: 0 });
  }, []);

  const stageZoomRef = useRef(stageZoom);
  stageZoomRef.current = stageZoom;

  useEffect(() => {
    resetStageView();
  }, [activeId, splitCompare, resetStageView]);

  useEffect(() => {
    if (editOpen && editTab === "geometry") {
      resetStageView();
    }
  }, [editOpen, editTab, resetStageView]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (gridMode || compareMode || splitCompare !== "off") return;
      if (editOpen && editTab === "geometry") return;
      e.preventDefault();
      e.stopPropagation();
      const prev = stageZoomRef.current;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      let next = Math.min(8, Math.max(0.5, prev * factor));
      if (next >= 0.96 && next <= 1.04) next = 1;
      next = Math.round(next * 100) / 100;
      if (next <= 1) {
        setStageZoom(next);
        setStagePan({ x: 0, y: 0 });
        return;
      }
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const ratio = next / prev;
      setStageZoom(next);
      setStagePan((p) => ({
        x: Math.round(dx - (dx - p.x) * ratio),
        y: Math.round(dy - (dy - p.y) * ratio),
      }));
    };
    el.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => el.removeEventListener("wheel", onNativeWheel);
  }, [gridMode, compareMode, splitCompare, editOpen, editTab]);

  const startPanelResize = useCallback(
    (
      axis: "x" | "y",
      initial: number,
      min: number,
      max: number,
      invert: boolean,
      setter: (v: number) => void,
      storageKey: string
    ) =>
      (e: React.PointerEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        const startPos = axis === "x" ? e.clientX : e.clientY;
        let latest = initial;
        document.body.style.userSelect = "none";
        document.body.style.cursor = axis === "x" ? "col-resize" : "row-resize";
        const onMove = (ev: PointerEvent) => {
          const delta = (axis === "x" ? ev.clientX : ev.clientY) - startPos;
          latest = Math.min(max, Math.max(min, Math.round(initial + (invert ? -delta : delta))));
          setter(latest);
        };
        const onUp = () => {
          document.body.style.userSelect = "";
          document.body.style.cursor = "";
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          try {
            localStorage.setItem(storageKey, String(latest));
          } catch {}
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
      },
    []
  );

  const lastProgressReloadRef = useRef<number>(0);

  const loadPhotos = useCallback(
    async (triggerWarm = false) => {
      const list = collection
        ? await invoke<PhotoItem[]>("list_collection_photos", { collectionId: collection.id })
        : await invoke<PhotoItem[]>("list_roll_photos", { rollId: roll.id });
      setPhotos(list);
      setLoading(false);
      setActiveId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        return list[0]?.id ?? null;
      });
      if (!collection && triggerWarm && list.some((p) => !p.thumbPath)) {
        invoke("warm_roll_cache", { rollId: roll.id }).catch(() => {});
      }
      if (!collection && !isTemp && list.length > 0) {
        invoke<{ folderPath: string; missingCount: number; totalCount: number }[]>(
          "check_roll_missing_folders",
          { rollId: roll.id }
        )
          .then((res) => setMissingFolders(res))
          .catch(() => setMissingFolders([]));
      } else {
        setMissingFolders([]);
      }
    },
    [roll.id, collection, isTemp]
  );

  useEffect(() => {
    loadPhotos(true);
    let unlisten: (() => void) | null = null;
    listen<RollCacheProgress>("roll-cache-progress", (ev) => {
      if (ev.payload.rollId !== roll.id) return;
      if (ev.payload.done >= ev.payload.total) {
        setCacheProgress(null);
      } else {
        setCacheProgress(ev.payload);
      }
      const now = Date.now();
      if (
        ev.payload.done <= 3 ||
        ev.payload.done === ev.payload.total ||
        now - lastProgressReloadRef.current >= 500
      ) {
        lastProgressReloadRef.current = now;
        loadPhotos(false);
      }
    }).then((fn) => {
      unlisten = fn;
    });
    let unlistenOrient: (() => void) | null = null;
    listen<{ rollId: string; done: number; total: number }>("auto-orient-progress", (ev) => {
      if (ev.payload.rollId !== roll.id) return;
      if (ev.payload.done >= ev.payload.total) {
        setOrientProgress(null);
      } else {
        setOrientProgress({ done: ev.payload.done, total: ev.payload.total });
      }
    }).then((fn) => {
      unlistenOrient = fn;
    });

    return () => {
      if (unlisten) unlisten();
      if (unlistenOrient) unlistenOrient();
    };
  }, [loadPhotos, roll.id]);

  useEffect(() => {
    if (refreshTick > 0) {
      loadPhotos(false);
    }
  }, [refreshTick, loadPhotos]);

  const projectFolders = useMemo(() => {
    const map = new Map<string, { path: string; name: string; count: number }>();
    for (const p of photos) {
      const norm = p.filePath.replace(/\\/g, "/");
      const slash = norm.lastIndexOf("/");
      const dir = slash > 0 ? p.filePath.slice(0, slash) : "根目录";
      const base = dir.replace(/\\/g, "/").split("/").filter(Boolean).pop() || dir;
      const existing = map.get(dir);
      if (existing) existing.count += 1;
      else map.set(dir, { path: dir, name: base, count: 1 });
    }
    return Array.from(map.values());
  }, [photos]);

  useEffect(() => {
    setFolderFilter(null);
    setMinRating(0);
    setCullDoneBanner(false);
    prevUnflaggedRef.current = null;
  }, [roll.id]);

  const folderScopedPhotos = useMemo(() => {
    if (!folderFilter) return photos;
    return photos.filter((p) => {
      const norm = p.filePath.replace(/\\/g, "/");
      const slash = norm.lastIndexOf("/");
      const dir = slash > 0 ? p.filePath.slice(0, slash) : "根目录";
      return dir === folderFilter;
    });
  }, [photos, folderFilter]);

  const counts = useMemo(() => {
    let picked = 0;
    let rejected = 0;
    let unflagged = 0;
    for (const p of folderScopedPhotos) {
      if (p.pickStatus === "picked") picked++;
      else if (p.pickStatus === "rejected") rejected++;
      else unflagged++;
    }
    return { all: folderScopedPhotos.length, picked, rejected, unflagged };
  }, [folderScopedPhotos]);

  useEffect(() => {
    if (loading || photos.length < 2) return;
    if (prevUnflaggedRef.current !== null && prevUnflaggedRef.current > 0 && counts.unflagged === 0) {
      setCullDoneBanner(true);
    }
    prevUnflaggedRef.current = counts.unflagged;
  }, [counts.unflagged, loading, photos.length]);

  const filteredPhotos = useMemo(() => {
    return folderScopedPhotos.filter((p) => {
      if (filter !== "all" && p.pickStatus !== filter) return false;
      if (minRating > 0 && p.rating < minRating) return false;
      return true;
    });
  }, [folderScopedPhotos, filter, minRating]);

  const activeIndex = useMemo(() => {
    if (!activeId) return 0;
    const idx = filteredPhotos.findIndex((p) => p.id === activeId);
    return idx >= 0 ? idx : 0;
  }, [filteredPhotos, activeId]);

  const activePhoto = filteredPhotos[activeIndex] ?? null;

  useEffect(() => {
    if (activePhoto && activePhoto.id !== activeId) {
      setActiveId(activePhoto.id);
    }
    setDraftEdit(null);
  }, [activePhoto, activeId]);

  useEffect(() => {
    setAutoSession(null);
  }, [activePhoto?.id]);

  const activeEdit = useMemo(
    () => draftEdit ?? parsePhotoEdit(activePhoto?.editJson),
    [draftEdit, activePhoto?.editJson]
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ w: rect.width, h: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [loading, editOpen, compareMode, immersive]);

  const imgBox = useMemo(() => {
    if (!activePhoto) {
      return { w: 0, h: 0, unrotW: 0, unrotH: 0 };
    }
    const availW = stageSize.w > 0 ? stageSize.w : Math.max(400, window.innerWidth - (editOpen ? 320 : 48));
    const availH = stageSize.h > 0 ? stageSize.h : Math.max(300, window.innerHeight - 190);
    const natW = naturalSize.w > 0 ? naturalSize.w : 1500;
    const natH = naturalSize.h > 0 ? naturalSize.h : 1000;
    const isQuarter = activePhoto.rotation % 180 !== 0;
    const dispNatW = isQuarter ? natH : natW;
    const dispNatH = isQuarter ? natW : natH;
    const padW = Math.max(100, availW - 36);
    const padH = Math.max(100, availH - 36);
    const scale = Math.min(padW / dispNatW, padH / dispNatH);
    const w = Math.max(1, Math.round(dispNatW * scale));
    const h = Math.max(1, Math.round(dispNatH * scale));
    return {
      w,
      h,
      unrotW: isQuarter ? h : w,
      unrotH: isQuarter ? w : h,
    };
  }, [activePhoto, stageSize.w, stageSize.h, naturalSize.w, naturalSize.h, immersive, editOpen]);

  const handleSelectAll = useCallback(() => {
    setSelectedIds(new Set(filteredPhotos.map((p) => p.id)));
  }, [filteredPhotos]);

  const handleClearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const handleInvertSelection = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set<string>();
      for (const p of filteredPhotos) {
        if (!prev.has(p.id)) next.add(p.id);
      }
      return next;
    });
  }, [filteredPhotos]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const visible = new Set(filteredPhotos.map((p) => p.id));
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (visible.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
  }, [filteredPhotos]);

  const handleFilmstripSelect = useCallback(
    (e: React.MouseEvent, p: PhotoItem, idx: number) => {
      if (compareMode) {
        setCompareIds((prev) => {
          if (prev.includes(p.id)) {
            const next = prev.filter((id) => id !== p.id);
            return next.length > 0 ? next : [p.id];
          }
          return [...prev, p.id].slice(-4);
        });
      } else if (e.shiftKey) {
        const anchor = lastSelectAnchorRef.current ?? activeIndex;
        const start = Math.min(anchor, idx);
        const end = Math.max(anchor, idx);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          for (let i = start; i <= end; i++) {
            if (filteredPhotos[i]) next.add(filteredPhotos[i].id);
          }
          return next;
        });
      } else if (e.ctrlKey || e.metaKey) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(p.id)) next.delete(p.id);
          else next.add(p.id);
          return next;
        });
        lastSelectAnchorRef.current = idx;
      } else {
        lastSelectAnchorRef.current = idx;
      }
      setActiveId(p.id);
    },
    [compareMode, activeIndex, filteredPhotos]
  );

  const handleFilmstripToggleCheck = useCallback(
    (e: React.MouseEvent, p: PhotoItem, idx: number) => {
      e.stopPropagation();
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(p.id)) next.delete(p.id);
        else next.add(p.id);
        return next;
      });
      lastSelectAnchorRef.current = idx;
    },
    []
  );

  const retryPreview = useCallback((photoId: string) => {
    requestedPreviewIds.current.delete(photoId);
    setPreviewErrors((prev) => {
      if (!(photoId in prev)) return prev;
      const next = { ...prev };
      delete next[photoId];
      return next;
    });
    setPreviewRetryTick((v) => v + 1);
  }, []);

  useEffect(() => {
    if (!activePhoto) return;

    const ensurePreview = (p: PhotoItem) => {
      if (p.previewPath) {
        const img = new Image();
        img.src = convertFileSrc(p.previewPath);
      } else if (!requestedPreviewIds.current.has(p.id)) {
        requestedPreviewIds.current.add(p.id);
        invoke<string>("get_photo_cached_path", { photoId: p.id, tier: "preview" })
          .then((cachedPath) => {
            setPhotos((prev) =>
              prev.map((item) =>
                item.id === p.id ? { ...item, previewPath: cachedPath } : item
              )
            );
            setPreviewErrors((prev) => {
              if (!(p.id in prev)) return prev;
              const next = { ...prev };
              delete next[p.id];
              return next;
            });
          })
          .catch((err) => {
            requestedPreviewIds.current.delete(p.id);
            setPreviewErrors((prev) => ({ ...prev, [p.id]: String(err) }));
          });
      }
    };

    ensurePreview(activePhoto);

    const timer = window.setTimeout(() => {
      const neighbors = [
        filteredPhotos[activeIndex + 1],
        filteredPhotos[activeIndex - 1],
      ].filter((p): p is PhotoItem => Boolean(p));
      for (const n of neighbors) {
        ensurePreview(n);
      }
    }, 150);

    return () => window.clearTimeout(timer);
  }, [activePhoto, activeIndex, filteredPhotos, previewRetryTick]);

  const applyPhotoPatch = useCallback(
    async (
      photo: PhotoItem,
      patch: { pickStatus?: PhotoItem["pickStatus"]; rating?: number; rotation?: number },
      recordUndo = true
    ) => {
      const nextPick = patch.pickStatus ?? photo.pickStatus;
      const nextRating = patch.rating ?? photo.rating;
      const nextRotation =
        patch.rotation !== undefined ? ((patch.rotation % 360) + 360) % 360 : photo.rotation;

      if (
        nextPick === photo.pickStatus &&
        nextRating === photo.rating &&
        nextRotation === photo.rotation
      ) {
        return;
      }

      setPhotos((prev) =>
        prev.map((item) =>
          item.id === photo.id
            ? { ...item, pickStatus: nextPick, rating: nextRating, rotation: nextRotation }
            : item
        )
      );

      if (recordUndo) {
        setUndoStack((prev) => [
          ...prev.slice(-49),
          {
            photoId: photo.id,
            prevPick: photo.pickStatus,
            prevRating: photo.rating,
            prevRotation: photo.rotation,
            prevEditJson: photo.editJson,
            nextPick,
            nextRating,
            nextRotation,
            nextEditJson: photo.editJson,
          },
        ]);
        setRedoStack([]);
      }

      if (patch.pickStatus === "picked") flashCullHud("✓ 已标精选", "pick");
      else if (patch.pickStatus === "rejected") flashCullHud("✕ 已标未选", "reject");
      else if (patch.pickStatus === "unflagged") flashCullHud("已转为待选", "neutral");
      else if (patch.rating !== undefined) {
        flashCullHud(
          patch.rating > 0 ? "★".repeat(patch.rating) : "已清除星级",
          patch.rating > 0 ? "star" : "neutral"
        );
      }

      await invoke("update_photo_culling", {
        photoId: photo.id,
        pickStatus: patch.pickStatus ?? null,
        rating: patch.rating ?? null,
        rotation: patch.rotation !== undefined ? nextRotation : null,
      });
      onRollUpdated();
    },
    [onRollUpdated, flashCullHud]
  );

  const commitPhotoEdit = useCallback(
    async (photo: PhotoItem, nextEdit: PhotoEditParams, nextRotationOverride?: number) => {
      const nextRot =
        nextRotationOverride !== undefined
          ? ((nextRotationOverride % 360) + 360) % 360
          : photo.rotation;
      const nextJson = JSON.stringify(nextEdit);
      setDraftEdit(null);
      if (nextJson === photo.editJson && nextRot === photo.rotation) return;

      setPhotos((prev) =>
        prev.map((item) =>
          item.id === photo.id ? { ...item, rotation: nextRot, editJson: nextJson } : item
        )
      );
      setEditUndoMap((prev) => {
        const stack = prev[photo.id] ?? [];
        return {
          ...prev,
          [photo.id]: [
            ...stack.slice(-49),
            {
              prevRotation: photo.rotation,
              prevEditJson: photo.editJson,
              nextRotation: nextRot,
              nextEditJson: nextJson,
            },
          ],
        };
      });
      setEditRedoMap((prev) => (prev[photo.id]?.length ? { ...prev, [photo.id]: [] } : prev));

      const nextThumbPath = await invoke<string | null>("update_photo_edit", {
        photoId: photo.id,
        rotation: nextRot,
        editJson: nextJson,
      });
      if (nextThumbPath !== undefined) {
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === photo.id ? { ...item, thumbPath: nextThumbPath } : item
          )
        );
      }
      onRollUpdated();
    },
    [onRollUpdated]
  );

  const applyAspectPreset = useCallback(
    (photo: PhotoItem, presetKey: string, forceOrientation?: "landscape" | "portrait") => {
      const base = parsePhotoEdit(photo.editJson);
      if (presetKey === "original" && !forceOrientation) {
        commitPhotoEdit(photo, {
          ...base,
          aspectRatio: "original",
          cropX: 0,
          cropY: 0,
          cropW: 1,
          cropH: 1,
        });
        return;
      }
      if (presetKey === "free") {
        commitPhotoEdit(photo, { ...base, aspectRatio: "free" });
        return;
      }

      const photoIsPortrait = imgBox.w > 0 && imgBox.h > 0 && imgBox.h > imgBox.w;
      const baseIsPortrait = isAspectPortrait(base.aspectRatio, imgBox.w, imgBox.h);

      let nextKey = presetKey;
      if (forceOrientation) {
        if (presetKey === "original" || presetKey === "original_flipped") {
          const wantPortrait = forceOrientation === "portrait";
          nextKey = photoIsPortrait === wantPortrait ? "original" : "original_flipped";
        } else {
          const curPortrait = isAspectPortrait(presetKey, imgBox.w, imgBox.h);
          if (
            (forceOrientation === "portrait" && !curPortrait) ||
            (forceOrientation === "landscape" && curPortrait)
          ) {
            nextKey = flipAspectRatioKey(presetKey);
          }
        }
      } else if (matchesAspectFamily(base.aspectRatio, presetKey) && presetKey !== "1:1") {
        // Clicking the active ratio again flips landscape <-> portrait
        nextKey = flipAspectRatioKey(base.aspectRatio);
      } else if (presetKey !== "1:1") {
        const usePortrait =
          base.aspectRatio === "free" ||
          base.aspectRatio === "1:1" ||
          base.aspectRatio === "original"
            ? photoIsPortrait
            : baseIsPortrait;
        const presetIsPortrait = isAspectPortrait(presetKey, imgBox.w, imgBox.h);
        if (usePortrait !== presetIsPortrait) {
          nextKey = flipAspectRatioKey(presetKey);
        }
      }

      const targetRatio = resolveAspectRatio(nextKey, imgBox.w, imgBox.h);
      if (!targetRatio || imgBox.w <= 0 || imgBox.h <= 0) {
        commitPhotoEdit(photo, { ...base, aspectRatio: nextKey });
        return;
      }
      const imgAspect = imgBox.w / imgBox.h;
      let cropW = 1;
      let cropH = 1;
      if (targetRatio > imgAspect) {
        cropH = imgAspect / targetRatio;
      } else {
        cropW = targetRatio / imgAspect;
      }
      const cropX = (1 - cropW) / 2;
      const cropY = (1 - cropH) / 2;
      commitPhotoEdit(photo, {
        ...base,
        aspectRatio: nextKey,
        cropX: Number(cropX.toFixed(4)),
        cropY: Number(cropY.toFixed(4)),
        cropW: Number(cropW.toFixed(4)),
        cropH: Number(cropH.toFixed(4)),
      });
    },
    [commitPhotoEdit, imgBox.w, imgBox.h]
  );

  const toggleCropOrientation = useCallback(
    (photo: PhotoItem, orientation: "landscape" | "portrait") => {
      const base = parsePhotoEdit(photo.editJson);
      if (base.aspectRatio === "free" || base.aspectRatio === "1:1") return;
      applyAspectPreset(photo, base.aspectRatio, orientation);
    },
    [applyAspectPreset]
  );

  const getBatchTargets = useCallback(
    (fallback: PhotoItem): PhotoItem[] => {
      if (selectedIds.size > 1 && selectedIds.has(fallback.id)) {
        const list = photos.filter((p) => selectedIds.has(p.id));
        if (list.length > 1) return list;
      }
      return [fallback];
    },
    [selectedIds, photos]
  );

  const applyBatchPhotoPatch = useCallback(
    async (
      targets: PhotoItem[],
      patchBuilder: (p: PhotoItem) => {
        pickStatus?: PhotoItem["pickStatus"];
        rating?: number;
        rotation?: number;
      },
      hudMessage?: string
    ) => {
      await Promise.all(targets.map((p) => applyPhotoPatch(p, patchBuilder(p), true)));
      if (hudMessage && targets.length > 1) {
        flashCullHud(hudMessage, "neutral");
      }
    },
    [applyPhotoPatch, flashCullHud]
  );

  const handleUndo = useCallback(async () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev, last]);
    setDraftEdit(null);
    if (last.batchEdits && last.batchEdits.length > 0) {
      const batch = last.batchEdits;
      flashCullHud(`已撤销调色粘贴（${batch.length} 张）`, "neutral");
      const thumbMap = new Map<string, string | null>();
      for (const b of batch) {
        try {
          const nextThumb = await invoke<string | null>("update_photo_edit", {
            photoId: b.photoId,
            rotation: b.rotation,
            editJson: b.prevEditJson,
          });
          if (nextThumb !== undefined) thumbMap.set(b.photoId, nextThumb);
        } catch {}
      }
      const prevMap = new Map(batch.map((b) => [b.photoId, b.prevEditJson]));
      setPhotos((prev) =>
        prev.map((item) => {
          const prevJson = prevMap.get(item.id);
          if (prevJson === undefined) return item;
          return {
            ...item,
            editJson: prevJson,
            thumbPath: thumbMap.has(item.id) ? (thumbMap.get(item.id) ?? item.thumbPath) : item.thumbPath,
          };
        })
      );
      onRollUpdated();
      return;
    }
    setActiveId(last.photoId);
    flashCullHud("已撤销并回跳", "neutral");
    setPhotos((prev) =>
      prev.map((item) =>
        item.id === last.photoId
          ? {
              ...item,
              pickStatus: last.prevPick,
              rating: last.prevRating,
              rotation: last.prevRotation,
              editJson: last.prevEditJson,
            }
          : item
      )
    );
    await invoke("update_photo_culling", {
      photoId: last.photoId,
      pickStatus: last.prevPick,
      rating: last.prevRating,
      rotation: last.prevRotation,
    });
    if (last.prevEditJson !== last.nextEditJson) {
      const nextThumbPath = await invoke<string | null>("update_photo_edit", {
        photoId: last.photoId,
        rotation: last.prevRotation,
        editJson: last.prevEditJson,
      });
      if (nextThumbPath !== undefined) {
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === last.photoId ? { ...item, thumbPath: nextThumbPath } : item
          )
        );
      }
    }
    onRollUpdated();
  }, [undoStack, onRollUpdated]);

  const handleRedo = useCallback(async () => {
    const last = redoStack[redoStack.length - 1];
    if (!last) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev, last]);
    setDraftEdit(null);
    if (last.batchEdits && last.batchEdits.length > 0) {
      const batch = last.batchEdits;
      flashCullHud(`已重做调色粘贴（${batch.length} 张）`, "neutral");
      const thumbMap = new Map<string, string | null>();
      for (const b of batch) {
        try {
          const nextThumb = await invoke<string | null>("update_photo_edit", {
            photoId: b.photoId,
            rotation: b.rotation,
            editJson: b.nextEditJson,
          });
          if (nextThumb !== undefined) thumbMap.set(b.photoId, nextThumb);
        } catch {}
      }
      const nextMap = new Map(batch.map((b) => [b.photoId, b.nextEditJson]));
      setPhotos((prev) =>
        prev.map((item) => {
          const nextJson = nextMap.get(item.id);
          if (nextJson === undefined) return item;
          return {
            ...item,
            editJson: nextJson,
            thumbPath: thumbMap.has(item.id) ? (thumbMap.get(item.id) ?? item.thumbPath) : item.thumbPath,
          };
        })
      );
      onRollUpdated();
      return;
    }
    setActiveId(last.photoId);
    flashCullHud("已重做并回跳", "neutral");
    setPhotos((prev) =>
      prev.map((item) =>
        item.id === last.photoId
          ? {
              ...item,
              pickStatus: last.nextPick,
              rating: last.nextRating,
              rotation: last.nextRotation,
              editJson: last.nextEditJson,
            }
          : item
      )
    );
    await invoke("update_photo_culling", {
      photoId: last.photoId,
      pickStatus: last.nextPick,
      rating: last.nextRating,
      rotation: last.nextRotation,
    });
    if (last.prevEditJson !== last.nextEditJson) {
      const nextThumbPath = await invoke<string | null>("update_photo_edit", {
        photoId: last.photoId,
        rotation: last.nextRotation,
        editJson: last.nextEditJson,
      });
      if (nextThumbPath !== undefined) {
        setPhotos((prev) =>
          prev.map((item) =>
            item.id === last.photoId ? { ...item, thumbPath: nextThumbPath } : item
          )
        );
      }
    }
    onRollUpdated();
  }, [redoStack, onRollUpdated]);

  const handlePhotoEditUndo = useCallback(async () => {
    if (!activePhoto) return;
    const pid = activePhoto.id;
    const stack = editUndoMap[pid] ?? [];
    const last = stack[stack.length - 1];
    if (!last) return;
    setEditUndoMap((prev) => ({ ...prev, [pid]: stack.slice(0, -1) }));
    setEditRedoMap((prev) => ({ ...prev, [pid]: [...(prev[pid] ?? []), last] }));
    setDraftEdit(null);
    setAutoSession(null);
    flashCullHud("已撤销编辑", "neutral");
    setPhotos((prev) =>
      prev.map((item) =>
        item.id === pid
          ? { ...item, rotation: last.prevRotation, editJson: last.prevEditJson }
          : item
      )
    );
    const nextThumbPath = await invoke<string | null>("update_photo_edit", {
      photoId: pid,
      rotation: last.prevRotation,
      editJson: last.prevEditJson,
    });
    if (nextThumbPath !== undefined) {
      setPhotos((prev) =>
        prev.map((item) => (item.id === pid ? { ...item, thumbPath: nextThumbPath } : item))
      );
    }
    onRollUpdated();
  }, [activePhoto, editUndoMap, onRollUpdated, flashCullHud]);

  const handlePhotoEditRedo = useCallback(async () => {
    if (!activePhoto) return;
    const pid = activePhoto.id;
    const stack = editRedoMap[pid] ?? [];
    const last = stack[stack.length - 1];
    if (!last) return;
    setEditRedoMap((prev) => ({ ...prev, [pid]: stack.slice(0, -1) }));
    setEditUndoMap((prev) => ({ ...prev, [pid]: [...(prev[pid] ?? []), last] }));
    setDraftEdit(null);
    setAutoSession(null);
    flashCullHud("已重做编辑", "neutral");
    setPhotos((prev) =>
      prev.map((item) =>
        item.id === pid
          ? { ...item, rotation: last.nextRotation, editJson: last.nextEditJson }
          : item
      )
    );
    const nextThumbPath = await invoke<string | null>("update_photo_edit", {
      photoId: pid,
      rotation: last.nextRotation,
      editJson: last.nextEditJson,
    });
    if (nextThumbPath !== undefined) {
      setPhotos((prev) =>
        prev.map((item) => (item.id === pid ? { ...item, thumbPath: nextThumbPath } : item))
      );
    }
    onRollUpdated();
  }, [activePhoto, editRedoMap, onRollUpdated, flashCullHud]);

  const toggleCompareMode = useCallback(() => {
    setCompareMode((prev) => {
      if (prev) return false;
      if (compareIds.length >= 2) return true;
      const seed: string[] = [];
      if (activePhoto) seed.push(activePhoto.id);
      const next = filteredPhotos[activeIndex + 1] ?? filteredPhotos[activeIndex - 1];
      if (next && !seed.includes(next.id)) seed.push(next.id);
      setCompareIds(seed);
      return seed.length >= 2;
    });
  }, [activePhoto, activeIndex, filteredPhotos, compareIds.length]);

  const interpolateAutoEdit = useCallback(
    (
      base: PhotoEditParams,
      before: {
        temperature: number;
        tint: number;
        exposure: number;
        highlights: number;
        shadows: number;
        contrast: number;
        vibrance: number;
      },
      target: {
        temperature: number;
        tint: number;
        exposure: number;
        highlights: number;
        shadows: number;
        contrast: number;
        vibrance: number;
      },
      strength: number
    ): PhotoEditParams => {
      const t = Math.max(0, Math.min(1, strength / 100));
      return {
        ...base,
        temperature: Math.round(before.temperature + (target.temperature - before.temperature) * t),
        tint: Math.round(before.tint + (target.tint - before.tint) * t),
        exposure:
          Math.round((before.exposure + (target.exposure - before.exposure) * t) * 20) / 20,
        highlights: Math.round(before.highlights + (target.highlights - before.highlights) * t),
        shadows: Math.round(before.shadows + (target.shadows - before.shadows) * t),
        contrast: Math.round(before.contrast + (target.contrast - before.contrast) * t),
        vibrance: Math.round(before.vibrance + (target.vibrance - before.vibrance) * t),
      };
    },
    []
  );

  const handleAutoEnhance = useCallback(
    async (photo: PhotoItem) => {
      setAutoBusy(true);
      try {
        const res = await invoke<{
          temperature: number;
          tint: number;
          exposure: number;
          highlights: number;
          shadows: number;
          contrast: number;
          vibrance: number;
          sceneLabel?: string;
        }>("compute_auto_enhance", { photoId: photo.id });
        const base = parsePhotoEdit(photo.editJson);
        const before = {
          temperature: base.temperature,
          tint: base.tint,
          exposure: base.exposure,
          highlights: base.highlights,
          shadows: base.shadows,
          contrast: base.contrast,
          vibrance: base.vibrance,
        };
        const target = {
          temperature: res.temperature,
          tint: res.tint,
          exposure: res.exposure,
          highlights: res.highlights,
          shadows: res.shadows,
          contrast: res.contrast,
          vibrance: res.vibrance,
        };
        await commitPhotoEdit(photo, {
          ...base,
          ...target,
        });
        setAutoSession({
          photoId: photo.id,
          sceneLabel: res.sceneLabel || "标准场景",
          before,
          target,
          strength: 100,
        });
        setSyncNotice(
          res.sceneLabel
            ? `已应用一键自动优化（${res.sceneLabel} · 支持 Ctrl+Z 撤销）`
            : "已应用一键自动优化（支持 Ctrl+Z 撤销）"
        );
        setTimeout(() => setSyncNotice(null), 2400);
      } catch (err) {
        setSyncNotice(`自动优化失败：${String(err)}`);
        setTimeout(() => setSyncNotice(null), 2800);
      } finally {
        setAutoBusy(false);
      }
    },
    [commitPhotoEdit]
  );

  const handleSyncColorToRoll = useCallback(
    async (scope: "picked" | "all") => {
      if (!activePhoto) return;
      const color = {
        temperature: activeEdit.temperature,
        tint: activeEdit.tint,
        exposure: activeEdit.exposure,
        highlights: activeEdit.highlights,
        shadows: activeEdit.shadows,
        contrast: activeEdit.contrast,
        vibrance: activeEdit.vibrance,
        invert: activeEdit.invert,
        negEnabled: activeEdit.negEnabled,
        negMode: activeEdit.negMode,
        negBaseRgb: activeEdit.negBaseRgb,
        negDLow: activeEdit.negDLow,
        negDHigh: activeEdit.negDHigh,
        negGamma: activeEdit.negGamma,
        negBlack: activeEdit.negBlack,
        negRoll: activeEdit.negRoll,
        curveRgb: activeEdit.curveRgb,
        curveR: activeEdit.curveR,
        curveG: activeEdit.curveG,
        curveB: activeEdit.curveB,
      };
      const updated = await invoke<number>("sync_color_to_roll", {
        rollId: roll.id,
        scope,
        color,
      });
      await loadPhotos();
      onRollUpdated();
      setSyncNotice(
        scope === "picked"
          ? `已将当前调色同步至 ${updated} 张精选照片（原裁剪保留）`
          : `已将当前调色同步至全部 ${updated} 张照片（原裁剪保留）`
      );
      setTimeout(() => setSyncNotice(null), 2800);
    },
    [activePhoto, activeEdit, roll.id, loadPhotos, onRollUpdated]
  );

  const handleAutoOrientRoll = async () => {
    if (orientBusy) return;
    setOrientBusy(true);
    setOrientBanner(null);
    try {
      const res = await invoke<{
        scanned: number;
        rotatedCount: number;
        changes: {
          photoId: string;
          prevRotation: number;
          nextRotation: number;
          confidence: number;
        }[];
        failedCount: number;
        failures: { photoId: string; fileName: string; error: string }[];
      }>("auto_orient_roll", { rollId: roll.id });
      await loadPhotos();
      onRollUpdated();
      const skippedNote =
        res.failedCount > 0
          ? `；跳过 ${res.failedCount} 张无法读取的照片（${res.failures[0]?.fileName ?? "未知文件"}：${
              res.failures[0]?.error ?? "未知错误"
            }）`
          : "";
      if (res.rotatedCount > 0) {
        const changedIds = new Set(res.changes.map((c) => c.photoId));
        setEditUndoMap((prev) => {
          const next = { ...prev };
          changedIds.forEach((id) => delete next[id]);
          return next;
        });
        setEditRedoMap((prev) => {
          const next = { ...prev };
          changedIds.forEach((id) => delete next[id]);
          return next;
        });
        setOrientBanner({
          message: `离线智能扶正完成：已自动转正 ${res.rotatedCount} / ${res.scanned} 张照片${skippedNote}`,
          undoItems: res.changes.map((c) => ({
            photoId: c.photoId,
            rotation: c.prevRotation,
          })),
        });
      } else if (res.failedCount >= res.scanned && res.scanned > 0) {
        setOrientBanner({ message: `智能扶正未能检测任何照片${skippedNote}` });
      } else if (res.failedCount > 0) {
        setOrientBanner({
          message: `已检测 ${res.scanned - res.failedCount} 张，方向均正确${skippedNote}`,
        });
      } else {
        setOrientBanner({
          message: `已检测全部 ${res.scanned} 张，所有照片方向均已正确`,
        });
      }
    } catch (err) {
      setOrientBanner({ message: `智能扶正失败：${String(err)}` });
    } finally {
      setOrientBusy(false);
      setOrientProgress(null);
    }
  };

  const handleUndoAutoOrient = async () => {
    if (!orientBanner?.undoItems || orientBanner.undoItems.length === 0) return;
    const undoIds = new Set(orientBanner.undoItems.map((c) => c.photoId));
    setEditUndoMap((prev) => {
      const next = { ...prev };
      undoIds.forEach((id) => delete next[id]);
      return next;
    });
    setEditRedoMap((prev) => {
      const next = { ...prev };
      undoIds.forEach((id) => delete next[id]);
      return next;
    });
    await invoke("restore_roll_rotations", {
      rollId: roll.id,
      items: orientBanner.undoItems,
    });
    await loadPhotos();
    onRollUpdated();
    setOrientBanner({ message: "已一键撤销本次批量扶正" });
  };

  const handleRelocateFolder = async (oldFolder: string) => {
    if (relocatingFolder) return;
    try {
      const picked = await open({
        directory: true,
        multiple: false,
        title: "选择该文件夹当前所在位置（重新定位原片）",
      });
      if (!picked || typeof picked !== "string") return;
      setRelocatingFolder(oldFolder);
      const res = await invoke<{ updatedCount: number; stillMissing: number }>(
        "relocate_roll_folder",
        { rollId: roll.id, oldFolder, newFolder: picked }
      );
      await loadPhotos(false);
      onRollUpdated();
      invoke("warm_roll_cache", { rollId: roll.id }).catch(() => {});
      setOrientBanner({
        message:
          res.stillMissing > 0
            ? `已重新定位 ${res.updatedCount} 张原片（仍有 ${res.stillMissing} 张未在新目录找到）`
            : `已重新定位 ${res.updatedCount} 张原片`,
      });
    } catch (err) {
      setOrientBanner({ message: `重新定位失败：${String(err)}` });
    } finally {
      setRelocatingFolder(null);
    }
  };

  const handleAppendFolders = async () => {
    if (collection || isTemp || addingFolders) return;
    try {
      const picked = await open({
        directory: true,
        multiple: true,
        title: `向项目「${roll.title}」添加 1 个或多个照片文件夹`,
      });
      if (!picked) return;
      const folderPaths = Array.isArray(picked) ? picked : [picked];
      if (folderPaths.length === 0) return;
      setAddingFolders(true);
      const res = await invoke<{ addedPhotos: number; addedFolders: number }>(
        "append_folders_to_roll",
        {
          input: {
            rollId: roll.id,
            folderPaths,
            transferMode: loadAppSettings().defaultTransferMode,
          },
        }
      );
      await loadPhotos(false);
      onRollUpdated();
      if (res.addedPhotos > 0) {
        setOrientBanner({
          message: `已向本项目添加 ${res.addedFolders} 个文件夹（共 ${res.addedPhotos} 张照片）`,
        });
      } else {
        setOrientBanner({ message: "所选文件夹中的照片已存在于本项目，或未检测到支持格式" });
      }
    } catch (err) {
      setOrientBanner({ message: `添加文件夹失败：${String(err)}` });
    } finally {
      setAddingFolders(false);
    }
  };

  const toggleArchiveRoll = async () => {
    const nextStatus = rollStatus === "archived" ? "culling" : "archived";
    setRollStatus(nextStatus);
    await invoke("update_roll_status", { rollId: roll.id, status: nextStatus });
    onRollUpdated();
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (slideshowOpen) return;
      if (externalModalOpen) return;
      if (negSampling && e.key === "Escape") {
        e.preventDefault();
        setNegSampling(false);
        return;
      }
      if (
        showExport ||
        showQuickSort ||
        showContactExport ||
        showPaperLayout ||
        showLightTable ||
        showEditRoll ||
        collectionPickerIds
      ) {
        if (e.key === "Escape") {
          e.preventDefault();
          setShowExport(false);
          setShowQuickSort(false);
          setShowContactExport(false);
          setShowPaperLayout(false);
          setShowLightTable(false);
          setShowEditRoll(false);
          setCollectionPickerIds(null);
        }
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (editOpen && activePhoto) {
          if (e.shiftKey) handlePhotoEditRedo();
          else handlePhotoEditUndo();
        } else {
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        if (editOpen && activePhoto) handlePhotoEditRedo();
        else handleRedo();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setShowExport(true);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        setLeftBarOpen((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "j") {
        e.preventDefault();
        setBottomPanelOpen((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelectedIds(new Set(filteredPhotos.map((p) => p.id)));
        setSyncNotice(`已全选 ${filteredPhotos.length} 张照片`);
        setTimeout(() => setSyncNotice(null), 1800);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
        e.preventDefault();
        setSelectedIds(new Set());
        setSyncNotice("已取消选择");
        setTimeout(() => setSyncNotice(null), 1600);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "c" && activePhoto) {
        e.preventDefault();
        const clip: Partial<PhotoEditParams> = {
          temperature: activeEdit.temperature,
          tint: activeEdit.tint,
          exposure: activeEdit.exposure,
          highlights: activeEdit.highlights,
          shadows: activeEdit.shadows,
          contrast: activeEdit.contrast,
          vibrance: activeEdit.vibrance,
          invert: activeEdit.invert,
          negEnabled: activeEdit.negEnabled,
          negMode: activeEdit.negMode,
          negBaseRgb: [...activeEdit.negBaseRgb] as [number, number, number],
          negDLow: [...activeEdit.negDLow] as [number, number, number],
          negDHigh: [...activeEdit.negDHigh] as [number, number, number],
          negGamma: activeEdit.negGamma,
          negBlack: activeEdit.negBlack,
          negRoll: activeEdit.negRoll,
          curveRgb: activeEdit.curveRgb.map((pt) => ({ ...pt })),
          curveR: activeEdit.curveR.map((pt) => ({ ...pt })),
          curveG: activeEdit.curveG.map((pt) => ({ ...pt })),
          curveB: activeEdit.curveB.map((pt) => ({ ...pt })),
        };
        copiedColorRef.current = clip;
        try {
          sessionStorage.setItem("flimini.copiedColor", JSON.stringify(clip));
        } catch {}
        setSyncNotice("已复制当前调色参数（支持跨项目 Ctrl+V 粘贴）");
        setTimeout(() => setSyncNotice(null), 2200);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "v" && activePhoto) {
        let clip = copiedColorRef.current;
        if (!clip) {
          try {
            const raw = sessionStorage.getItem("flimini.copiedColor");
            if (raw) clip = JSON.parse(raw) as Partial<PhotoEditParams>;
          } catch {}
        }
        if (!clip) {
          setSyncNotice("尚未复制调色参数（先按 Ctrl+C）");
          setTimeout(() => setSyncNotice(null), 2000);
          return;
        }
        e.preventDefault();
        setDraftEdit(null);
        const targets = getBatchTargets(activePhoto);
        const updates: Array<{
          id: string;
          prevRotation: number;
          prevEditJson: string;
          editJson: string;
          thumbPath: string | null;
        }> = [];
        void (async () => {
          for (const target of targets) {
            const base = parsePhotoEdit(target.editJson);
            const merged: PhotoEditParams = { ...base, ...clip };
            const nextJson = JSON.stringify(merged);
            try {
              const nextThumbPath = await invoke<string | null>("update_photo_edit", {
                photoId: target.id,
                rotation: target.rotation,
                editJson: nextJson,
              });
              updates.push({
                id: target.id,
                prevRotation: target.rotation,
                prevEditJson: target.editJson,
                editJson: nextJson,
                thumbPath: nextThumbPath ?? target.thumbPath,
              });
            } catch {
              // skip failed item
            }
          }
          if (updates.length > 0) {
            const map = new Map(updates.map((u) => [u.id, u]));
            if (editOpen && updates.length === 1) {
              const u = updates[0];
              setEditUndoMap((prev) => {
                const stack = prev[u.id] ?? [];
                return {
                  ...prev,
                  [u.id]: [
                    ...stack.slice(-49),
                    {
                      prevRotation: u.prevRotation,
                      prevEditJson: u.prevEditJson,
                      nextRotation: u.prevRotation,
                      nextEditJson: u.editJson,
                    },
                  ],
                };
              });
              setEditRedoMap((prev) => (prev[u.id]?.length ? { ...prev, [u.id]: [] } : prev));
            } else {
              const first = updates[0];
              setUndoStack((prev) => [
                ...prev.slice(-49),
                {
                  photoId: first.id,
                  prevPick: activePhoto.pickStatus,
                  prevRating: activePhoto.rating,
                  prevRotation: first.prevRotation,
                  prevEditJson: first.prevEditJson,
                  nextPick: activePhoto.pickStatus,
                  nextRating: activePhoto.rating,
                  nextRotation: first.prevRotation,
                  nextEditJson: first.editJson,
                  batchEdits: updates.map((u) => ({
                    photoId: u.id,
                    rotation: u.prevRotation,
                    prevEditJson: u.prevEditJson,
                    nextEditJson: u.editJson,
                  })),
                },
              ]);
              setRedoStack([]);
            }
            setPhotos((prev) =>
              prev.map((p) => {
                const u = map.get(p.id);
                return u ? { ...p, editJson: u.editJson, thumbPath: u.thumbPath } : p;
              })
            );
            onRollUpdated();
            setSyncNotice(`已粘贴调色参数至 ${updates.length} 张照片（可 Ctrl+Z 撤回）`);
            setTimeout(() => setSyncNotice(null), 2200);
          }
        })();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "x" && activePhoto) {
        e.preventDefault();
        const targets = getBatchTargets(activePhoto);
        applyBatchPhotoPatch(
          targets,
          () => ({ pickStatus: "rejected" }),
          `已将 ${targets.length} 张照片标记为未选（原片未删除）`
        );
        return;
      }

      if ((e.ctrlKey || e.metaKey) && !gridMode && !compareMode) {
        if (e.key === "0") {
          e.preventDefault();
          resetStageView();
          return;
        }
        if (e.key === "=" || e.key === "+") {
          e.preventDefault();
          setStageZoom((prev) => Math.min(8, Math.round(prev * 1.2 * 100) / 100));
          return;
        }
        if (e.key === "-") {
          e.preventDefault();
          setStageZoom((prev) => {
            const next = Math.max(0.5, Math.round((prev / 1.2) * 100) / 100);
            if (next <= 1.02) {
              setStagePan({ x: 0, y: 0 });
              return next >= 0.96 ? 1 : next;
            }
            return next;
          });
          return;
        }
      }

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShowShortcuts((v) => !v);
        return;
      }

      if (e.key === "Escape") {
        if (showShortcuts) setShowShortcuts(false);
        else if (immersive) setImmersive(false);
        else if (lightsOut) setLightsOut(false);
        else if (gridMode && selectedIds.size > 0) setSelectedIds(new Set());
        else if (gridMode) setGridMode(false);
        else if (splitCompare !== "off") setSplitCompare("off");
        else if (compareMode) setCompareMode(false);
        else if (editOpen) setEditOpen(false);
        else if (mouseLoupeHeld) setMouseLoupeHeld(false);
        return;
      }

      if (e.key === "Enter" && gridMode && activePhoto) {
        e.preventDefault();
        setGridMode(false);
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) {
          setSpaceHeld(true);
        }
        return;
      }

      if (e.key === "\\") {
        e.preventDefault();
        if (!e.repeat) setShowBefore(true);
        return;
      }

      if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        if (filteredPhotos.length > 0) {
          const next = filteredPhotos[Math.min(activeIndex + 1, filteredPhotos.length - 1)];
          setActiveId(next.id);
        }
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        if (filteredPhotos.length > 0) {
          const prev = filteredPhotos[Math.max(activeIndex - 1, 0)];
          setActiveId(prev.id);
        }
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === "e") {
        e.preventDefault();
        setGridMode(false);
        setCompareMode(false);
        setEditOpen((v) => !v);
        return;
      }
      if (lower === "f") {
        e.preventDefault();
        setLightsOut(false);
        setImmersive((v) => !v);
        return;
      }
      if (lower === "o") {
        e.preventDefault();
        setLightsOut((v) => !v);
        return;
      }
      if (lower === "s") {
        e.preventDefault();
        if (filteredPhotos.length > 0) setSlideshowOpen(true);
        return;
      }
      if (lower === "g") {
        e.preventDefault();
        setCompareMode(false);
        setSplitCompare("off");
        setEditOpen(false);
        setGridMode((v) => !v);
        return;
      }
      if (lower === "c") {
        e.preventDefault();
        setGridMode(false);
        setEditOpen(false);
        setSplitCompare("off");
        toggleCompareMode();
        return;
      }
      if (lower === "y") {
        e.preventDefault();
        setGridMode(false);
        setCompareMode(false);
        setSplitCompare((prev) => (prev === "off" ? "curtain" : "off"));
        return;
      }

      if (!activePhoto) return;

      const advanceIfEnabled = () => {
        if (!autoAdvance || filteredPhotos.length <= 1) return;
        const next = filteredPhotos[Math.min(activeIndex + 1, filteredPhotos.length - 1)];
        if (next && next.id !== activePhoto.id) {
          setActiveId(next.id);
        }
      };

      if (lower === "p") {
        e.preventDefault();
        const targets = getBatchTargets(activePhoto);
        const nextPick = activePhoto.pickStatus === "picked" ? "unflagged" : "picked";
        applyBatchPhotoPatch(
          targets,
          () => ({ pickStatus: nextPick }),
          nextPick === "picked"
            ? `✓ 已批量标精选（${targets.length} 张）`
            : `已批量转为待选（${targets.length} 张）`
        );
        if (targets.length === 1 && nextPick !== "unflagged") advanceIfEnabled();
      } else if (lower === "x") {
        e.preventDefault();
        const targets = getBatchTargets(activePhoto);
        const nextPick = activePhoto.pickStatus === "rejected" ? "unflagged" : "rejected";
        applyBatchPhotoPatch(
          targets,
          () => ({ pickStatus: nextPick }),
          nextPick === "rejected"
            ? `✕ 已批量标未选（${targets.length} 张）`
            : `已批量转为待选（${targets.length} 张）`
        );
        if (targets.length === 1 && nextPick !== "unflagged") advanceIfEnabled();
      } else if (lower === "u") {
        e.preventDefault();
        const targets = getBatchTargets(activePhoto);
        applyBatchPhotoPatch(
          targets,
          () => ({ pickStatus: "unflagged" }),
          `已批量转为待选（${targets.length} 张）`
        );
      } else if (lower === "r") {
        e.preventDefault();
        const targets = getBatchTargets(activePhoto);
        applyBatchPhotoPatch(
          targets,
          (p) => ({ rotation: p.rotation + 90 }),
          `已批量顺时针旋转（${targets.length} 张）`
        );
      } else if (lower === "l") {
        e.preventDefault();
        const targets = getBatchTargets(activePhoto);
        applyBatchPhotoPatch(
          targets,
          (p) => ({ rotation: p.rotation - 90 }),
          `已批量逆时针旋转（${targets.length} 张）`
        );
      } else if (["0", "1", "2", "3", "4", "5"].includes(e.key)) {
        e.preventDefault();
        const targets = getBatchTargets(activePhoto);
        const nextRating = Number(e.key);
        applyBatchPhotoPatch(
          targets,
          () => ({ rating: nextRating }),
          nextRating > 0
            ? `已批量打 ${nextRating}★（${targets.length} 张）`
            : `已批量清除星级（${targets.length} 张）`
        );
        if (targets.length === 1 && e.key !== "0") advanceIfEnabled();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") {
        setSpaceHeld(false);
      }
      if (e.key === "\\") {
        setShowBefore(false);
      }
    };

    const onPointerMovePan = (e: PointerEvent) => {
      const drag = panDragRef.current;
      if (!drag) return;
      setStagePan({
        x: drag.origX + (e.clientX - drag.startX),
        y: drag.origY + (e.clientY - drag.startY),
      });
    };

    const onPointerUp = () => {
      setMouseLoupeHeld(false);
      setCompareLoupe((prev) => (prev.active ? { ...prev, active: false } : prev));
      if (panDragRef.current) {
        panDragRef.current = null;
        setIsPanning(false);
      }
    };

    const onWindowBlur = () => {
      setSpaceHeld(false);
      setMouseLoupeHeld(false);
      if (panDragRef.current) {
        panDragRef.current = null;
        setIsPanning(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("pointermove", onPointerMovePan);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("blur", onWindowBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("pointermove", onPointerMovePan);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("blur", onWindowBlur);
    };
  }, [
    activePhoto,
    activeIndex,
    filteredPhotos,
    applyPhotoPatch,
    getBatchTargets,
    applyBatchPhotoPatch,
    handleUndo,
    handleRedo,
    handlePhotoEditUndo,
    handlePhotoEditRedo,
    toggleCompareMode,
    showShortcuts,
    immersive,
    compareMode,
    editOpen,
    mouseLoupeHeld,
    autoAdvance,
    splitCompare,
    gridMode,
    lightsOut,
    showExport,
    showQuickSort,
    showContactExport,
    showPaperLayout,
    showLightTable,
    showEditRoll,
    collectionPickerIds,
    slideshowOpen,
    externalModalOpen,
    negSampling,
    activeEdit,
    selectedIds,
    onRollUpdated,
  ]);

  const comparePhotos = useMemo(() => {
    return compareIds
      .map((id) => photos.find((p) => p.id === id))
      .filter((p): p is PhotoItem => Boolean(p))
      .slice(0, 4);
  }, [compareIds, photos]);

  const syncLoupeDom = useCallback(() => {
    const root = loupeRootRef.current;
    const imgWrap = loupeImgWrapRef.current;
    const rect = loupeFrameRectRef.current;
    if (!root || !imgWrap || !rect || rect.width === 0 || rect.height === 0) return;

    const size = 284;
    const margin = 10;
    const topSafe = 50;
    const hyst = 16;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const { x: rawClientX, y: rawClientY } = loupeClientRef.current;
    const clientX = Math.min(rect.right, Math.max(rect.left, rawClientX));
    const clientY = Math.min(rect.bottom, Math.max(rect.top, rawClientY));

    let flipX = loupeFlipRef.current.x;
    if (!flipX) {
      if (clientX + size + margin > vw && clientX - size >= margin) flipX = true;
    } else if (clientX - size < margin || clientX + size + margin + hyst < vw) {
      flipX = false;
    }

    let flipY = loupeFlipRef.current.y;
    if (!flipY) {
      if (clientY + size + margin > vh && clientY - size >= topSafe) flipY = true;
    } else if (clientY - size < topSafe || clientY + size + margin + hyst < vh) {
      flipY = false;
    }
    loupeFlipRef.current = { x: flipX, y: flipY };

    const rawLeft = flipX ? clientX - size : clientX;
    const rawTop = flipY ? clientY - size : clientY;
    const left = Math.min(vw - size - margin, Math.max(margin, rawLeft));
    const top = Math.min(vh - size - margin, Math.max(topSafe, rawTop));

    const relX = clientX - rect.left;
    const relY = clientY - rect.top;
    const nx = relX / Math.max(1, rect.width);
    const ny = relY / Math.max(1, rect.height);
    const { baseW, baseH, effectiveZoom } = loupeMetricsRef.current;
    const shiftX = -(nx - 0.5) * baseW * effectiveZoom;
    const shiftY = -(ny - 0.5) * baseH * effectiveZoom;

    root.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    imgWrap.style.transform = `translate3d(${shiftX}px, ${shiftY}px, 0)`;
    if (loupeFrameSvgRef.current) {
      loupeFrameSvgRef.current.style.transform = `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`;
    }
    if (loupeBadgeRef.current) {
      loupeBadgeRef.current.style.top = flipY ? "14px" : "auto";
      loupeBadgeRef.current.style.bottom = flipY ? "auto" : "14px";
      loupeBadgeRef.current.style.left = flipX ? "14px" : "auto";
      loupeBadgeRef.current.style.right = flipX ? "auto" : "14px";
    }
  }, []);

  useEffect(() => {
    if (!loupeActive) return;
    const onMove = (e: PointerEvent) => {
      if (!loupeActiveRef.current) return;
      loupeClientRef.current = { x: e.clientX, y: e.clientY };
      if (loupeRafRef.current === null) {
        loupeRafRef.current = requestAnimationFrame(() => {
          loupeRafRef.current = null;
          syncLoupeDom();
        });
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (loupeRafRef.current !== null) {
        cancelAnimationFrame(loupeRafRef.current);
        loupeRafRef.current = null;
      }
    };
  }, [loupeActive, syncLoupeDom]);

  useEffect(() => {
    if (!compareLoupe.active) return;
    const onMove = (e: PointerEvent) => {
      const rect = compareCardRectRef.current;
      if (!rect || rect.width <= 0 || rect.height <= 0) return;
      const clampedX = Math.min(rect.right, Math.max(rect.left, e.clientX));
      const clampedY = Math.min(rect.bottom, Math.max(rect.top, e.clientY));
      const nx = (clampedX - rect.left) / rect.width;
      const ny = (clampedY - rect.top) / rect.height;
      compareNextPosRef.current = { nx, ny, cardW: rect.width, cardH: rect.height };
      if (compareRafRef.current === null) {
        compareRafRef.current = requestAnimationFrame(() => {
          compareRafRef.current = null;
          const next = compareNextPosRef.current;
          if (next) setCompareLoupe((prev) => (prev.active ? { active: true, ...next } : prev));
        });
      }
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (compareRafRef.current !== null) {
        cancelAnimationFrame(compareRafRef.current);
        compareRafRef.current = null;
      }
    };
  }, [compareLoupe.active]);

  useEffect(() => {
    if (loupeActive) {
      syncLoupeDom();
    }
  }, [loupeActive, loupeZoom, stageZoom, imgBox.w, imgBox.h, syncLoupeDom]);

  const updateLoupeFromClient = (clientX: number, clientY: number) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    loupeFrameRectRef.current = rect;
    loupeClientRef.current = { x: clientX, y: clientY };
    const relX = Math.min(rect.width, Math.max(0, clientX - rect.left));
    const relY = Math.min(rect.height, Math.max(0, clientY - rect.top));
    setLoupePos({
      visible: true,
      clientX,
      clientY,
      relX,
      relY,
      imgW: rect.width,
      imgH: rect.height,
    });
  };

  const handleAnalyzeNegative = useCallback(
    async (
      photo: PhotoItem,
      manualBaseRgb?: [number, number, number],
      modeOverride?: "color" | "bw"
    ) => {
      setNegBusy(true);
      try {
        const res = await invoke<{
          baseRgb: [number, number, number];
          dLow: [number, number, number];
          dHigh: [number, number, number];
        }>("analyze_negative_mask", {
          photoId: photo.id,
          baseRgb: manualBaseRgb ?? null,
        });
        commitPhotoEdit(photo, {
          ...activeEdit,
          invert: false,
          negEnabled: true,
          negMode: modeOverride ?? activeEdit.negMode,
          negBaseRgb: res.baseRgb,
          negDLow: res.dLow,
          negDHigh: res.dHigh,
        });
        setSyncNotice(
          manualBaseRgb
            ? "已按选定片基色罩完成负片转正"
            : "已自动识别橙色色罩并完成负片转正"
        );
        setTimeout(() => setSyncNotice(null), 2600);
      } catch (err) {
        setSyncNotice(`负片分析失败：${String(err)}`);
        setTimeout(() => setSyncNotice(null), 3200);
      } finally {
        setNegBusy(false);
        setNegSampling(false);
      }
    },
    [activeEdit, commitPhotoEdit]
  );

  const handleImagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 0 && negSampling && activePhoto && frameRef.current) {
      e.preventDefault();
      e.stopPropagation();
      const imgEl = frameRef.current.querySelector("img");
      if (!imgEl) {
        setNegSampling(false);
        return;
      }
      const rect = imgEl.getBoundingClientRect();
      const nx = Math.max(0, Math.min(0.999, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(0.999, (e.clientY - rect.top) / Math.max(1, rect.height)));
      setNegBusy(true);
      invoke<{
        baseRgb: [number, number, number];
        dLow: [number, number, number];
        dHigh: [number, number, number];
      }>("sample_negative_base_at", {
        photoId: activePhoto.id,
        nx,
        ny,
        rotation: activePhoto.rotation,
      })
        .then((res) => {
          commitPhotoEdit(activePhoto, {
            ...activeEdit,
            invert: false,
            negEnabled: true,
            negBaseRgb: res.baseRgb,
            negDLow: res.dLow,
            negDHigh: res.dHigh,
          });
          setSyncNotice(
            `已采样片基 RGB(${Math.round(res.baseRgb[0] * 255)}, ${Math.round(
              res.baseRgb[1] * 255
            )}, ${Math.round(res.baseRgb[2] * 255)}) 并完成转正`
          );
          setTimeout(() => setSyncNotice(null), 3000);
        })
        .catch((err) => {
          setSyncNotice(`吸管采样失败：${String(err)}`);
          setTimeout(() => setSyncNotice(null), 3200);
        })
        .finally(() => {
          setNegBusy(false);
          setNegSampling(false);
        });
      return;
    }
    if (e.button === 0 && spaceHeld && !gridMode && !compareMode && splitCompare === "off") {
      e.preventDefault();
      e.stopPropagation();
      panDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        origX: stagePan.x,
        origY: stagePan.y,
      };
      setIsPanning(true);
      return;
    }
    if (e.button !== 0 || (editOpen && editTab === "geometry") || splitCompare !== "off") return;
    e.preventDefault();
    updateLoupeFromClient(e.clientX, e.clientY);
    setMouseLoupeHeld(true);
  };

  const handleImagePointerMove = (_e: React.PointerEvent<HTMLDivElement>) => {
    // Loupe tracking runs via rAF + direct DOM transform in window pointermove when active
  };

  const handleLoupeWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey) return;
    if (!loupeActive && !compareLoupe.active) return;
    e.preventDefault();
    const steps = [2.5, 4, 6, 8];
    setLoupeZoom((curr) => {
      const idx = steps.indexOf(curr);
      const nextIdx =
        e.deltaY < 0
          ? Math.min(steps.length - 1, (idx === -1 ? 1 : idx) + 1)
          : Math.max(0, (idx === -1 ? 1 : idx) - 1);
      return steps[nextIdx];
    });
  };

  const activeSrc = activePhoto?.previewPath
    ? convertFileSrc(activePhoto.previewPath)
    : activePhoto?.thumbPath
    ? convertFileSrc(activePhoto.thumbPath)
    : null;

  useEffect(() => {
    if (!onRegisterCommands) return;
    const cmds: PaletteCommand[] = [
      {
        id: "wb-toggle-left",
        group: "布局",
        label: leftBarOpen ? "收起左侧项目目录" : "展开左侧项目目录",
        shortcut: "Ctrl+B",
        keywords: "sidebar left rolls panel",
        run: () => setLeftBarOpen((v) => !v),
      },
      {
        id: "wb-toggle-bottom",
        group: "布局",
        label: bottomPanelOpen ? "收起底部 35mm 胶片带" : "展开底部 35mm 胶片带",
        shortcut: "Ctrl+J",
        keywords: "filmstrip bottom panel",
        run: () => setBottomPanelOpen((v) => !v),
      },
      {
        id: "wb-toggle-right",
        group: "布局",
        label: editOpen ? "收起右侧调色编辑栏" : "展开右侧调色编辑栏",
        shortcut: "E",
        keywords: "edit color crop panel right",
        run: () => {
          setGridMode(false);
          setCompareMode(false);
          setEditOpen((v) => !v);
        },
      },
      {
        id: "wb-quick-sort",
        group: "导出",
        label: "快速分拣原片（源目录建子文件夹复制/移动）",
        keywords: "quick sort subfolder copy move 精选 未选 待选",
        run: () => setShowQuickSort(true),
      },
      {
        id: "wb-export-photos",
        group: "导出",
        label: "批量导出照片 (JPG / PNG)",
        shortcut: "Ctrl+E",
        keywords: "export jpg png watermark",
        run: () => setShowExport(true),
      },
      {
        id: "wb-contact-sheet",
        group: "导出",
        label: "导出接触印样",
        keywords: "contact sheet 35mm strip 4k",
        run: () => setShowContactExport(true),
      },
      {
        id: "wb-paper-layout",
        group: "导出",
        label: "页面排版",
        keywords: "a4 paper layout print zine",
        run: () => setShowPaperLayout(true),
      },
      {
        id: "wb-light-table",
        group: "创作",
        label: "灯箱剪片",
        keywords: "light table cutter film 剪片 灯箱 观片台",
        run: () => {
          if (filteredPhotos.length > 0) setShowLightTable(true);
        },
      },
      {
        id: "wb-slideshow",
        group: "视图",
        label: "60fps 全屏幻灯片放映",
        shortcut: "S",
        keywords: "slideshow play fullscreen",
        run: () => {
          if (filteredPhotos.length > 0) setSlideshowOpen(true);
        },
      },
      {
        id: "wb-grid",
        group: "视图",
        label: gridMode ? "退出接触印相网格" : "打开接触印相网格",
        shortcut: "G",
        keywords: "grid contact sheet",
        run: () => {
          setCompareMode(false);
          setSplitCompare("off");
          setEditOpen(false);
          setGridMode((v) => !v);
        },
      },
      {
        id: "wb-lights-out",
        group: "视图",
        label: lightsOut ? "退出聚焦视图" : "进入聚焦视图",
        shortcut: "O",
        keywords: "lights out dim darkroom",
        run: () => setLightsOut((v) => !v),
      },
    ];
    if (!collection) {
      cmds.push({
        id: "wb-auto-orient",
        group: "工具",
        label: "自动校正方向",
        keywords: "orient rotate ai auto",
        run: () => handleAutoOrientRoll(),
      });
      if (!isTemp) {
        cmds.push({
          id: "wb-edit-roll",
          group: "项目",
          label: "编辑当前项目信息",
          keywords: "rename film camera lens meta",
          run: () => setShowEditRoll(true),
        });
      }
    }
    onRegisterCommands(cmds);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    onRegisterCommands,
    leftBarOpen,
    bottomPanelOpen,
    editOpen,
    gridMode,
    lightsOut,
    collection,
    filteredPhotos.length,
  ]);

  return (
    <div
      className={`flex h-screen w-screen flex-col transition-colors duration-300 ${
        lightsOut ? "bg-[#060608] text-[#F2F2F5]" : "bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      }`}
    >
      {!immersive && (
        <header
          data-tauri-drag-region
          className={`flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] pr-0 pl-3 transition-opacity duration-300 ${
            lightsOut ? "opacity-10 hover:opacity-100" : "opacity-100"
          }`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-2 overflow-hidden">
            <button
              onClick={onBack}
              title="返回项目库"
              className="flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 text-[12px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] xl:px-2.5"
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
              <span className="hidden xl:inline">项目库</span>
            </button>
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <span className="truncate text-[13px] font-semibold text-[var(--text-primary)]">
                {roll.title}
              </span>
              {isTemp && (
                <span className="shrink-0 whitespace-nowrap rounded border border-[#E8A849]/40 bg-[#E8A849]/15 px-1.5 py-0.5 text-[11px] font-medium text-[#E8A849]">
                  照片
                </span>
              )}
              {roll.filmStock && (
                <span className="hidden shrink-0 whitespace-nowrap rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] 2xl:inline">
                  {roll.filmStock}
                </span>
              )}
              {activePhoto && (
                <span className="hidden shrink-0 whitespace-nowrap tabular-nums font-mono text-[11.5px] text-[var(--text-muted)] xl:inline">
                  {String(activeIndex + 1).padStart(2, "0")} /{" "}
                  {String(filteredPhotos.length).padStart(2, "0")}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-0.5 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11.5px]">
            {(
              [
                { key: "all", label: `全部 ${counts.all}` },
                { key: "picked", label: `精选 ${counts.picked}` },
                { key: "rejected", label: `未选 ${counts.rejected}` },
                { key: "unflagged", label: `待选 ${counts.unflagged}` },
              ] as { key: FilterKey; label: string }[]
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key)}
                className={`shrink-0 whitespace-nowrap tabular-nums rounded-md px-2 py-1 font-medium transition xl:px-2.5 ${
                  filter === tab.key
                    ? "metal-bevel bg-[var(--active-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
            <div className="mx-0.5 h-3.5 w-px shrink-0 bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => {
                const order: (0 | 1 | 3 | 5)[] = [0, 1, 3, 5];
                const next = order[(order.indexOf(minRating) + 1) % order.length];
                setMinRating(next);
              }}
              title="按星级筛选（点击循环切换：不限 → ≥1★ → ≥3★ → 5★）"
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 font-medium transition ${
                minRating > 0
                  ? "bg-[#E8A849]/20 text-[#E8A849]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Star className={`h-3 w-3 shrink-0 ${minRating > 0 ? "fill-[#E8A849]" : ""}`} />
              <span className="tabular-nums text-[11px]">
                {minRating === 0 ? "星级" : minRating === 5 ? "5★" : `≥${minRating}★`}
              </span>
            </button>
          </div>

          <div className="flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap">
            {cacheProgress && (
              <span
                title="正在后台生成缩略图缓存，不影响继续操作"
                className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 tabular-nums text-[11px] text-[var(--text-secondary)] xl:flex"
              >
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.8} />
                生成预览 {cacheProgress.done}/{cacheProgress.total}
              </span>
            )}

            {orientBusy && (
              <span className="hidden shrink-0 items-center gap-1 whitespace-nowrap rounded border border-[#E8A849]/35 bg-[#E8A849]/12 px-2 py-0.5 tabular-nums text-[11px] text-[#E8A849] xl:flex">
                <Compass className="h-3 w-3 animate-spin" />
                {orientProgress
                  ? `扶正 ${orientProgress.done}/${orientProgress.total}`
                  : "扶正中..."}
              </span>
            )}

            {/* 1. 视图切换（去重边框，轻底分段） */}
            <div className="flex shrink-0 items-center gap-0.5 rounded-lg bg-[var(--bg-canvas)]/90 p-0.5">
              <button
                onClick={() => {
                  setCompareMode(false);
                  setSplitCompare("off");
                  setEditOpen(false);
                  setGridMode((v) => !v);
                }}
                title="网格视图 (G)"
                className={`flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition ${
                  gridMode
                    ? "metal-bevel bg-[var(--active-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                <span className="hidden xl:inline">网格</span>
              </button>
              <button
                onClick={() => {
                  setGridMode(false);
                  toggleCompareMode();
                }}
                title="并排对比 2~4 张 (C)"
                className={`flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition ${
                  compareMode
                    ? "metal-bevel bg-[var(--active-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                }`}
              >
                <LightboxCompareIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xl:inline">对比</span>
              </button>
            </div>

            <div className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-subtle)]" />

            {/* 2. 独立「编辑」核心入口 */}
            <button
              type="button"
              onClick={() => {
                setGridMode(false);
                setCompareMode(false);
                setEditOpen((v) => !v);
              }}
              title={editOpen ? "收起右侧调色编辑栏 (E)" : "展开右侧调色编辑栏 (E)"}
              className={`flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 text-[11.5px] font-medium transition ${
                editOpen
                  ? "bg-[#E8A849]/16 text-[#E8A849] ring-1 ring-[#E8A849]/35"
                  : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" strokeWidth={1.7} />
              <span className="hidden xl:inline">编辑</span>
            </button>

            {/* 3. 主操作：导出 */}
            <div className="relative flex h-full shrink-0 items-center">
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  setShowExport(true);
                }}
                title="批量导出 JPG / PNG (Ctrl+E)"
                className="flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-l-lg bg-[var(--cta-bg)] pl-3 pr-2 text-[12px] font-semibold text-[var(--cta-text)] transition hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
                {selectedIds.size > 0 ? `导出 (${selectedIds.size})` : "导出"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false);
                  setExportMenuOpen((v) => !v);
                }}
                title="导出与分拣选项"
                className="flex h-7 shrink-0 items-center justify-center rounded-r-lg border-l border-black/15 bg-[var(--cta-bg)] px-1.5 text-[var(--cta-text)] transition hover:opacity-90"
              >
                <ChevronDown className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              </button>

              {exportMenuOpen && (
                <>
                  <div
                    onClick={() => setExportMenuOpen(false)}
                    className="fixed inset-0 z-40"
                  />
                  <div className="absolute right-0 top-9 z-50 w-56 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/96 p-1.5 text-[12px] text-[var(--text-primary)] shadow-2xl backdrop-blur-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        setShowQuickSort(true);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                    >
                      <FolderOutput className="h-3.5 w-3.5 text-[#E8A849]" />
                      快速分拣原片（建子文件夹）
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setExportMenuOpen(false);
                        setShowExport(true);
                      }}
                      className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                    >
                      <span className="flex items-center gap-2">
                        <Download className="h-3.5 w-3.5 text-[#0A84FF]" />
                        批量导出照片
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">Ctrl+E</span>
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-subtle)]" />

            {/* 4. 无边框轻量化辅助区（面板开关与更多菜单） */}
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => setLeftBarOpen((v) => !v)}
                title={leftBarOpen ? "收起左侧项目目录 (Ctrl+B)" : "展开左侧项目目录 (Ctrl+B)"}
                className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                  leftBarOpen
                    ? "bg-[var(--hover-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                }`}
              >
                <PanelLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>
              <button
                type="button"
                onClick={() => setBottomPanelOpen((v) => !v)}
                title={bottomPanelOpen ? "收起底部胶片带 (Ctrl+J)" : "展开底部胶片带 (Ctrl+J)"}
                className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                  bottomPanelOpen
                    ? "bg-[var(--hover-bg)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                }`}
              >
                <PanelBottom className="h-3.5 w-3.5" strokeWidth={1.6} />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    setMoreMenuOpen((v) => !v);
                  }}
                  title="更多工具与视图（校正方向 / 幻灯片 / 聚焦视图 / 面板布局 / 归档 / 快捷键）"
                  className={`flex h-7 w-7 items-center justify-center rounded-md transition ${
                    moreMenuOpen || lightsOut
                      ? "bg-[var(--active-bg)] text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <MoreHorizontal className="h-4 w-4" strokeWidth={1.6} />
                </button>

                {moreMenuOpen && (
                  <>
                    <div
                      onClick={() => setMoreMenuOpen(false)}
                      className="fixed inset-0 z-40"
                    />
                    <div className="absolute right-0 top-9 z-50 w-60 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/96 p-1.5 text-[12px] text-[var(--text-primary)] shadow-2xl backdrop-blur-xl">
                      {!collection && (
                        <button
                          type="button"
                          disabled={orientBusy || photos.length === 0}
                          onClick={() => {
                            setMoreMenuOpen(false);
                            handleAutoOrientRoll();
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)] disabled:opacity-40"
                        >
                          <span className="flex items-center gap-2">
                            <Compass className="h-3.5 w-3.5 text-[#E8A849]" />
                            自动校正方向
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={filteredPhotos.length === 0}
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setSlideshowOpen(true);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)] disabled:opacity-40"
                      >
                        <span className="flex items-center gap-2">
                          <Play className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          全屏幻灯片放映
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">S</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setLightsOut((v) => !v);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                      >
                        <span className="flex items-center gap-2">
                          <Moon className={`h-3.5 w-3.5 ${lightsOut ? "text-[#E8A849]" : "text-[var(--text-muted)]"}`} />
                          {lightsOut ? "退出聚焦视图" : "聚焦视图"}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">O</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setGridMode(false);
                          setLightsOut(false);
                          setImmersive(true);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                      >
                        <span className="flex items-center gap-2">
                          <Maximize2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          全屏看图
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">F</span>
                      </button>

                      {!collection && !isTemp && (
                        <>
                          <div className="my-1 h-px bg-white/[0.08]" />
                          <button
                            type="button"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              handleAppendFolders();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                          >
                            <FolderPlus className="h-3.5 w-3.5 text-[#0A84FF]" />
                            添加照片文件夹到本项目
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              setShowEditRoll(true);
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                          >
                            <Pencil className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                            编辑项目档案信息
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              toggleArchiveRoll();
                            }}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                          >
                            <Archive
                              className={`h-3.5 w-3.5 ${
                                rollStatus === "archived" ? "text-[#34C759]" : "text-[var(--text-muted)]"
                              }`}
                            />
                            {rollStatus === "archived" ? "已归档（切回进行中）" : "标记为已归档"}
                          </button>
                        </>
                      )}

                      {activePhoto && (
                        <button
                          type="button"
                          onClick={() => {
                            setMoreMenuOpen(false);
                            invoke("reveal_in_explorer", { path: activePhoto.filePath }).catch(() => {});
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                        >
                          <FolderOpen className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          在资源管理器中定位原片
                        </button>
                      )}

                      <div className="my-1 h-px bg-white/[0.08]" />
                      <button
                        type="button"
                        onClick={() => {
                          setMoreMenuOpen(false);
                          setShowShortcuts(true);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 transition hover:bg-[var(--hover-bg)]"
                      >
                        <span className="flex items-center gap-2">
                          <Command className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          快捷键速查
                        </span>
                        <span className="font-mono text-[11px] text-[var(--text-muted)]">?</span>
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
            <WindowControls />
          </div>
        </header>
      )}

      {!immersive && missingFolders.length > 0 && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#E8A849]/30 bg-[#E8A849]/10 px-3 py-1.5 text-[12px] text-[#E8A849]">
          <div className="flex min-w-0 items-center gap-2">
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">
              未找到原片目录（外接盘符可能已变更）：
              <span className="font-mono">{missingFolders[0].folderPath}</span>
              （缺 {missingFolders[0].missingCount}/{missingFolders[0].totalCount} 张
              {missingFolders.length > 1 ? `，另有 ${missingFolders.length - 1} 个目录` : ""}）
            </span>
          </div>
          <button
            type="button"
            disabled={relocatingFolder === missingFolders[0].folderPath}
            onClick={() => handleRelocateFolder(missingFolders[0].folderPath)}
            className="shrink-0 rounded-md border border-[#E8A849]/50 bg-[#E8A849]/20 px-2.5 py-0.5 text-[11.5px] font-medium text-[#F5D08A] transition hover:bg-[#E8A849]/30 disabled:opacity-50"
          >
            {relocatingFolder === missingFolders[0].folderPath ? "定位中..." : "重新定位文件夹"}
          </button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
      {leftBarOpen && !immersive && (
        <aside
          style={{ width: leftPanelWidth }}
          className={`relative flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)] transition-opacity duration-300 ${
            lightsOut ? "opacity-10 hover:opacity-100" : "opacity-100"
          }`}
        >
          <div
            onPointerDown={startPanelResize(
              "x",
              leftPanelWidth,
              168,
              340,
              false,
              setLeftPanelWidth,
              "flimini.wbLeftWidth"
            )}
            onDoubleClick={() => {
              setLeftPanelWidth(204);
              try {
                localStorage.setItem("flimini.wbLeftWidth", "204");
              } catch {}
            }}
            title="拖动调整侧栏宽度（双击恢复默认）"
            className="group absolute top-0 -right-[2px] bottom-0 z-20 w-[5px] cursor-col-resize"
          >
            <div className="mx-auto h-full w-[2px] transition-colors group-hover:bg-[#0A84FF]/70" />
          </div>
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-2 text-[11px] font-semibold tracking-[0.1em] text-[var(--text-muted)] uppercase">
            <span>本地文件夹与项目</span>
            <button
              type="button"
              onClick={() => setLeftBarOpen(false)}
              className="rounded p-0.5 hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            <div>
              <div className="flex items-center justify-between rounded-md px-1 py-1 hover:bg-[var(--hover-bg)]">
                <button
                  type="button"
                  onClick={() => setTreeOpen((t) => ({ ...t, folders: !t.folders }))}
                  className="flex min-w-0 flex-1 items-center gap-1 text-left text-[11px] font-semibold text-[var(--text-primary)]"
                >
                  {treeOpen.folders ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  )}
                  <span className="truncate">{roll.title}</span>
                  <span className="ml-1 shrink-0 font-mono text-[11px] font-normal text-[var(--text-muted)]">
                    ({projectFolders.length})
                  </span>
                </button>
                {!collection && !isTemp && (
                  <button
                    type="button"
                    onClick={handleAppendFolders}
                    disabled={addingFolders}
                    title="向当前项目追加更多本地照片文件夹"
                    className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-[#0A84FF] hover:bg-[var(--hover-bg)]"
                  >
                    + 添加
                  </button>
                )}
              </div>

              {treeOpen.folders && (
                <div className="mt-0.5 ml-2.5 space-y-0.5 border-l border-[var(--border-subtle)] pl-2">
                  <button
                    type="button"
                    onClick={() => setFolderFilter(null)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11.5px] transition ${
                      folderFilter === null
                        ? "bg-[var(--active-bg)] font-medium text-[var(--text-primary)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <FolderOpen className="h-3 w-3 shrink-0 text-[#E8A849]" />
                      <span className="truncate">全部照片</span>
                    </span>
                    <span className="tabular-nums text-[11px] opacity-60">{photos.length}</span>
                  </button>
                  {projectFolders.map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      title={f.path}
                      onClick={() => setFolderFilter(f.path)}
                      className={`flex w-full flex-col rounded-md px-2 py-1 text-left transition ${
                        folderFilter === f.path
                          ? "bg-[var(--active-bg)] text-[var(--text-primary)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)]"
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2 text-[11.5px]">
                        <span className="flex min-w-0 items-center gap-1.5 font-medium">
                          <FolderOpen className="h-3 w-3 shrink-0 opacity-70" />
                          <span className="truncate">{f.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-[11px] opacity-60">
                          {f.count}
                        </span>
                      </div>
                      <span className="mt-0.5 w-full truncate pl-4 font-mono text-[11px] text-[var(--text-muted)]">
                        {f.path}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setTreeOpen((t) => ({ ...t, projects: !t.projects }))}
                className="flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-[11px] font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              >
                {treeOpen.projects ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                )}
                <span>所有项目</span>
                <span className="ml-1 font-mono text-[11px] font-normal text-[var(--text-muted)]">
                  ({rolls.filter((r) => r.status !== "temp").length})
                </span>
              </button>
              {treeOpen.projects && (
                <div className="mt-0.5 ml-2.5 space-y-0.5 border-l border-[var(--border-subtle)] pl-2">
                  {rolls
                    .filter((r) => r.status !== "temp")
                    .map((r) => {
                      const isCur = !collection && !isTemp && r.id === roll.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onSwitchRoll?.(r.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11.5px] transition ${
                            isCur
                              ? "bg-[var(--active-bg)] font-medium text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            <Film className="h-3 w-3 shrink-0 opacity-65" />
                            <span className="truncate">{r.title}</span>
                          </span>
                          <span className="shrink-0 tabular-nums text-[11px] opacity-60">
                            {r.totalPhotos}
                          </span>
                        </button>
                      );
                    })}
                  {rolls.some((r) => r.status === "temp") && (
                    <>
                      <div className="px-2 pt-2 pb-0.5 text-[10.5px] font-medium text-[var(--text-muted)]">
                        照片
                      </div>
                      {rolls
                        .filter((r) => r.status === "temp")
                        .map((r) => {
                          const isCur = !collection && isTemp && r.id === roll.id;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => onSwitchRoll?.(r.id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11.5px] transition ${
                                isCur
                                  ? "bg-[var(--active-bg)] font-medium text-[var(--text-primary)]"
                                  : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-1.5">
                                <ImageIcon className="h-3 w-3 shrink-0 text-[#0A84FF]/80" />
                                <span className="truncate">{r.title}</span>
                              </span>
                              <span className="shrink-0 tabular-nums text-[11px] opacity-60">
                                {r.totalPhotos}
                              </span>
                            </button>
                          );
                        })}
                    </>
                  )}
                </div>
              )}
            </div>

            {collections.length > 0 && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setTreeOpen((t) => ({ ...t, collections: !t.collections }))}
                  className="flex w-full items-center gap-1 rounded-md px-1 py-1 text-left text-[11px] font-semibold text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                >
                  {treeOpen.collections ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  )}
                  <span>收藏集</span>
                  <span className="ml-1 font-mono text-[11px] font-normal text-[var(--text-muted)]">
                    ({collections.length})
                  </span>
                </button>
                {treeOpen.collections && (
                  <div className="mt-0.5 ml-2.5 space-y-0.5 border-l border-[var(--border-subtle)] pl-2">
                    {collections.map((c) => {
                      const isCur = collection?.id === c.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onSwitchCollection?.(c.id)}
                          className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[11.5px] transition ${
                            isCur
                              ? "bg-[var(--active-bg)] font-medium text-[var(--text-primary)]"
                              : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <span className="flex min-w-0 items-center gap-1.5">
                            {c.isSystem ? (
                              <Heart className="h-3 w-3 shrink-0 fill-[#FF453A] text-[#FF453A]" />
                            ) : (
                              <FolderHeart className="h-3 w-3 shrink-0 text-[#E8A849]" />
                            )}
                            <span className="truncate">{c.name}</span>
                          </span>
                          <span className="shrink-0 tabular-nums text-[11px] opacity-60">
                            {c.photoCount}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="shrink-0 space-y-1 border-t border-[var(--border-subtle)] p-2.5">
            <div className="px-1.5 pb-0.5 text-[11px] font-medium tracking-[0.06em] text-[var(--text-muted)]">
              创作与排版
            </div>
            <button
              type="button"
              disabled={filteredPhotos.length === 0}
              onClick={() => setShowContactExport(true)}
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--hover-bg)] disabled:opacity-40"
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-[#E8A849]" strokeWidth={1.6} />
              <span className="truncate">4K 接触印样</span>
            </button>
            <button
              type="button"
              disabled={filteredPhotos.length === 0}
              onClick={() => setShowPaperLayout(true)}
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--hover-bg)] disabled:opacity-40"
            >
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#30D158]" strokeWidth={1.6} />
              <span className="truncate">页面排版</span>
            </button>
            <button
              type="button"
              disabled={filteredPhotos.length === 0}
              onClick={() => setShowLightTable(true)}
              className="flex w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left text-[11.5px] font-medium text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--hover-bg)] disabled:opacity-40"
            >
              <Scissors className="h-3.5 w-3.5 shrink-0 text-[#F0B45A]" strokeWidth={1.6} />
              <span className="truncate">灯箱剪片</span>
            </button>
          </div>
        </aside>
      )}
      <main
        ref={stageRef}
        onPointerDown={(e) => {
          if (e.button === 0 && spaceHeld && !gridMode && !compareMode && splitCompare === "off") {
            e.preventDefault();
            panDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origX: stagePan.x,
              origY: stagePan.y,
            };
            setIsPanning(true);
          }
        }}
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) return;
          if (stageZoom > 1.01) return;
          if (loupeActive || compareLoupe.active || gridMode || compareMode) return;
          if (filteredPhotos.length <= 1) return;
          const now = performance.now();
          if (now - lastStageWheelRef.current < 120) return;
          lastStageWheelRef.current = now;
          if (e.deltaY > 0) {
            const next = filteredPhotos[Math.min(activeIndex + 1, filteredPhotos.length - 1)];
            if (next) setActiveId(next.id);
          } else if (e.deltaY < 0) {
            const prev = filteredPhotos[Math.max(activeIndex - 1, 0)];
            if (prev) setActiveId(prev.id);
          }
        }}
        onContextMenu={(e) => {
          if (immersive || lightsOut) {
            e.preventDefault();
            setImmersive(false);
            setLightsOut(false);
          }
        }}
        style={
          isPanning
            ? { cursor: "grabbing" }
            : spaceHeld && !gridMode && !compareMode
            ? { cursor: "grab" }
            : negSampling
            ? { cursor: EYEDROPPER_CURSOR }
            : loupeActive
            ? { cursor: "none" }
            : undefined
        }
        className={`relative flex flex-1 items-center justify-center overflow-hidden transition-colors duration-300 ${
          lightsOut ? "bg-[#060608]" : "bg-[var(--bg-canvas)]"
        } ${gridMode ? "p-0" : "p-4"}`}
      >
        {!immersive && (
          <button
            type="button"
            onClick={() => setLeftBarOpen((v) => !v)}
            title={leftBarOpen ? "收起左侧目录 (Ctrl+B)" : "展开左侧目录 (Ctrl+B)"}
            aria-label={leftBarOpen ? "收起左侧目录" : "展开左侧目录"}
            className={`absolute top-1/2 left-0 z-30 flex h-11 w-3 -translate-y-1/2 items-center justify-center rounded-r border border-l-0 border-[var(--border-subtle)] bg-[var(--bg-chrome)]/75 text-[var(--text-muted)] backdrop-blur-sm transition hover:w-3.5 hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] ${
              lightsOut ? "opacity-15 hover:opacity-100" : "opacity-45 hover:opacity-100"
            }`}
          >
            <svg viewBox="0 0 6 8" className="h-2 w-1.5" aria-hidden="true">
              {leftBarOpen ? (
                <polygon points="5,0 5,8 1,4" fill="currentColor" />
              ) : (
                <polygon points="1,0 1,8 5,4" fill="currentColor" />
              )}
            </svg>
          </button>
        )}
        {negSampling && !immersive && (
          <div className="pointer-events-none absolute top-3 left-1/2 z-40 -translate-x-1/2 whitespace-nowrap rounded-full border border-[#E8A849]/60 bg-black/85 px-4 py-1.5 text-[12px] font-medium text-[#F5D08A] shadow-xl backdrop-blur-md">
            吸管采样模式：已临时还原原始负片，请点击底片边缘橙色片基（Esc 取消）
          </div>
        )}
        {!immersive && selectedIds.size > 0 && (
          <div className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 px-3 py-1.5 text-[12px] shadow-2xl backdrop-blur-xl">
            <span className="tabular-nums font-medium text-[#0A84FF]">
              已选 {selectedIds.size} 张
            </span>
            <div className="mx-1 h-3.5 w-px bg-[var(--border-subtle)]" />
            <button
              type="button"
              onClick={() => {
                const targets = photos.filter((p) => selectedIds.has(p.id));
                applyBatchPhotoPatch(
                  targets,
                  () => ({ pickStatus: "picked" }),
                  `✓ 已批量标精选（${targets.length} 张）`
                );
              }}
              className="rounded-full px-2.5 py-0.5 text-[#22A346] transition hover:bg-[#34C759]/15"
            >
              精选
            </button>
            <button
              type="button"
              onClick={() => {
                const targets = photos.filter((p) => selectedIds.has(p.id));
                applyBatchPhotoPatch(
                  targets,
                  () => ({ pickStatus: "rejected" }),
                  `✕ 已批量标未选（${targets.length} 张）`
                );
              }}
              className="rounded-full px-2.5 py-0.5 text-[#E5484D] transition hover:bg-[#E5484D]/15"
            >
              未选
            </button>
            <button
              type="button"
              onClick={() => setCollectionPickerIds(Array.from(selectedIds))}
              className="rounded-full px-2.5 py-0.5 text-[#E8A849] transition hover:bg-[var(--hover-bg)]"
            >
              放入收藏集
            </button>
            <button
              type="button"
              onClick={() => setShowExport(true)}
              className="rounded-full px-2.5 py-0.5 text-[var(--text-primary)] transition hover:bg-[var(--hover-bg)]"
            >
              导出所选
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(filteredPhotos.map((p) => p.id)))}
              className="rounded-full px-2.5 py-0.5 text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              全选
            </button>
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className="rounded-full px-2.5 py-0.5 text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              清空
            </button>
          </div>
        )}

        {!immersive && !gridMode && !editOpen && filteredPhotos.length > 0 && (
          <div
            className={`absolute top-3 right-3 z-30 flex items-center gap-0.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 px-1 py-0.5 shadow-md backdrop-blur-md transition-opacity duration-200 ${
              lightsOut ? "opacity-20 hover:opacity-100" : "opacity-75 hover:opacity-100"
            }`}
          >
            <button
              type="button"
              onClick={() => setSlideshowOpen(true)}
              title="幻灯机放映 (S)"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <Play className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
            <button
              type="button"
              onClick={() => setLightsOut((v) => !v)}
              title={lightsOut ? "退出聚焦视图 (O)" : "聚焦视图 (O)"}
              className={`flex h-7 w-7 items-center justify-center rounded-full transition hover:bg-[var(--hover-bg)] ${
                lightsOut
                  ? "bg-[var(--active-bg)] text-[#E8A849]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Moon className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
            <button
              type="button"
              onClick={() => {
                setGridMode(false);
                setLightsOut(false);
                setImmersive(true);
              }}
              title="全屏看图 (F)"
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <Maximize2 className="h-3.5 w-3.5" strokeWidth={1.7} />
            </button>
          </div>
        )}

        {immersive && (
          <div className="absolute top-4 right-4 z-30 flex items-center gap-2">
            {activePhoto && (
              <span className="rounded-full bg-black/65 px-3 py-1 tabular-nums text-[12px] text-[var(--text-primary)] backdrop-blur-md">
                {activeIndex + 1} / {filteredPhotos.length} ·{" "}
                {activePhoto.pickStatus === "picked"
                  ? "精选"
                  : activePhoto.pickStatus === "rejected"
                  ? "未选"
                  : "待选"}
              </span>
            )}
            <button
              onClick={() => setImmersive(false)}
              className="flex h-8 items-center gap-1.5 rounded-full bg-black/65 px-3 text-[12px] text-[#F5F5F7] backdrop-blur-md hover:bg-black/85"
            >
              <Minimize2 className="h-3.5 w-3.5" />
              退出全屏 (右键 / Esc)
            </button>
          </div>
        )}

        {loading ? (
          <div className="text-[13px] text-[var(--text-muted)]">正在加载项目照片...</div>
        ) : filteredPhotos.length === 0 ? (
          <div className="flex flex-col items-center gap-3 text-center">
            <p className="text-[14px] text-[var(--text-secondary)]">
              {photos.length === 0 ? "本项目尚未添加照片文件夹" : "当前筛选条件下没有照片"}
            </p>
            {photos.length === 0 && !collection && !isTemp ? (
              <button
                onClick={handleAppendFolders}
                disabled={addingFolders}
                className="flex items-center gap-1.5 rounded-full bg-[#0A84FF] px-5 py-2 text-[12.5px] font-medium text-white transition hover:bg-[#0A84FF]/90 disabled:opacity-45"
              >
                <FolderPlus className="h-4 w-4" />
                {addingFolders ? "正在导入文件夹..." : "添加照片文件夹到本项目"}
              </button>
            ) : (
              <button
                onClick={() => {
                  setFilter("all");
                  setMinRating(0);
                  setFolderFilter(null);
                }}
                className="rounded-full bg-white/[0.08] px-4 py-1.5 text-[12px] text-[var(--text-primary)] hover:bg-[var(--active-bg)]"
              >
                查看全部 {photos.length} 张
              </button>
            )}
          </div>
        ) : gridMode ? (
          <ContactSheet
            roll={roll}
            photos={filteredPhotos}
            activeId={activePhoto?.id ?? null}
            selectedIds={selectedIds}
            onSelect={handleFilmstripSelect}
            onOpenSingle={(p) => {
              setActiveId(p.id);
              setGridMode(false);
            }}
            onToggleCheck={handleFilmstripToggleCheck}
            onQuickPick={(p, status) => applyPhotoPatch(p, { pickStatus: status })}
            onExportSheet={() => setShowContactExport(true)}
            onSelectAll={handleSelectAll}
            onClearSelection={handleClearSelection}
            onInvertSelection={handleInvertSelection}
          />
        ) : compareMode && comparePhotos.length >= 2 ? (
          <div
            onWheel={handleLoupeWheel}
            style={compareLoupe.active ? { cursor: "none" } : undefined}
            className="relative flex h-full w-full flex-col gap-2"
          >
            <div className="flex shrink-0 items-center justify-between pr-28 pl-1 text-[12px] text-[var(--text-secondary)]">
              <span>并排对比 {comparePhotos.length} 张 · 长按左键同步放大检视合焦（滚轮调倍率） · Esc 退出对比</span>
              <span className="font-mono text-[#E8A849]/90">
                {compareLoupe.active ? `同步放大 ${loupeZoom.toFixed(1)}×` : "按住左键同步放大"}
              </span>
            </div>
            <div
              className={`grid flex-1 gap-3 overflow-hidden ${
                comparePhotos.length <= 2 ? "grid-cols-2" : "grid-cols-2 grid-rows-2"
              }`}
            >
              {comparePhotos.map((p) => {
                const src = p.previewPath
                  ? convertFileSrc(p.previewPath)
                  : p.thumbPath
                  ? convertFileSrc(p.thumbPath)
                  : null;
                const isSelected = p.id === activePhoto?.id;
                const loupeSize = comparePhotos.length <= 2 ? 236 : 176;
                const cmpClipId = `flimini-bridge-cmp-clip-${p.id}`;
                const cmpOuterPath =
                  "M 42,4 Q 142,-1 242,4 C 266,5 279,18 280,42 Q 285,142 280,242 C 279,266 266,279 242,280 Q 142,285 42,280 C 18,279 5,266 4,242 Q -1,142 4,42 C 5,18 18,5 42,4 Z";
                const cmpInnerPath =
                  "M 44,11 Q 142,6 240,11 C 261,12 272,23 273,44 Q 278,142 273,240 C 272,261 261,272 240,273 Q 142,278 44,273 C 23,272 12,261 11,240 Q 6,142 11,44 C 12,23 23,12 44,11 Z";
                const cmpPad = 8;
                const cmpLeft = Math.max(
                  cmpPad,
                  Math.min(
                    Math.max(cmpPad, compareLoupe.cardW - loupeSize - cmpPad),
                    compareLoupe.nx * compareLoupe.cardW - loupeSize / 2
                  )
                );
                const cmpTop = Math.max(
                  cmpPad,
                  Math.min(
                    Math.max(cmpPad, compareLoupe.cardH - loupeSize - cmpPad),
                    compareLoupe.ny * compareLoupe.cardH - loupeSize / 2
                  )
                );

                const startCompareLoupe = (e: React.PointerEvent<HTMLDivElement>) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  if (rect.width <= 0 || rect.height <= 0) return;
                  compareCardRectRef.current = rect;
                  const clampedX = Math.min(rect.right, Math.max(rect.left, e.clientX));
                  const clampedY = Math.min(rect.bottom, Math.max(rect.top, e.clientY));
                  const nx = (clampedX - rect.left) / rect.width;
                  const ny = (clampedY - rect.top) / rect.height;
                  setCompareLoupe({ active: true, nx, ny, cardW: rect.width, cardH: rect.height });
                };

                const pEdit = parsePhotoEdit(p.editJson);
                const pUsingRenderedThumb =
                  !p.previewPath && Boolean(src && src.includes("rendered_thumb"));
                const pGraded = hasColorEdits(pEdit) && !pUsingRenderedThumb;
                const pFilterId = `flimini-grade-cmp-${p.id}`;
                const pFlipX = pEdit.flipH ? -1 : 1;
                const pFlipY = pEdit.flipV ? -1 : 1;
                const pTransform = `rotate(${p.rotation}deg) scale(${pFlipX}, ${pFlipY})`;

                return (
                  <div
                    key={p.id}
                    onClick={() => setActiveId(p.id)}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      if ((e.target as HTMLElement).closest("button")) return;
                      e.preventDefault();
                      setActiveId(p.id);
                      startCompareLoupe(e);
                    }}
                    className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border bg-[var(--bg-chrome)] p-3 transition ${
                      isSelected
                        ? "border-[#0A84FF] ring-2 ring-[#0A84FF]/35"
                        : "border-[var(--border-subtle)]"
                    }`}
                  >
                    {pGraded && <ColorGradeFilter id={pFilterId} edit={pEdit} />}
                    {src ? (
                      <img
                        src={src}
                        alt={p.fileName}
                        draggable={false}
                        style={{
                          transform: pTransform,
                          filter: pGraded ? `url(#${pFilterId})` : undefined,
                        }}
                        className={`max-h-full max-w-full object-contain transition-[filter,transform] duration-150 ${
                          compareLoupe.active ? "brightness-[0.52]" : ""
                        }`}
                      />
                    ) : (
                      <span className="text-[12px] text-[#636366]">预览生成中...</span>
                    )}

                    {compareLoupe.active && src && (
                      <div
                        style={{
                          left: 0,
                          top: 0,
                          width: loupeSize,
                          height: loupeSize,
                          transform: `translate3d(${cmpLeft}px, ${cmpTop}px, 0)`,
                          willChange: "transform",
                        }}
                        className="pointer-events-none absolute z-20"
                      >
                        <svg
                          width={loupeSize}
                          height={loupeSize}
                          viewBox="0 0 284 284"
                          className="pointer-events-none absolute inset-0"
                          aria-hidden="true"
                        >
                          <defs>
                            <clipPath id={cmpClipId} clipPathUnits="objectBoundingBox">
                              <path
                                d={cmpInnerPath}
                                transform="scale(0.00352112676, 0.00352112676)"
                              />
                            </clipPath>
                          </defs>
                          <path d={cmpOuterPath} fill="rgba(0,0,0,0.32)" transform="translate(0, 5)" />
                          <path d={cmpOuterPath} fill="#08080A" />
                        </svg>

                        <div
                          style={{
                            clipPath: `url(#${cmpClipId})`,
                            WebkitClipPath: `url(#${cmpClipId})`,
                          }}
                          className="absolute inset-0 overflow-hidden bg-[#0A0A0C]"
                        >
                          {(() => {
                            const cmpHalf = loupeSize / 2;
                            const cmpW = Math.max(120, compareLoupe.cardW - 24);
                            const cmpH = Math.max(120, compareLoupe.cardH - 24);
                            const cmpShiftX = -(compareLoupe.nx - 0.5) * cmpW * loupeZoom;
                            const cmpShiftY = -(compareLoupe.ny - 0.5) * cmpH * loupeZoom;
                            const cmpQuarter = p.rotation % 180 !== 0;
                            const imgW = (cmpQuarter ? cmpH : cmpW) * loupeZoom;
                            const imgH = (cmpQuarter ? cmpW : cmpH) * loupeZoom;
                            return (
                              <div
                                style={{
                                  position: "absolute",
                                  left: cmpHalf,
                                  top: cmpHalf,
                                  transform: `translate3d(${cmpShiftX}px, ${cmpShiftY}px, 0)`,
                                }}
                              >
                                <img
                                  src={src}
                                  alt=""
                                  draggable={false}
                                  style={{
                                    width: imgW,
                                    height: imgH,
                                    maxWidth: "none",
                                    maxHeight: "none",
                                    objectFit: "contain",
                                    transform: `translate(-50%, -50%) ${pTransform}`,
                                    filter: pGraded ? `url(#${pFilterId})` : undefined,
                                  }}
                                />
                              </div>
                            );
                          })()}
                          <div
                            style={{
                              background:
                                "radial-gradient(ellipse 72% 72% at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.22) 86%, rgba(0,0,0,0.48) 100%)",
                            }}
                            className="pointer-events-none absolute inset-0"
                          />
                        </div>

                        <svg
                          width={loupeSize}
                          height={loupeSize}
                          viewBox="0 0 284 284"
                          className="pointer-events-none absolute inset-0"
                          aria-hidden="true"
                        >
                          <path d={cmpInnerPath} fill="none" stroke="rgba(0,0,0,0.1)" strokeWidth="18" />
                          <path d={cmpInnerPath} fill="none" stroke="rgba(0,0,0,0.16)" strokeWidth="9" />
                          <path d={cmpInnerPath} fill="none" stroke="rgba(0,0,0,0.38)" strokeWidth="2.5" />
                        </svg>

                        <span className="pointer-events-none absolute right-3.5 bottom-3.5 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[9.5px] leading-none text-white/80">
                          {loupeZoom.toFixed(1)}×
                        </span>
                      </div>
                    )}

                    <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 tabular-nums text-[11px] backdrop-blur-md">
                      <span>{String(p.frameIndex).padStart(2, "0")}</span>
                      {p.pickStatus === "picked" && (
                        <span className="text-[#30D158]">· 精选</span>
                      )}
                      {p.pickStatus === "rejected" && (
                        <span className="text-[#FF453A]">· 未选</span>
                      )}
                      {p.rating > 0 && (
                        <span className="text-[#E8A849]">· ★{p.rating}</span>
                      )}
                    </div>
                    {comparePhotos.length > 1 && (
                      <button
                        type="button"
                        title="仅移出本次对比（不修改照片标记）"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCompareIds((prev) => prev.filter((id) => id !== p.id));
                        }}
                        className="absolute top-3 right-3 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-[var(--text-secondary)] backdrop-blur-md transition hover:bg-[#FF453A] hover:text-[var(--text-primary)]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <div className="absolute right-3 bottom-3 flex items-center gap-1.5">
                      <button
                        title={p.pickStatus === "picked" ? "取消精选标记" : "标记为精选（P）"}
                        onClick={(e) => {
                          e.stopPropagation();
                          applyPhotoPatch(p, {
                            pickStatus: p.pickStatus === "picked" ? "unflagged" : "picked",
                          });
                        }}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition ${
                          p.pickStatus === "picked"
                            ? "bg-[#30D158] text-black"
                            : "bg-black/70 text-[var(--text-primary)] hover:bg-[#30D158]/80 hover:text-black"
                        }`}
                      >
                        精选
                      </button>
                      <button
                        title={p.pickStatus === "rejected" ? "取消未选标记" : "标记为未选（X）"}
                        onClick={(e) => {
                          e.stopPropagation();
                          applyPhotoPatch(p, {
                            pickStatus: p.pickStatus === "rejected" ? "unflagged" : "rejected",
                          });
                        }}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur-md transition ${
                          p.pickStatus === "rejected"
                            ? "bg-[#FF453A] text-white"
                            : "bg-black/70 text-[var(--text-primary)] hover:bg-[#FF453A]/80"
                        }`}
                      >
                        未选
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : activePhoto ? (
          <div
            onWheel={handleLoupeWheel}
            className="relative flex h-full w-full items-center justify-center"
          >
            <ColorGradeFilter id="flimini-grade-main" edit={activeEdit} />
            {activeSrc ? (
              (() => {
                const aspect = imgBox.w > 0 && imgBox.h > 0 ? imgBox.w / imgBox.h : 1.5;
                const sScale = computeStraightenScale(activeEdit.straighten, aspect);
                const flipX = activeEdit.flipH ? -1 : 1;
                const flipY = activeEdit.flipV ? -1 : 1;
                const inGeometryEdit = editOpen && editTab === "geometry";
                const hasCrop =
                  activeEdit.cropX > 0.001 ||
                  activeEdit.cropY > 0.001 ||
                  activeEdit.cropW < 0.999 ||
                  activeEdit.cropH < 0.999;
                const clipInset =
                  !inGeometryEdit && hasCrop
                    ? `inset(${activeEdit.cropY * 100}% ${(1 - activeEdit.cropX - activeEdit.cropW) * 100}% ${(1 - activeEdit.cropY - activeEdit.cropH) * 100}% ${activeEdit.cropX * 100}%)`
                    : undefined;
                const usingRenderedThumbFallback =
                  !activePhoto.previewPath && Boolean(activeSrc && activeSrc.includes("rendered_thumb"));
                const colorFilterUrl =
                  hasColorEdits(activeEdit) && !usingRenderedThumbFallback
                    ? "url(#flimini-grade-main)"
                    : undefined;

                if (splitCompare === "side") {
                  return (
                    <div className="relative flex h-full w-full flex-col items-center justify-center gap-3">
                      <div className="flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-chrome)]/90 p-1 text-[11.5px] shadow-lg backdrop-blur-md">
                        <button
                          type="button"
                          onClick={() => setSplitCompare("curtain")}
                          className="rounded-full px-3 py-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          滑动对比
                        </button>
                        <button
                          type="button"
                          onClick={() => setSplitCompare("side")}
                          className="rounded-full bg-[#0A84FF] px-3 py-1 font-medium text-white"
                        >
                          左右对比
                        </button>
                        <button
                          type="button"
                          onClick={() => setSplitCompare("off")}
                          className="rounded-full px-2.5 py-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          退出 Y
                        </button>
                      </div>
                      <div className="grid h-full w-full flex-1 grid-cols-2 gap-3 overflow-hidden">
                        <div className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/40">
                          <div className="flex shrink-0 items-center border-b border-[var(--border-subtle)] px-3 py-2">
                            <span className="rounded-md bg-black/65 px-2.5 py-[3px] font-sans text-[11px] leading-tight font-medium tracking-wide text-white/90">
                              原片 · BEFORE
                            </span>
                          </div>
                          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
                            <img
                              src={activeSrc}
                              alt=""
                              draggable={false}
                              style={{ transform: `rotate(${activePhoto.rotation}deg)` }}
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        </div>
                        <div className="flex flex-col overflow-hidden rounded-xl border border-[#0A84FF]/35 bg-[var(--bg-surface)]/40">
                          <div className="flex shrink-0 items-center border-b border-[var(--border-subtle)] px-3 py-2">
                            <span className="rounded-md bg-[#0A84FF]/90 px-2.5 py-[3px] font-sans text-[11px] leading-tight font-medium tracking-wide text-white">
                              调整后 · AFTER
                            </span>
                          </div>
                          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden p-4">
                            <img
                              src={activeSrc}
                              alt=""
                              draggable={false}
                              style={{
                                transform: `rotate(${activePhoto.rotation + activeEdit.straighten}deg) scale(${sScale * flipX}, ${sScale * flipY})`,
                                clipPath: clipInset,
                                filter: colorFilterUrl,
                              }}
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="relative flex h-full w-full items-center justify-center">
                    {splitCompare === "curtain" && (
                      <div className="absolute top-1 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-chrome)]/90 p-1 text-[11px] shadow-lg backdrop-blur-md">
                        <button
                          type="button"
                          onClick={() => setSplitCompare("curtain")}
                          className="rounded-full bg-[#0A84FF] px-2.5 py-0.5 font-medium text-white"
                        >
                          滑动对比
                        </button>
                        <button
                          type="button"
                          onClick={() => setSplitCompare("side")}
                          className="rounded-full px-2.5 py-0.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          左右对比
                        </button>
                        <button
                          type="button"
                          onClick={() => setSplitCompare("off")}
                          className="rounded-full px-2 py-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          退出 Y
                        </button>
                      </div>
                    )}
                    <div
                      ref={frameRef}
                      onPointerDown={handleImagePointerDown}
                      onPointerMove={(e) => {
                        if (draggingSplitRef.current && frameRef.current) {
                          const rect = frameRef.current.getBoundingClientRect();
                          if (rect.width > 0) {
                            const r = (e.clientX - rect.left) / rect.width;
                            setSplitRatio(Math.min(0.95, Math.max(0.05, r)));
                          }
                          return;
                        }
                        handleImagePointerMove(e);
                      }}
                      onPointerUp={() => {
                        draggingSplitRef.current = false;
                      }}
                      onPointerLeave={() => {
                        draggingSplitRef.current = false;
                        if (!mouseLoupeHeld) setLoupePos((p) => ({ ...p, visible: false }));
                      }}
                      style={{
                        width: imgBox.w || undefined,
                        height: imgBox.h || undefined,
                        transform:
                          stageZoom !== 1 || stagePan.x !== 0 || stagePan.y !== 0
                            ? `translate3d(${stagePan.x}px, ${stagePan.y}px, 0) scale(${stageZoom})`
                            : undefined,
                        transformOrigin: "center center",
                        clipPath: showBefore || splitCompare === "curtain" ? undefined : clipInset,
                        cursor: isPanning
                          ? "grabbing"
                          : spaceHeld
                          ? "grab"
                          : negSampling
                          ? EYEDROPPER_CURSOR
                          : splitCompare === "curtain"
                          ? "ew-resize"
                          : inGeometryEdit
                          ? "default"
                          : loupeActive
                          ? "none"
                          : "default",
                      }}
                      className={`relative overflow-hidden rounded-sm shadow-2xl transition-[filter] duration-150 ${
                        !inGeometryEdit && loupeActive ? "brightness-[0.55]" : ""
                      }`}
                    >
                      <GradedImage
                        src={activeSrc}
                        edit={activeEdit}
                        filterId="flimini-grade-main"
                        bypass={showBefore || negSampling || usingRenderedThumbFallback}
                        preferGpu
                        alt={activePhoto.fileName}
                        onImageReady={(w, h) => setNaturalSize({ w, h })}
                        onGpuStatusChange={setGpuMode}
                        style={{
                          position: "absolute",
                          left: "50%",
                          top: "50%",
                          width: imgBox.unrotW || "100%",
                          height: imgBox.unrotH || "100%",
                          maxWidth: "none",
                          maxHeight: "none",
                          transform: showBefore
                            ? `translate(-50%, -50%) rotate(${activePhoto.rotation}deg)`
                            : `translate(-50%, -50%) rotate(${activePhoto.rotation + activeEdit.straighten}deg) scale(${sScale * flipX}, ${sScale * flipY})`,
                        }}
                        className={`object-fill transition-opacity duration-150 ${
                          activePhoto.pickStatus === "rejected" ? "opacity-45" : "opacity-100"
                        }`}
                      />
                      {splitCompare === "curtain" && (
                        <>
                          <div
                            style={{
                              position: "absolute",
                              inset: 0,
                              clipPath: `inset(0 ${(1 - splitRatio) * 100}% 0 0)`,
                            }}
                            className="pointer-events-none"
                          >
                            <img
                              src={activeSrc}
                              alt=""
                              draggable={false}
                              style={{
                                position: "absolute",
                                left: "50%",
                                top: "50%",
                                width: imgBox.unrotW || "100%",
                                height: imgBox.unrotH || "100%",
                                maxWidth: "none",
                                maxHeight: "none",
                                transform: `translate(-50%, -50%) rotate(${activePhoto.rotation}deg)`,
                              }}
                              className="object-fill"
                            />
                          </div>
                          <div
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              draggingSplitRef.current = true;
                              (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                            }}
                            onPointerUp={(e) => {
                              e.stopPropagation();
                              draggingSplitRef.current = false;
                            }}
                            style={{ left: `${splitRatio * 100}%` }}
                            className="absolute top-0 bottom-0 z-20 w-5 -translate-x-1/2 cursor-ew-resize"
                          >
                            <div className="mx-auto h-full w-[1.5px] bg-white/90 shadow-[0_0_8px_rgba(0,0,0,0.85)]" />
                            <div className="absolute top-1/2 left-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/80 bg-black/70 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md">
                              ↔
                            </div>
                          </div>
                          <div className="pointer-events-none absolute top-3 left-3 z-10 rounded-md bg-black/75 px-2.5 py-[3px] font-sans text-[11px] leading-tight font-medium tracking-wide text-white/90 backdrop-blur-sm">
                            原片 · BEFORE
                          </div>
                          <div className="pointer-events-none absolute top-3 right-3 z-10 rounded-md bg-[#0A84FF]/90 px-2.5 py-[3px] font-sans text-[11px] leading-tight font-medium tracking-wide text-white backdrop-blur-sm">
                            调整后 · AFTER
                          </div>
                        </>
                      )}
                      {showBefore && splitCompare === "off" && (
                        <div className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/75 px-2.5 py-1 font-sans text-[11px] leading-tight font-medium tracking-wide text-white/90 backdrop-blur-md">
                          原片 · BEFORE
                        </div>
                      )}
                      {inGeometryEdit && splitCompare === "off" && imgBox.w > 0 && imgBox.h > 0 && (
                        <CropOverlay
                          edit={activeEdit}
                          boxWidth={imgBox.w}
                          boxHeight={imgBox.h}
                          onChange={(next) => setDraftEdit(next)}
                          onCommit={(next) => commitPhotoEdit(activePhoto, next)}
                        />
                      )}
                    </div>
                  </div>
                );
              })()
            ) : activePhoto && previewErrors[activePhoto.id] ? (
              <div className="mx-auto flex max-w-md flex-col items-center gap-2 px-6 text-center">
                <div className="text-[13px] font-medium text-[var(--text-primary)]">
                  无法生成此照片的预览
                </div>
                <div className="break-all text-[11.5px] leading-relaxed text-[var(--text-muted)]">
                  {activePhoto.fileName} · {previewErrors[activePhoto.id]}
                </div>
                <button
                  type="button"
                  onClick={() => retryPreview(activePhoto.id)}
                  className="mt-1 rounded-full border border-white/[0.16] bg-[var(--hover-bg)] px-3.5 py-1 text-[12px] text-[var(--text-primary)] transition hover:bg-white/[0.1]"
                >
                  重试
                </button>
              </div>
            ) : (
              <div className="text-[13px] text-[var(--text-muted)]">正在高速解码原片预览...</div>
            )}

            {loupeActive && loupePos.visible && activeSrc && loupePos.imgW > 0 && (() => {
              const size = 284;
              const half = size / 2;
              const isQuarterTurn = activePhoto.rotation % 180 !== 0;
              const rect = loupeFrameRectRef.current;
              const rectW = rect && rect.width > 0 ? rect.width : loupePos.imgW;
              const rectH = rect && rect.height > 0 ? rect.height : loupePos.imgH;
              const baseW = imgBox.w || rectW;
              const baseH = imgBox.h || rectH;
              const effectiveZoom = Math.max(loupeZoom, stageZoom * 1.5);
              loupeMetricsRef.current = { baseW, baseH, effectiveZoom };
              const unrotW = isQuarterTurn ? baseH : baseW;
              const unrotH = isQuarterTurn ? baseW : baseH;

              const rawCx = loupeClientRef.current.x || loupePos.clientX;
              const rawCy = loupeClientRef.current.y || loupePos.clientY;
              const clientX = rect ? Math.min(rect.right, Math.max(rect.left, rawCx)) : rawCx;
              const clientY = rect ? Math.min(rect.bottom, Math.max(rect.top, rawCy)) : rawCy;
              const relX = rect ? clientX - rect.left : loupePos.relX;
              const relY = rect ? clientY - rect.top : loupePos.relY;
              const nx = relX / Math.max(1, rectW);
              const ny = relY / Math.max(1, rectH);
              const shiftX = -(nx - 0.5) * baseW * effectiveZoom;
              const shiftY = -(ny - 0.5) * baseH * effectiveZoom;

              const margin = 10;
              const topSafe = 50;
              const vw = window.innerWidth;
              const vh = window.innerHeight;
              const flipX = clientX + size + margin > vw && clientX - size >= margin;
              const flipY = clientY + size + margin > vh && clientY - size >= topSafe;
              loupeFlipRef.current = { x: flipX, y: flipY };

              const rawLeft = flipX ? clientX - size : clientX;
              const rawTop = flipY ? clientY - size : clientY;
              const left = Math.min(vw - size - margin, Math.max(margin, rawLeft));
              const top = Math.min(vh - size - margin, Math.max(topSafe, rawTop));

              const outerPath =
                "M 1,1 C 14,5 28,5 46,4 Q 142,-1 246,5 C 266,6 277,12 279,28 Q 285,142 279,256 C 277,272 269,278 252,279 Q 142,285 32,279 C 16,278 7,270 5,252 Q -1,142 4,46 C 5,28 5,14 1,1 Z";
              const innerPath =
                "M 42,10 Q 142,5 242,10 C 262,11 273,22 274,42 Q 279,142 274,242 C 273,262 262,273 242,274 Q 142,279 42,274 C 22,273 11,262 10,242 Q 5,142 10,42 C 11,22 22,11 42,10 Z";

              return (
                <div
                  ref={loupeRootRef}
                  style={{
                    left: 0,
                    top: 0,
                    width: size,
                    height: size,
                    transform: `translate3d(${left}px, ${top}px, 0)`,
                    willChange: "transform",
                  }}
                  className="pointer-events-none fixed z-40"
                >
                  <svg
                    ref={loupeFrameSvgRef}
                    width={size}
                    height={size}
                    viewBox={`0 0 ${size} ${size}`}
                    style={{
                      transform: `scale(${flipX ? -1 : 1}, ${flipY ? -1 : 1})`,
                      willChange: "transform",
                    }}
                    className="pointer-events-none absolute inset-0"
                    aria-hidden="true"
                  >
                    <defs>
                      <clipPath id="flimini-bridge-loupe-clip">
                        <path d={innerPath} />
                      </clipPath>
                    </defs>
                    <path d={outerPath} fill="rgba(0,0,0,0.28)" transform="translate(0, 5)" />
                    <path d={outerPath} fill="#08080A" />
                  </svg>

                  <div
                    style={{
                      clipPath: "url(#flimini-bridge-loupe-clip)",
                      WebkitClipPath: "url(#flimini-bridge-loupe-clip)",
                    }}
                    className="absolute inset-0 overflow-hidden bg-[#0A0A0C]"
                  >
                    <div
                      ref={loupeImgWrapRef}
                      style={{
                        position: "absolute",
                        left: half,
                        top: half,
                        transform: `translate3d(${shiftX}px, ${shiftY}px, 0)`,
                        willChange: "transform",
                      }}
                    >
                      <img
                        src={activeSrc}
                        alt=""
                        draggable={false}
                        style={{
                          width: unrotW * effectiveZoom,
                          height: unrotH * effectiveZoom,
                          maxWidth: "none",
                          maxHeight: "none",
                          transform: `translate(-50%, -50%) rotate(${activePhoto.rotation}deg) scale(${showBefore || negSampling ? 1 : activeEdit.flipH ? -1 : 1}, ${showBefore || negSampling ? 1 : activeEdit.flipV ? -1 : 1})`,
                          filter:
                            !showBefore && !negSampling && hasColorEdits(activeEdit)
                              ? "url(#flimini-grade-main)"
                              : undefined,
                        }}
                      />
                    </div>

                    <div
                      style={{
                        background:
                          "radial-gradient(ellipse 72% 72% at 50% 50%, rgba(0,0,0,0) 62%, rgba(0,0,0,0.22) 86%, rgba(0,0,0,0.48) 100%)",
                      }}
                      className="pointer-events-none absolute inset-0"
                    />
                  </div>

                  <svg
                    width={size}
                    height={size}
                    viewBox={`0 0 ${size} ${size}`}
                    className="pointer-events-none absolute inset-0"
                    aria-hidden="true"
                  >
                    <g clipPath="url(#flimini-bridge-loupe-clip)">
                      <path d={innerPath} fill="none" stroke="rgba(0,0,0,0.08)" strokeWidth="22" />
                      <path d={innerPath} fill="none" stroke="rgba(0,0,0,0.12)" strokeWidth="14" />
                      <path d={innerPath} fill="none" stroke="rgba(0,0,0,0.18)" strokeWidth="7" />
                      <path d={innerPath} fill="none" stroke="rgba(0,0,0,0.38)" strokeWidth="2.5" />
                    </g>
                  </svg>

                  <span
                    ref={loupeBadgeRef}
                    style={{
                      top: flipY ? "14px" : "auto",
                      bottom: flipY ? "auto" : "14px",
                      left: flipX ? "14px" : "auto",
                      right: flipX ? "auto" : "14px",
                    }}
                    className="pointer-events-none absolute rounded bg-black/65 px-1.5 py-0.5 font-mono text-[9.5px] leading-none text-white/80"
                  >
                    {loupeZoom.toFixed(1)}×
                  </span>
                </div>
              );
            })()}

            {(stageZoom !== 1 || stagePan.x !== 0 || stagePan.y !== 0) &&
              splitCompare === "off" &&
              !(editOpen && editTab === "geometry") && (
                <button
                  type="button"
                  onClick={resetStageView}
                  title="点击复位为适应窗口 (Ctrl+0)"
                  className="absolute bottom-3 left-3 z-30 flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-chrome)]/90 px-2.5 py-1 font-mono text-[11px] tabular-nums text-[var(--text-primary)] shadow-lg backdrop-blur-md transition hover:bg-[var(--active-bg)]"
                >
                  <span>{Math.round(stageZoom * 100)}%</span>
                  <span className="text-[var(--text-muted)]">·</span>
                  <span className="font-sans text-[#0A84FF]">复位</span>
                </button>
              )}

          </div>
        ) : null}
      </main>

      {!immersive && editOpen && activePhoto && (
        <div
          className={`relative flex shrink-0 transition-opacity duration-300 ${
            lightsOut ? "opacity-10 hover:opacity-100" : "opacity-100"
          }`}
        >
          <div
            onPointerDown={startPanelResize(
              "x",
              editPanelWidth,
              264,
              440,
              true,
              setEditPanelWidth,
              "flimini.editPanelWidth"
            )}
            onDoubleClick={() => {
              setEditPanelWidth(288);
              try {
                localStorage.setItem("flimini.editPanelWidth", "288");
              } catch {}
            }}
            title="拖动调整编辑栏宽度（双击恢复默认）"
            className="group absolute top-0 bottom-0 -left-[2px] z-20 w-[5px] cursor-col-resize"
          >
            <div className="mx-auto h-full w-[2px] transition-colors group-hover:bg-[#0A84FF]/70" />
          </div>
          <EditPanel
            width={editPanelWidth}
          activePhoto={activePhoto}
          activeEdit={activeEdit}
          editTab={editTab}
          setEditTab={setEditTab}
          canUndo={Boolean(activePhoto && (editUndoMap[activePhoto.id]?.length ?? 0) > 0)}
          canRedo={Boolean(activePhoto && (editRedoMap[activePhoto.id]?.length ?? 0) > 0)}
          onUndo={handlePhotoEditUndo}
          onRedo={handlePhotoEditRedo}
          onClose={() => setEditOpen(false)}
          onDraftEdit={setDraftEdit}
          onCommitEdit={commitPhotoEdit}
          autoBusy={autoBusy}
          autoSession={autoSession}
          setAutoSession={setAutoSession}
          onAutoEnhance={handleAutoEnhance}
          interpolateAutoEdit={interpolateAutoEdit}
          syncNotice={syncNotice}
          negBusy={negBusy}
          negSampling={negSampling}
          setNegSampling={setNegSampling}
          onAnalyzeNegative={handleAnalyzeNegative}
          isCollectionView={Boolean(collection)}
          counts={{ all: counts.all, picked: counts.picked }}
          onSyncColorToRoll={handleSyncColorToRoll}
          orientBusy={orientBusy}
          orientProgress={orientProgress}
          hasPhotos={photos.length > 0}
          onAutoOrientRoll={handleAutoOrientRoll}
          imgBox={{ w: imgBox.w, h: imgBox.h }}
          onApplyAspectPreset={applyAspectPreset}
          onToggleCropOrientation={toggleCropOrientation}
        />
        </div>
      )}
      </div>

      {!immersive && activePhoto && (
        <div
          className={`grid h-9 shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-4 text-[11.5px] transition-opacity duration-300 ${
            lightsOut ? "opacity-10 hover:opacity-100" : "opacity-100"
          }`}
        >
          <div className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-[var(--text-muted)]">
            <button
              type="button"
              onClick={() => invoke("reveal_in_explorer", { path: activePhoto.filePath }).catch(() => {})}
              title={`在资源管理器中定位原片：${activePhoto.filePath}`}
              className="flex max-w-[160px] items-center gap-1 truncate rounded px-1 py-0.5 font-mono text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)] xl:max-w-[220px]"
            >
              <FolderOpen className="h-3 w-3 shrink-0 opacity-70" />
              <span className="truncate">{activePhoto.fileName}</span>
            </button>
            <span className="hidden shrink-0 xl:inline">·</span>
            <span className="hidden shrink-0 xl:inline">{activePhoto.fileExt}</span>
            <span className="hidden shrink-0 xl:inline">·</span>
            <span className="hidden shrink-0 whitespace-nowrap tabular-nums xl:inline">
              {formatBytes(activePhoto.fileSize)}
            </span>
          </div>

          <div className="flex shrink-0 items-center justify-center gap-1 whitespace-nowrap">
            <button
              title={activePhoto.pickStatus === "picked" ? "取消精选（P）" : "标记为精选（P）"}
              onClick={() => {
                const targets = getBatchTargets(activePhoto);
                const nextPick = activePhoto.pickStatus === "picked" ? "unflagged" : "picked";
                applyBatchPhotoPatch(
                  targets,
                  () => ({ pickStatus: nextPick }),
                  nextPick === "picked"
                    ? `✓ 已批量标精选（${targets.length} 张）`
                    : `已批量转为待选（${targets.length} 张）`
                );
              }}
              className={`flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition xl:px-2.5 ${
                activePhoto.pickStatus === "picked"
                  ? "bg-[#34C759]/20 text-[#22A346]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              }`}
            >
              <FlagPickIcon
                className="h-3.5 w-3.5 shrink-0"
                filled={activePhoto.pickStatus === "picked"}
              />
              精选
              <span className="hidden font-mono text-[11px] opacity-60 xl:inline">P</span>
            </button>
            <button
              title={activePhoto.pickStatus === "rejected" ? "取消未选（X）" : "标记为未选（X）"}
              onClick={() => {
                const targets = getBatchTargets(activePhoto);
                const nextPick = activePhoto.pickStatus === "rejected" ? "unflagged" : "rejected";
                applyBatchPhotoPatch(
                  targets,
                  () => ({ pickStatus: nextPick }),
                  nextPick === "rejected"
                    ? `✕ 已批量标未选（${targets.length} 张）`
                    : `已批量转为待选（${targets.length} 张）`
                );
              }}
              className={`flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium transition xl:px-2.5 ${
                activePhoto.pickStatus === "rejected"
                  ? "bg-[#E5484D]/20 text-[#E5484D]"
                  : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              }`}
            >
              <FlagRejectIcon
                className="h-3.5 w-3.5 shrink-0"
                filled={activePhoto.pickStatus === "rejected"}
              />
              未选
              <span className="hidden font-mono text-[11px] opacity-60 xl:inline">X</span>
            </button>

            <div className="mx-1 h-3.5 w-px shrink-0 bg-[var(--border-subtle)] xl:mx-1.5" />

            <div className="flex shrink-0 items-center gap-0.5">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  title={`打 ${star} 星（再点清除）`}
                  aria-label={`打 ${star} 星`}
                  onClick={() => {
                    const targets = getBatchTargets(activePhoto);
                    const nextRating = activePhoto.rating === star ? 0 : star;
                    applyBatchPhotoPatch(
                      targets,
                      () => ({ rating: nextRating }),
                      nextRating > 0
                        ? `已批量打 ${nextRating}★（${targets.length} 张）`
                        : `已批量清除星级（${targets.length} 张）`
                    );
                  }}
                  className="p-0.5 transition hover:scale-110"
                >
                  <Star
                    strokeWidth={1.5}
                    className={`h-3.5 w-3.5 ${
                      star <= activePhoto.rating
                        ? "fill-[#E8A849] text-[#E8A849]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="mx-1 h-3.5 w-px shrink-0 bg-[var(--border-subtle)] xl:mx-1.5" />

            <button
              onClick={() => {
                const targets = getBatchTargets(activePhoto);
                applyBatchPhotoPatch(
                  targets,
                  (p) => ({ rotation: p.rotation - 90 }),
                  `已批量逆时针旋转（${targets.length} 张）`
                );
              }}
              title="逆时针旋转 90° (L)"
              className="shrink-0 rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
            <button
              onClick={() => {
                const targets = getBatchTargets(activePhoto);
                applyBatchPhotoPatch(
                  targets,
                  (p) => ({ rotation: p.rotation + 90 }),
                  `已批量顺时针旋转（${targets.length} 张）`
                );
              }}
              title="顺时针旋转 90° (R)"
              className="shrink-0 rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <RotateCw className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>

            <div className="mx-1 h-3.5 w-px shrink-0 bg-[var(--border-subtle)] xl:mx-1.5" />

            <button
              type="button"
              title={
                selectedIds.size > 0
                  ? `将已勾选的 ${selectedIds.size} 张照片放入收藏集`
                  : "将当前照片放入收藏集（支持复制/移动到收藏集）"
              }
              onClick={() => {
                const ids =
                  selectedIds.size > 0 ? Array.from(selectedIds) : [activePhoto.id];
                setCollectionPickerIds(ids);
              }}
              className="flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[#E8A849]"
            >
              <FolderPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span className="hidden xl:inline">放入收藏集</span>
            </button>

            {collection && (
              <button
                type="button"
                title="从当前收藏集移出（原胶卷照片不受影响）"
                onClick={async () => {
                  const ids =
                    selectedIds.size > 0 ? Array.from(selectedIds) : [activePhoto.id];
                  await invoke("remove_photos_from_collection", {
                    collectionId: collection.id,
                    photoIds: ids,
                  });
                  setSelectedIds(new Set());
                  await loadPhotos(false);
                  onRollUpdated();
                  setOrientBanner({ message: `已从「${collection.name}」移出 ${ids.length} 张` });
                }}
                className="flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[#FF453A]"
              >
                <FolderMinus className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            )}

            <button
              type="button"
              title={
                autoAdvance
                  ? "自动前进已开启：打精选/未选/星级后自动跳到下一张"
                  : "开启自动前进：打精选/未选/星级后自动跳到下一张"
              }
              aria-pressed={autoAdvance}
              onClick={() => {
                setAutoAdvance((prev) => {
                  const next = !prev;
                  try {
                    localStorage.setItem("flimini.autoAdvance", next ? "1" : "0");
                  } catch {}
                  return next;
                });
              }}
              className={`flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium transition ${
                autoAdvance
                  ? "bg-[#0A84FF]/18 text-[#64B5FF]"
                  : "text-[var(--text-muted)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              }`}
            >
              <FastForward className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">自动前进</span>
            </button>
          </div>

          <div className="flex min-w-0 shrink-0 items-center justify-end gap-1.5 whitespace-nowrap text-[11px] text-[var(--text-muted)]">
            {gridMode ? (
              <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">
                双击任意帧进入单图 · G 退出印样
              </span>
            ) : (
              <>
                {!compareMode && (
                  <>
                    <button
                      type="button"
                      title="原图前后对比：滑动对比 / 左右对比（快捷键 Y）"
                      onClick={() => {
                        setCompareMode(false);
                        setSplitCompare((prev) => (prev === "off" ? "curtain" : "off"));
                      }}
                      className={`flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] transition ${
                        splitCompare !== "off"
                          ? "border-[#0A84FF]/60 bg-[#0A84FF]/18 text-[#64B5FF]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      <SplitSquareHorizontal className="h-3 w-3 shrink-0" />
                      <span className="hidden xl:inline">原图对比 Y</span>
                    </button>
                    {splitCompare === "off" && isPhotoEdited(activePhoto.rotation, activeEdit) && (
                      <button
                        type="button"
                        title="按住对比未编辑原片（快捷键 \）"
                        onPointerDown={() => setShowBefore(true)}
                        onPointerUp={() => setShowBefore(false)}
                        onPointerLeave={() => setShowBefore(false)}
                        className={`flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-[11px] transition ${
                          showBefore
                            ? "border-[#E8A849]/60 bg-[#E8A849]/15 text-[#E8A849]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        <Eye className="h-3 w-3 shrink-0" />
                        <span className="hidden xl:inline">原片 \</span>
                      </button>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {!immersive && !gridMode && bottomPanelOpen && (
        <div
          className={`relative transition-opacity duration-300 ${
            lightsOut ? "opacity-10 hover:opacity-100" : "opacity-100"
          }`}
        >
          <div
            onPointerDown={startPanelResize(
              "y",
              filmstripHeight,
              84,
              220,
              true,
              setFilmstripHeight,
              "flimini.filmstripHeight"
            )}
            onDoubleClick={() => {
              setFilmstripHeight(112);
              try {
                localStorage.setItem("flimini.filmstripHeight", "112");
              } catch {}
            }}
            title="上下拖动调整胶片带高度（双击恢复默认）"
            className="group absolute -top-[3px] right-0 left-0 z-20 h-[6px] cursor-row-resize"
          >
            <div className="my-[2px] h-[2px] w-full transition-colors group-hover:bg-[#0A84FF]/70" />
          </div>
          <Filmstrip
            photos={filteredPhotos}
            activeId={activePhoto?.id ?? null}
            activeIndex={activeIndex}
            selectedIds={selectedIds}
            compareMode={compareMode}
            compareIds={compareIds}
            height={filmstripHeight}
            onSelect={handleFilmstripSelect}
            onToggleCheck={handleFilmstripToggleCheck}
          />
        </div>
      )}

      {!immersive && (
        <footer
          className={`relative flex h-7 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11.5px] text-[var(--text-muted)] select-none transition-opacity duration-300 ${
            lightsOut ? "opacity-15 hover:opacity-100" : "opacity-100"
          }`}
        >
          {!gridMode && (
            <button
              type="button"
              onClick={() => setBottomPanelOpen((v) => !v)}
              title={bottomPanelOpen ? "收起底部胶片带 (Ctrl+J)" : "展开底部胶片带 (Ctrl+J)"}
              aria-label={bottomPanelOpen ? "收起底部胶片带" : "展开底部胶片带"}
              className="absolute top-1/2 left-1/2 flex h-5 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded text-[var(--text-muted)] opacity-60 transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)] hover:opacity-100"
            >
              <svg viewBox="0 0 8 6" className="h-1.5 w-2" aria-hidden="true">
                {bottomPanelOpen ? (
                  <polygon points="0,1 8,1 4,5" fill="currentColor" />
                ) : (
                  <polygon points="0,5 8,5 4,1" fill="currentColor" />
                )}
              </svg>
            </button>
          )}
          <div className="flex min-w-0 items-center gap-3">
            <span className="truncate font-medium text-[var(--text-secondary)]">
              {roll.title}
            </span>
            {roll.filmStock && <span className="hidden truncate sm:inline">{roll.filmStock}</span>}
            {cacheProgress && (
              <span className="tabular-nums text-[#E8A849]">
                生成预览 {cacheProgress.done}/{cacheProgress.total}
              </span>
            )}
            {orientProgress && (
              <span className="tabular-nums text-[#E8A849]">
                扶正 {orientProgress.done}/{orientProgress.total}
              </span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {hasColorEdits(activeEdit) && (
              <span
                title={
                  gpuMode === "webgl2"
                    ? "当前调色使用 WebGL2 GPU 着色器实时渲染"
                    : gpuMode === "webgl"
                    ? "当前调色使用 WebGL GPU 着色器实时渲染"
                    : "当前调色使用数学一致 SVG 滤镜渲染"
                }
                className="font-mono text-[11px] text-[#E8A849]/90 uppercase"
              >
                {gpuMode === "webgl2" ? "WebGL2 GPU" : gpuMode === "webgl" ? "WebGL GPU" : "SVG LUT"}
              </span>
            )}
            <span className="font-mono tabular-nums">放大镜 {loupeZoom.toFixed(1)}×</span>
            {onOpenPalette && (
              <button
                type="button"
                onClick={onOpenPalette}
                className="flex items-center gap-1 rounded px-1.5 py-0.2 transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              >
                <Command className="h-2.5 w-2.5" />
                <span>命令</span>
                <kbd className="font-mono text-[11px] opacity-75">Ctrl+K</kbd>
              </button>
            )}
          </div>
        </footer>
      )}

      {cullHud && (
        <div className="pointer-events-none fixed bottom-[172px] left-1/2 z-40 -translate-x-1/2">
          <div
            className={`rounded-full border px-4 py-1.5 text-[12.5px] font-semibold tracking-wide shadow-2xl backdrop-blur-xl ${
              cullHud.tone === "pick"
                ? "border-[#34C759]/45 bg-[#122618]/90 text-[#34C759]"
                : cullHud.tone === "reject"
                  ? "border-[#FF453A]/45 bg-[#2A1416]/90 text-[#FF6961]"
                  : cullHud.tone === "star"
                    ? "border-[#E8A849]/45 bg-[#261E10]/90 text-[#E8A849]"
                    : "border-white/15 bg-[#1C1C20]/90 text-[var(--text-primary)]"
            }`}
          >
            {cullHud.text}
          </div>
        </div>
      )}

      {cullDoneBanner && (
        <div className="fixed bottom-[164px] left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full border border-[#34C759]/40 bg-[#181C19]/95 px-4 py-2 text-[12px] text-[#F2F2F5] shadow-2xl backdrop-blur-xl">
          <span>
            本轮选片已完成：精选 <strong className="text-[#34C759]">{counts.picked}</strong> 张 · 未选{" "}
            <strong className="text-[#FF6961]">{counts.rejected}</strong> 张
          </span>
          {counts.picked > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilter("picked");
                setCullDoneBanner(false);
              }}
              className="rounded-full bg-white/[0.12] px-2.5 py-0.5 text-[11.5px] font-medium text-white transition hover:bg-white/[0.2]"
            >
              复查精选
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setCullDoneBanner(false);
              setShowQuickSort(true);
            }}
            className="rounded-full bg-[#E8A849]/20 px-2.5 py-0.5 text-[11.5px] font-medium text-[#E8A849] transition hover:bg-[#E8A849]/30"
          >
            快速分拣
          </button>
          <button
            type="button"
            onClick={() => {
              setCullDoneBanner(false);
              setShowExport(true);
            }}
            className="rounded-full bg-[#0A84FF] px-3 py-0.5 text-[11.5px] font-medium text-white transition hover:bg-[#0A84FF]/90"
          >
            批量导出
          </button>
          <button
            type="button"
            onClick={() => setCullDoneBanner(false)}
            className="rounded-full p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {orientBanner && (
        <div className="fixed bottom-[164px] left-1/2 z-40 flex max-w-[min(92vw,880px)] -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--border-strong)] bg-[var(--bg-chrome)]/95 px-4 py-2 text-[12px] text-[var(--text-primary)] shadow-2xl backdrop-blur-xl">
          <span className="truncate" title={orientBanner.message}>
            {orientBanner.message}
          </span>
          {orientBanner.undoItems && orientBanner.undoItems.length > 0 && (
            <button
              type="button"
              onClick={handleUndoAutoOrient}
              className="rounded-full bg-[#E8A849]/20 px-2.5 py-0.5 text-[11.5px] font-medium text-[#E8A849] transition hover:bg-[#E8A849]/30"
            >
              一键撤销
            </button>
          )}
          <button
            type="button"
            onClick={() => setOrientBanner(null)}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {collectionPickerIds && (
        <CollectionPickerModal
          photoIds={collectionPickerIds}
          sourceCollectionId={collection?.id ?? null}
          onClose={() => setCollectionPickerIds(null)}
          onCompleted={async (targetName, mode, count) => {
            if (collection && mode === "move") {
              setSelectedIds(new Set());
              await loadPhotos(false);
            }
            onRollUpdated();
            setOrientBanner({
              message:
                mode === "move"
                  ? `已将 ${count} 张照片移动到收藏集「${targetName}」`
                  : `已将 ${count} 张照片放入收藏集「${targetName}」`,
            });
          }}
        />
      )}

      {slideshowOpen && filteredPhotos.length > 0 && (
        <SlideshowOverlay
          photos={filteredPhotos}
          initialIndex={Math.max(0, activeIndex)}
          title={roll.title}
          onClose={() => setSlideshowOpen(false)}
          onPhotoResolved={(photoId, previewPath) => {
            setPhotos((prev) =>
              prev.map((item) => (item.id === photoId ? { ...item, previewPath } : item))
            );
          }}
        />
      )}

      {showContactExport && (
        <ContactSheetExportModal
          roll={roll}
          photos={selectedIds.size > 0 ? photos.filter((p) => selectedIds.has(p.id)) : filteredPhotos}
          libraryRoot={libraryRoot}
          onClose={() => setShowContactExport(false)}
        />
      )}

      {showPaperLayout && (
        <PaperLayoutModal
          roll={roll}
          photos={selectedIds.size > 0 ? photos.filter((p) => selectedIds.has(p.id)) : filteredPhotos}
          libraryRoot={libraryRoot}
          onClose={() => setShowPaperLayout(false)}
        />
      )}

      {showLightTable && (
        <LightTableModal
          roll={roll}
          photos={filteredPhotos}
          onClose={() => setShowLightTable(false)}
          onTogglePick={(photo) => {
            applyPhotoPatch(
              photo,
              { pickStatus: photo.pickStatus === "picked" ? "unflagged" : "picked" },
              true
            );
          }}
          onOpenSingle={(photo) => {
            setShowLightTable(false);
            setGridMode(false);
            setCompareMode(false);
            setSplitCompare("off");
            setActiveId(photo.id);
          }}
        />
      )}

      {showEditRoll && !collection && (
        <EditRollModal
          roll={roll}
          history={
            history ?? {
              filmStocks: roll.filmStock ? [roll.filmStock] : [],
              cameras: roll.camera ? [roll.camera] : [],
              lenses: roll.lens ? [roll.lens] : [],
              labs: roll.labName ? [roll.labName] : [],
            }
          }
          onClose={() => setShowEditRoll(false)}
          onSaved={() => {
            onRollUpdated();
            setOrientBanner({ message: "项目信息已更新" });
          }}
        />
      )}

      {showQuickSort && (
        <QuickSortModal
          photos={photos}
          selectedIds={selectedIds}
          onClose={() => setShowQuickSort(false)}
          onCompleted={async (summary, wasMove) => {
            if (wasMove) {
              await loadPhotos(false);
              onRollUpdated();
            }
            setOrientBanner({ message: summary });
          }}
        />
      )}

      {showExport && (
        <ExportModal
          roll={roll}
          allPhotos={photos}
          filteredPhotos={filteredPhotos}
          selectedPhotos={photos.filter((p) => selectedIds.has(p.id))}
          libraryRoot={libraryRoot}
          onClose={() => setShowExport(false)}
        />
      )}

      {showShortcuts && (
        <div
          onClick={() => setShowShortcuts(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)]/95 p-6 shadow-2xl backdrop-blur-xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[15px] font-semibold">快捷键说明</h3>
              <button
                onClick={() => setShowShortcuts(false)}
                className="rounded-full p-1 text-[var(--text-muted)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title} className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[#636366] uppercase">
                    {group.title}
                  </div>
                  {group.items.map((s) => (
                    <div
                      key={s.key}
                      className="flex items-center justify-between gap-2 border-b border-white/[0.05] pb-1.5 text-[12px] last:border-0"
                    >
                      <span className="text-[var(--text-secondary)]">{s.desc}</span>
                      <kbd className="shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--hover-bg)] px-1.5 py-0.5 font-mono text-[11px] text-[#F5F5F7]">
                        {s.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
