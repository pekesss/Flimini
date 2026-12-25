import { useCallback, useEffect, useMemo, useState } from "react";
import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Archive,
  Camera,
  CheckCircle2,
  Clock,
  Command,
  Film,
  FolderHeart,
  FolderOpen,
  FolderPlus,
  Grid2x2,
  Heart,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  List,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Store,
  Trash2,
} from "lucide-react";
import NewRollModal from "./components/NewRollModal";
import EditRollModal from "./components/EditRollModal";
import ImportModal from "./components/ImportModal";
import LibrarySetupModal from "./components/LibrarySetupModal";
import Workbench from "./components/Workbench";
import WindowControls from "./components/WindowControls";
import ThemeSwitcher from "./components/ThemeSwitcher";
import SettingsModal, { SettingsTab } from "./components/SettingsModal";
import CommandPalette, { PaletteCommand } from "./components/CommandPalette";
import WelcomeGuideModal from "./components/WelcomeGuideModal";
import { FilmCanisterIcon } from "./components/FliminiIcons";
import { applyTheme, loadSavedTheme, THEME_PRESETS, ThemeId } from "./theme";
import { AppSettings, loadAppSettings, saveAppSettings } from "./settings";
import {
  BatchImportInput,
  BatchImportResult,
  buildHistoryOptions,
  CollectionSummary,
  CoreStatus,
  CreateRollInput,
  FolderInspectResult,
  getBrandAccent,
  ImportFolderInput,
  LibraryConfig,
  RollCacheProgress,
  RollSummary,
} from "./types";

type NavKey = "all" | "projects" | "temp" | "pending" | "culling" | "archived" | "favorites";
type HomeViewMode = "large" | "small" | "list";

export default function App() {
  const [activeNav, setActiveNav] = useState<NavKey>("all");
  const [homeViewMode, setHomeViewMode] = useState<HomeViewMode>(() => {
    try {
      const v = localStorage.getItem("flimini.homeViewMode");
      if (v === "small" || v === "list" || v === "large") return v;
    } catch {}
    return "large";
  });
  const setHomeViewModePersist = useCallback((mode: HomeViewMode) => {
    setHomeViewMode(mode);
    try {
      localStorage.setItem("flimini.homeViewMode", mode);
    } catch {}
  }, []);
  const [query, setQuery] = useState("");
  const [theme, setTheme] = useState<ThemeId>(() => loadSavedTheme());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);
  const [coreStatus, setCoreStatus] = useState<CoreStatus | null>(null);
  const [libraryConfig, setLibraryConfig] = useState<LibraryConfig | null>(null);
  const [showLibraryModal, setShowLibraryModal] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const [showWelcomeGuide, setShowWelcomeGuide] = useState<boolean>(() => {
    try {
      return localStorage.getItem("flimini.welcomeGuideSeen.v1") !== "1";
    } catch {
      return false;
    }
  });
  const handleCloseWelcomeGuide = useCallback(() => {
    setShowWelcomeGuide(false);
    try {
      localStorage.setItem("flimini.welcomeGuideSeen.v1", "1");
    } catch {}
  }, []);
  const [appSettings, setAppSettings] = useState<AppSettings>(() => loadAppSettings());
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => loadAppSettings().defaultSidebarOpen);
  const [homeSidebarWidth, setHomeSidebarWidth] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("flimini.homeSidebarWidth"));
      return Number.isFinite(v) && v >= 168 && v <= 320 ? v : 204;
    } catch {
      return 204;
    }
  });
  const startHomeSidebarResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startW = homeSidebarWidth;
      document.body.style.userSelect = "none";
      document.body.style.cursor = "col-resize";
      let latest = startW;
      const onMove = (ev: PointerEvent) => {
        latest = Math.min(320, Math.max(168, Math.round(startW + ev.clientX - startX)));
        setHomeSidebarWidth(latest);
      };
      const onUp = () => {
        document.body.style.userSelect = "";
        document.body.style.cursor = "";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        try {
          localStorage.setItem("flimini.homeSidebarWidth", String(latest));
        } catch {}
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [homeSidebarWidth]
  );
  const [activityTab, setActivityTab] = useState<"rolls" | "collections">("rolls");
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [wbPaletteCommands, setWbPaletteCommands] = useState<PaletteCommand[]>([]);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setAppSettings(next);
    saveAppSettings(next);
  }, []);
  const [rolls, setRolls] = useState<RollSummary[]>([]);
  const [collections, setCollections] = useState<CollectionSummary[]>([]);
  const [openRollId, setOpenRollId] = useState<string | null>(null);
  const [openCollectionId, setOpenCollectionId] = useState<string | null>(null);
  const [creatingCol, setCreatingCol] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [renamingColId, setRenamingColId] = useState<string | null>(null);
  const [renameColName, setRenameColName] = useState("");
  const [showNewRoll, setShowNewRoll] = useState(false);
  const [editingRoll, setEditingRoll] = useState<RollSummary | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    desc: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);
  const [importState, setImportState] = useState<{
    folders: FolderInspectResult[];
    bindRollId?: string | null;
  } | null>(null);
  const [cacheProgress, setCacheProgress] = useState<Record<string, RollCacheProgress>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [dragHovering, setDragHovering] = useState(false);
  const [rollRefreshKey, setRollRefreshKey] = useState(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const refreshCollections = useCallback(async () => {
    try {
      const list = await invoke<CollectionSummary[]>("list_collections");
      setCollections(list);
    } catch {
      // ignore
    }
  }, []);

  const refreshRolls = useCallback(async () => {
    try {
      const list = await invoke<RollSummary[]>("list_rolls");
      setRolls(list);
    } catch (err) {
      showToast(`读取项目库失败：${String(err)}`);
    }
    refreshCollections();
  }, [showToast, refreshCollections]);

  useEffect(() => {
    invoke<CoreStatus>("ping_core")
      .then((res) => {
        setCoreStatus(res);
        refreshRolls();
        return invoke<LibraryConfig>("get_library_config");
      })
      .then((cfg) => {
        setLibraryConfig(cfg);
        if (!cfg.libraryRoot) {
          setShowLibraryModal(true);
        }
      })
      .catch(() => {});

    let unlisten: (() => void) | null = null;
    listen<RollCacheProgress>("roll-cache-progress", (event) => {
      const p = event.payload;
      setCacheProgress((prev) => {
        if (p.done >= p.total) {
          const next = { ...prev };
          delete next[p.rollId];
          return next;
        }
        return { ...prev, [p.rollId]: p };
      });
      if (p.done <= 3 || p.done === p.total) {
        refreshRolls();
      }
    }).then((fn) => {
      unlisten = fn;
    });

    return () => {
      if (unlisten) unlisten();
    };
  }, [refreshRolls]);

  const counts = useMemo(() => {
    const projects = rolls.filter((r) => r.status !== "temp").length;
    const temp = rolls.filter((r) => r.status === "temp").length;
    const pending = rolls.filter((r) => r.status === "pending").length;
    const culling = rolls.filter((r) => r.status === "culling").length;
    const archived = rolls.filter((r) => r.status === "archived").length;
    const favorites = rolls.reduce((acc, r) => acc + r.pickedCount, 0);
    return { all: rolls.length, projects, temp, pending, culling, archived, favorites };
  }, [rolls]);

  const pendingRolls = useMemo(() => rolls.filter((r) => r.status === "pending"), [rolls]);
  const historyOptions = useMemo(() => buildHistoryOptions(rolls), [rolls]);

  const filteredRolls = useMemo(() => {
    return rolls.filter((roll) => {
      if (activeNav === "projects" && roll.status === "temp") return false;
      if (activeNav === "temp" && roll.status !== "temp") return false;
      if (activeNav === "pending" && roll.status !== "pending") return false;
      if (activeNav === "culling" && roll.status !== "culling") return false;
      if (activeNav === "archived" && roll.status !== "archived") return false;
      if (activeNav === "favorites" && roll.pickedCount === 0) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const hay = [
          roll.title,
          roll.filmStock,
          roll.camera,
          roll.lens,
          roll.labName,
          roll.sceneNotes,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rolls, activeNav, query]);

  const projectRolls = useMemo(
    () => filteredRolls.filter((r) => r.status !== "temp"),
    [filteredRolls]
  );
  const tempRolls = useMemo(
    () => filteredRolls.filter((r) => r.status === "temp"),
    [filteredRolls]
  );

  const handleCreateRoll = async (input: CreateRollInput) => {
    const newId = await invoke<string>("create_roll", { input });
    await refreshRolls();
    setOpenRollId(newId);
    showToast(`已新建项目「${input.title}」，可随时添加照片文件夹`);
  };

  const handleOpenTempPhotos = async () => {
    try {
      const selected = await open({
        multiple: true,
        directory: false,
        title: "打开 1 张或多张照片（原片只读，保留在首页「照片」栏）",
        filters: [
          { name: "照片文件", extensions: ["jpg", "jpeg", "png", "bmp", "tif", "tiff"] },
        ],
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      if (paths.length === 0) return;
      const tempRoll = await invoke<RollSummary>("open_temp_photos", { filePaths: paths });
      await refreshRolls();
      setOpenCollectionId(null);
      setOpenRollId(tempRoll.id);
    } catch (err) {
      showToast(`打开照片失败：${String(err)}`);
    }
  };

  const handlePickFolder = async (bindRollId?: string | null) => {
    try {
      const selected = await open({
        directory: true,
        multiple: !bindRollId,
        title: bindRollId
          ? "选择照片文件夹"
          : "选择 1 个或多个冲扫文件夹（也支持选包含多卷的父目录）",
      });
      if (!selected) return;
      const paths = Array.isArray(selected) ? selected : [selected];
      const folders = await invoke<FolderInspectResult[]>("inspect_folders_batch", {
        folderPaths: paths,
      });
      if (folders.length === 0) {
        showToast("所选文件夹内未检测到 JPG / BMP / TIFF / PNG 照片");
        return;
      }
      setImportState({ folders, bindRollId: bindRollId ?? null });
    } catch (err) {
      showToast(`打开文件夹失败：${String(err)}`);
    }
  };

  const handleImportFolder = async (input: ImportFolderInput) => {
    const rollId = await invoke<string>("import_folder_to_roll", { input });
    await refreshRolls();
    setOpenCollectionId(null);
    setOpenRollId(rollId);
    showToast(
      input.transferMode === "move"
        ? "项目已创建并校验转移至总库"
        : input.transferMode === "copy"
        ? "项目已创建并复制到总库"
        : "项目文件夹已原地只读导入"
    );
  };

  const handleImportBatch = async (input: BatchImportInput) => {
    const res = await invoke<BatchImportResult>("import_folders_batch", { input });
    await refreshRolls();
    showToast(
      `已批量导入 ${res.importedCount} 个项目${
        input.transferMode === "move" ? "（全部校验转移至胶片总库）" : ""
      }`
    );
  };

  const handleImportDiscoveredInLibrary = async (folders: FolderInspectResult[]) => {
    await invoke<BatchImportResult>("import_folders_batch", {
      input: {
        folderPaths: folders.map((f) => f.folderPath),
        transferMode: "reference",
        filmStock: null,
        camera: null,
        lens: null,
        labName: null,
      },
    });
    await refreshRolls();
    showToast(`已导入总库中的 ${folders.length} 个项目`);
  };

  const handleDeleteRoll = (roll: RollSummary) => {
    setConfirmAction({
      title: `移除档案「${roll.title}」？`,
      desc: "仅从 Flimini 移除本项目记录及选片/调色数据，硬盘上的原始照片文件不受任何影响。",
      confirmLabel: "确认移除",
      onConfirm: async () => {
        await invoke("delete_roll", { rollId: roll.id });
        await refreshRolls();
        showToast(`已移除档案「${roll.title}」（硬盘原片不受任何影响）`);
      },
    });
  };

  const navItems: { key: NavKey; label: string; icon: typeof Film; count: number }[] = [
    { key: "all", label: "全部", icon: Film, count: counts.all },
    { key: "projects", label: "项目", icon: FolderOpen, count: counts.projects },
    { key: "temp", label: "照片", icon: ImageIcon, count: counts.temp },
    { key: "pending", label: "待导入", icon: Clock, count: counts.pending },
    { key: "culling", label: "进行中", icon: SlidersHorizontal, count: counts.culling },
    { key: "archived", label: "已归档", icon: Archive, count: counts.archived },
    { key: "favorites", label: "我的精选", icon: Heart, count: counts.favorites },
  ];

  const activeOpenRoll = useMemo(
    () => (openRollId ? rolls.find((r) => r.id === openRollId) ?? null : null),
    [openRollId, rolls]
  );
  const isOpenTemp = activeOpenRoll?.status === "temp";

  const activeOpenCollection = useMemo(
    () =>
      openCollectionId ? collections.find((c) => c.id === openCollectionId) ?? null : null,
    [openCollectionId, collections]
  );

  const handleCreateCollection = async () => {
    const trimmed = newColName.trim();
    if (!trimmed) {
      setCreatingCol(false);
      return;
    }
    try {
      await invoke("create_collection", { name: trimmed });
      setNewColName("");
      setCreatingCol(false);
      await refreshCollections();
      showToast(`已新建清单「${trimmed}」`);
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleRenameCollection = async (colId: string) => {
    const trimmed = renameColName.trim();
    if (!trimmed) {
      setRenamingColId(null);
      return;
    }
    try {
      await invoke("rename_collection", { collectionId: colId, name: trimmed });
      setRenamingColId(null);
      await refreshCollections();
    } catch (err) {
      showToast(String(err));
    }
  };

  const handleDeleteCollection = (col: CollectionSummary) => {
    setConfirmAction({
      title: `删除清单「${col.name}」？`,
      desc: "仅删除该自定义清单，原本的胶卷档案与所有照片文件均不受影响。",
      confirmLabel: "确认删除",
      onConfirm: async () => {
        try {
          await invoke("delete_collection", { collectionId: col.id });
          await refreshCollections();
          showToast(`已删除清单「${col.name}」（原胶卷照片不受影响）`);
        } catch (err) {
          showToast(String(err));
        }
      },
    });
  };

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        setSettingsTab((prev) => (prev ? null : "general"));
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleOpenTempPhotos();
        return;
      }
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "b" &&
        !openRollId &&
        !openCollectionId
      ) {
        e.preventDefault();
        setSidebarOpen((v) => !v);
        return;
      }
      if (e.key === "Escape" && !openRollId && !openCollectionId) {
        if (paletteOpen || settingsTab !== null || showWelcomeGuide) return;
        if (confirmAction) {
          e.preventDefault();
          setConfirmAction(null);
        } else if (importState) {
          e.preventDefault();
          setImportState(null);
        } else if (showNewRoll) {
          e.preventDefault();
          setShowNewRoll(false);
        } else if (editingRoll) {
          e.preventDefault();
          setEditingRoll(null);
        } else if (showLibraryModal && libraryConfig?.libraryRoot) {
          e.preventDefault();
          setShowLibraryModal(false);
        }
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, [
    openRollId,
    openCollectionId,
    paletteOpen,
    settingsTab,
    showWelcomeGuide,
    confirmAction,
    importState,
    showNewRoll,
    editingRoll,
    showLibraryModal,
    libraryConfig?.libraryRoot,
  ]);

  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = [...wbPaletteCommands];
    if (openRollId || openCollectionId) {
      list.push({
        id: "nav-home",
        group: "导航",
        label: "返回项目库首页",
        keywords: "home library back",
        run: () => {
          setOpenRollId(null);
          setOpenCollectionId(null);
          refreshRolls();
        },
      });
    } else {
      list.push(
        {
          id: "home-temp-open",
          group: "快捷",
          label: "打开照片（单张或多张）",
          shortcut: "Ctrl+O",
          keywords: "temp quick open photo image",
          run: () => handleOpenTempPhotos(),
        },
        {
          id: "home-new-roll",
          group: "项目库",
          label: "新建项目（可后续添加多个文件夹）",
          keywords: "new project roll create",
          run: () => setShowNewRoll(true),
        },
        {
          id: "home-import",
          group: "项目库",
          label: "导入照片文件夹为新项目",
          keywords: "import folder project scan",
          run: () => handlePickFolder(null),
        },
        {
          id: "home-toggle-sidebar",
          group: "布局",
          label: sidebarOpen ? "收起左侧边栏" : "展开左侧边栏",
          shortcut: "Ctrl+B",
          keywords: "sidebar panel left",
          run: () => setSidebarOpen((v) => !v),
        }
      );
    }

    for (const r of rolls) {
      if (r.status === "pending") continue;
      list.push({
        id: `roll-${r.id}`,
        group: "打开项目",
        label: r.title,
        detail: [r.filmStock, `${r.totalPhotos}张`].filter(Boolean).join(" · "),
        keywords: `${r.filmStock} ${r.camera} ${r.lens}`,
        run: () => {
          setOpenCollectionId(null);
          setOpenRollId(r.id);
        },
      });
    }

    for (const c of collections) {
      list.push({
        id: `col-${c.id}`,
        group: "收藏集",
        label: c.name,
        detail: `${c.photoCount}张`,
        keywords: "collection playlist favorites",
        run: () => {
          setOpenRollId(null);
          setOpenCollectionId(c.id);
        },
      });
    }

    for (const t of THEME_PRESETS) {
      list.push({
        id: `theme-${t.id}`,
        group: "主题",
        label: `切换主题：${t.label}`,
        keywords: `theme color ${t.id}`,
        run: () => setTheme(t.id),
      });
    }

    list.push(
      {
        id: "open-welcome-guide",
        group: "系统",
        label: "功能导览（快速了解核心工作流）",
        keywords: "welcome guide intro help 介绍 导览 新手 欢迎",
        run: () => setShowWelcomeGuide(true),
      },
      {
        id: "open-settings",
        group: "系统",
        label: "打开设置中心（外观 / 放大镜 / 总库 / 导出 / 快捷键）",
        shortcut: "Ctrl+,",
        keywords: "settings preferences library root export",
        run: () => setSettingsTab("general"),
      },
      {
        id: "open-about",
        group: "系统",
        label: "关于 Flimini 与开源许可",
        keywords: "about license version",
        run: () => setSettingsTab("about"),
      }
    );

    return list;
  }, [wbPaletteCommands, openRollId, openCollectionId, sidebarOpen, rolls, collections, refreshRolls]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;

    getCurrentWindow()
      .onDragDropEvent(async (event) => {
        if (!active) return;
        const payload = event.payload;
        if (payload.type === "enter" || payload.type === "over") {
          setDragHovering(true);
          return;
        }
        if (payload.type === "leave") {
          setDragHovering(false);
          return;
        }
        if (payload.type === "drop") {
          setDragHovering(false);
          const droppedPaths = payload.paths ?? [];
          if (droppedPaths.length === 0) return;

          try {
            const classified = await invoke<{ folders: string[]; images: string[] }>(
              "classify_dropped_paths",
              { paths: droppedPaths }
            );
            if (!active) return;

            if (classified.folders.length > 0) {
              if (openRollId && !openCollectionId && !isOpenTemp) {
                const res = await invoke<{ addedPhotos: number; addedFolders: number }>(
                  "append_folders_to_roll",
                  {
                    input: {
                      rollId: openRollId,
                      folderPaths: classified.folders,
                      transferMode: "reference",
                    },
                  }
                );
                await refreshRolls();
                setRollRefreshKey((k) => k + 1);
                showToast(
                  res.addedPhotos > 0
                    ? `已追加 ${res.addedFolders} 个文件夹（共 ${res.addedPhotos} 张照片）到当前项目`
                    : "所拖文件夹内没有新增照片"
                );
              } else {
                const folders = await invoke<FolderInspectResult[]>("inspect_folders_batch", {
                  folderPaths: classified.folders,
                });
                if (folders.length === 0) {
                  showToast("所拖文件夹内未检测到 JPG / BMP / TIFF / PNG 照片");
                  return;
                }
                setOpenRollId(null);
                setOpenCollectionId(null);
                setImportState({ folders, bindRollId: null });
              }
              return;
            }

            if (classified.images.length > 0) {
              const tempRoll = await invoke<RollSummary>("open_temp_photos", {
                filePaths: classified.images,
              });
              await refreshRolls();
              setOpenCollectionId(null);
              setOpenRollId(tempRoll.id);
              return;
            }

            showToast("未检测到支持的图片文件或文件夹");
          } catch (err) {
            showToast(`拖放处理失败：${String(err)}`);
          }
        }
      })
      .then((fn) => {
        if (active) unlisten = fn;
        else fn();
      })
      .catch(() => {});

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [openRollId, openCollectionId, isOpenTemp, refreshRolls, showToast]);

  const dragOverlay = dragHovering ? (
    <div className="pointer-events-none fixed inset-0 z-[100] flex items-center justify-center border-2 border-dashed border-[#E8A849]/70 bg-[#0B0B0D]/80 backdrop-blur-sm">
      <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-white/[0.12] bg-[#16161B]/95 px-8 py-6 text-center shadow-2xl">
        <FolderPlus className="h-8 w-8 text-[#E8A849]" strokeWidth={1.6} />
        <div className="text-[15px] font-semibold text-white">
          {openRollId && !openCollectionId && !isOpenTemp
            ? "松开以追加文件夹到当前项目，或打开照片"
            : "松开以导入文件夹或打开照片"}
        </div>
        <div className="text-[12px] text-[#A1A1A6]">
          支持 JPG / PNG / BMP / TIFF，原片始终只读
        </div>
      </div>
    </div>
  ) : null;

  if (activeOpenRoll) {
    return (
      <>
        <Workbench
          key={activeOpenRoll.id}
          roll={activeOpenRoll}
          rolls={rolls}
          collections={collections}
          history={historyOptions}
          appSettings={appSettings}
          libraryRoot={libraryConfig?.libraryRoot ?? null}
          onBack={() => {
            setOpenRollId(null);
            setWbPaletteCommands([]);
            refreshRolls();
          }}
          onSwitchRoll={(id) => {
            setOpenCollectionId(null);
            setOpenRollId(id);
          }}
          onSwitchCollection={(id) => {
            setOpenRollId(null);
            setOpenCollectionId(id);
          }}
          onOpenPalette={() => setPaletteOpen(true)}
          onRegisterCommands={setWbPaletteCommands}
          onRollUpdated={refreshRolls}
          externalModalOpen={paletteOpen || settingsTab !== null || showWelcomeGuide}
          refreshTick={rollRefreshKey}
        />
        {dragOverlay}
        {toast && (
          <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/[0.12] bg-[#242428]/95 px-4 py-2 text-[12px] text-[#F5F5F7] shadow-xl backdrop-blur-md">
            {toast}
          </div>
        )}
        {paletteOpen && (
          <CommandPalette commands={paletteCommands} onClose={() => setPaletteOpen(false)} />
        )}
        {settingsTab && (
          <SettingsModal
            initialTab={settingsTab}
            theme={theme}
            onChangeTheme={setTheme}
            settings={appSettings}
            onChangeSettings={handleUpdateSettings}
            libraryConfig={libraryConfig}
            onLibraryRootSaved={(root) => {
              if (libraryConfig) setLibraryConfig({ ...libraryConfig, libraryRoot: root });
              showToast(`胶片总库已设为：${root}`);
            }}
            onImportDiscovered={handleImportDiscoveredInLibrary}
            onOpenWelcomeGuide={() => setShowWelcomeGuide(true)}
            coreVersion={coreStatus?.version ?? "0.1.0"}
            onClose={() => setSettingsTab(null)}
          />
        )}
        {showWelcomeGuide && !showLibraryModal && (
          <WelcomeGuideModal onClose={handleCloseWelcomeGuide} />
        )}
      </>
    );
  }

  if (activeOpenCollection) {
    const virtualRoll: RollSummary = {
      id: `col:${activeOpenCollection.id}`,
      title: activeOpenCollection.name,
      filmStock: "收藏集",
      camera: "",
      lens: "",
      labName: "",
      scanFormat: "",
      sceneNotes: "",
      status: "culling",
      folderPath: null,
      totalPhotos: activeOpenCollection.photoCount,
      pickedCount: 0,
      rejectedCount: 0,
      formats: [],
      coverThumbs: [],
      createdAt: activeOpenCollection.createdAt,
      updatedAt: activeOpenCollection.createdAt,
    };
    return (
      <>
        <Workbench
          key={`col:${activeOpenCollection.id}`}
          roll={virtualRoll}
          collection={activeOpenCollection}
          rolls={rolls}
          collections={collections}
          history={historyOptions}
          appSettings={appSettings}
          libraryRoot={libraryConfig?.libraryRoot ?? null}
          onBack={() => {
            setOpenCollectionId(null);
            setWbPaletteCommands([]);
            refreshRolls();
          }}
          onSwitchRoll={(id) => {
            setOpenCollectionId(null);
            setOpenRollId(id);
          }}
          onSwitchCollection={(id) => {
            setOpenRollId(null);
            setOpenCollectionId(id);
          }}
          onOpenPalette={() => setPaletteOpen(true)}
          onRegisterCommands={setWbPaletteCommands}
          onRollUpdated={refreshRolls}
          externalModalOpen={paletteOpen || settingsTab !== null || showWelcomeGuide}
        />
        {dragOverlay}
        {toast && (
          <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/[0.12] bg-[#242428]/95 px-4 py-2 text-[12px] text-[#F5F5F7] shadow-xl backdrop-blur-md">
            {toast}
          </div>
        )}
        {paletteOpen && (
          <CommandPalette commands={paletteCommands} onClose={() => setPaletteOpen(false)} />
        )}
        {settingsTab && (
          <SettingsModal
            initialTab={settingsTab}
            theme={theme}
            onChangeTheme={setTheme}
            settings={appSettings}
            onChangeSettings={handleUpdateSettings}
            libraryConfig={libraryConfig}
            onLibraryRootSaved={(root) => {
              if (libraryConfig) setLibraryConfig({ ...libraryConfig, libraryRoot: root });
              showToast(`胶片总库已设为：${root}`);
            }}
            onImportDiscovered={handleImportDiscoveredInLibrary}
            onOpenWelcomeGuide={() => setShowWelcomeGuide(true)}
            coreVersion={coreStatus?.version ?? "0.1.0"}
            onClose={() => setSettingsTab(null)}
          />
        )}
        {showWelcomeGuide && !showLibraryModal && (
          <WelcomeGuideModal onClose={handleCloseWelcomeGuide} />
        )}
      </>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="flex flex-1 overflow-hidden">
        <div className="flex w-11 shrink-0 flex-col items-center justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)] py-2">
          <div className="flex flex-col items-center gap-1.5">
            <img
              src="/app-icon.png"
              alt="Flimini"
              draggable={false}
              className="mb-2 h-6 w-6 rounded-[6px] shadow-sm"
            />
            <button
              type="button"
              title="项目库（再次点击收起/展开侧边栏 Ctrl+B）"
              onClick={() => {
                if (activityTab === "rolls" && sidebarOpen) {
                  setSidebarOpen(false);
                } else {
                  setActivityTab("rolls");
                  setSidebarOpen(true);
                }
              }}
              className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition ${
                sidebarOpen && activityTab === "rolls"
                  ? "bg-[var(--active-bg)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              }`}
            >
              {sidebarOpen && activityTab === "rolls" && (
                <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-[#0A84FF]" />
              )}
              <Film className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              title="收藏集（再次点击收起/展开侧边栏 Ctrl+B）"
              onClick={() => {
                if (activityTab === "collections" && sidebarOpen) {
                  setSidebarOpen(false);
                } else {
                  setActivityTab("collections");
                  setSidebarOpen(true);
                }
              }}
              className={`relative flex h-9 w-9 items-center justify-center rounded-lg transition ${
                sidebarOpen && activityTab === "collections"
                  ? "bg-[var(--active-bg)] text-[var(--text-primary)]"
                  : "text-[var(--text-muted)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              }`}
            >
              {sidebarOpen && activityTab === "collections" && (
                <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-[#0A84FF]" />
              )}
              <Heart className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              title="命令面板 (Ctrl+K)"
              onClick={() => setPaletteOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <Command className="h-[17px] w-[17px]" strokeWidth={1.6} />
            </button>
          </div>

          <div className="flex flex-col items-center gap-1">
            <button
              type="button"
              title="设置中心 (Ctrl+,)"
              onClick={() => setSettingsTab("general")}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <Settings className="h-4 w-4" strokeWidth={1.5} />
            </button>
            <button
              type="button"
              title="关于 Flimini 与开源许可"
              onClick={() => setSettingsTab("about")}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <Info className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        {sidebarOpen && (
          <aside
            style={{ width: homeSidebarWidth }}
            className="relative flex shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)]"
          >
            <div
              onPointerDown={startHomeSidebarResize}
              onDoubleClick={() => {
                setHomeSidebarWidth(204);
                try {
                  localStorage.setItem("flimini.homeSidebarWidth", "204");
                } catch {}
              }}
              title="拖动调整侧边栏宽度（双击恢复默认）"
              className="group absolute top-0 -right-[2px] bottom-0 z-20 w-[5px] cursor-col-resize"
            >
              <div className="mx-auto h-full w-[2px] transition-colors group-hover:bg-[#0A84FF]/70" />
            </div>
            <div
              data-tauri-drag-region
              className="flex h-11 items-center justify-between border-b border-[var(--border-subtle)] px-3.5"
            >
              <span className="text-[11.5px] font-semibold tracking-[0.12em] text-[var(--text-secondary)] uppercase">
                {activityTab === "rolls" ? "FLIMINI · 项目库" : "FLIMINI · 收藏集"}
              </span>
            </div>

            <nav className="flex-1 space-y-6 overflow-y-auto px-2.5 py-3">
          <div className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  onClick={() => {
                    setActiveNav(item.key);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition-colors duration-150 ${
                    active
                      ? "metal-bevel bg-[var(--active-bg)] text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon
                      strokeWidth={1.5}
                      className={`h-3.5 w-3.5 ${
                        active ? "text-[var(--text-primary)]" : "text-[var(--text-muted)]"
                      }`}
                    />
                    {item.label}
                  </span>
                  <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between px-2.5">
              <span className="text-[11.5px] font-medium tracking-[0.08em] text-[var(--text-muted)] uppercase">
                收藏集
              </span>
              <button
                type="button"
                title="新建收藏集"
                onClick={() => {
                  setCreatingCol(true);
                  setNewColName("");
                }}
                className="flex h-4 w-4 items-center justify-center rounded text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-3 w-3" strokeWidth={2} />
              </button>
            </div>

            {creatingCol && (
              <div className="mb-1.5 px-1">
                <input
                  type="text"
                  value={newColName}
                  autoFocus
                  onChange={(e) => setNewColName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleCreateCollection();
                    if (e.key === "Escape") setCreatingCol(false);
                  }}
                  onBlur={handleCreateCollection}
                  placeholder="输入收藏集名称，回车确认"
                  className="h-7 w-full rounded-lg border border-[#0A84FF] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
                />
              </div>
            )}

            <div className="space-y-0.5">
              {collections.map((col) => (
                <div
                  key={col.id}
                  className="group flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[12.5px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                >
                  {renamingColId === col.id ? (
                    <input
                      type="text"
                      value={renameColName}
                      autoFocus
                      onChange={(e) => setRenameColName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRenameCollection(col.id);
                        if (e.key === "Escape") setRenamingColId(null);
                      }}
                      onBlur={() => handleRenameCollection(col.id)}
                      className="h-5 w-full rounded border border-[#0A84FF] bg-[var(--bg-canvas)] px-1.5 text-[12px] text-[var(--text-primary)] outline-none"
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => setOpenCollectionId(col.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        {col.isSystem ? (
                          <Heart className="h-3.5 w-3.5 shrink-0 fill-[#FF453A] text-[#FF453A]" />
                        ) : (
                          <FolderHeart
                            strokeWidth={1.5}
                            className="h-3.5 w-3.5 shrink-0 text-[#E8A849]"
                          />
                        )}
                        <span className="truncate">{col.name}</span>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {!col.isSystem && (
                          <div className="hidden items-center gap-0.5 group-hover:flex">
                            <button
                              type="button"
                              title="重命名"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenamingColId(col.id);
                                setRenameColName(col.name);
                              }}
                              className="rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              title="删除清单"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteCollection(col);
                              }}
                              className="rounded p-0.5 text-[var(--text-muted)] hover:text-[#FF453A]"
                            >
                              <Trash2 className="h-2.5 w-2.5" />
                            </button>
                          </div>
                        )}
                        <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                          {col.photoCount}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-2.5">
          <ThemeSwitcher theme={theme} onChange={setTheme} />
        </div>
      </aside>
        )}

      <main className="flex flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
        <header
          data-tauri-drag-region
          className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-chrome)] pr-0 pl-3"
        >
          <div className="flex w-full max-w-md items-center gap-2">
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? "收起侧边栏 (Ctrl+B)" : "展开侧边栏 (Ctrl+B)"}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                sidebarOpen
                  ? "border-[var(--border-strong)] bg-[var(--active-bg)] text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              <PanelLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
            <div className="relative flex-1">
              <Search
                strokeWidth={1.5}
                className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索项目、胶卷、器材、地点、冲扫店..."
                className="h-7 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-3 pl-8 text-[12px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none transition focus:border-[var(--border-strong)]"
              />
            </div>
          </div>

          <div className="flex h-full shrink-0 items-center gap-2 whitespace-nowrap">
            <div className="hidden items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 sm:flex">
              {(
                [
                  { key: "large", label: "大图标", icon: LayoutGrid },
                  { key: "small", label: "小图标", icon: Grid2x2 },
                  { key: "list", label: "列表", icon: List },
                ] as { key: HomeViewMode; label: string; icon: typeof LayoutGrid }[]
              ).map((m) => {
                const Icon = m.icon;
                const active = homeViewMode === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    title={`${m.label}视图`}
                    onClick={() => setHomeViewModePersist(m.key)}
                    className={`flex h-6 w-6 items-center justify-center rounded-md transition ${
                      active
                        ? "bg-[var(--active-bg)] text-[var(--text-primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" strokeWidth={1.7} />
                  </button>
                );
              })}
            </div>
            <button
              onClick={handleOpenTempPhotos}
              title="打开 1 张或多张照片：看图、调色、导出，原片只读，保留在首页「照片」栏 (Ctrl+O)"
              className="metal-bevel flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-[12px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <ImageIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
              <span className="hidden lg:inline">打开照片</span>
            </button>
            <button
              onClick={() => setShowNewRoll(true)}
              title="先记下胶卷与器材信息建档，收到冲扫文件后再添加照片文件夹"
              className="metal-bevel flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-[12px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--bg-elevated)]"
            >
              <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
              新建项目
            </button>
            <button
              onClick={() => handlePickFolder(null)}
              title="从已有的冲扫照片文件夹直接导入，并建立项目开始选片"
              className="flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[var(--cta-bg)] px-3 text-[12px] font-semibold text-[var(--cta-text)] transition hover:opacity-90"
            >
              <FolderPlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} />
              导入项目
            </button>
            <div className="mx-0.5 h-4 w-px shrink-0 bg-[var(--border-subtle)]" />
            <WindowControls />
          </div>
        </header>

        <section className="flex-1 overflow-y-auto p-6">
          {projectRolls.length === 0 && tempRolls.length === 0 ? (
            <div className="flex h-full items-center justify-center">
              <div className="flex max-w-md flex-col items-center rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] px-10 py-12 text-center">
                <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]">
                  <FilmCanisterIcon className="h-7 w-7" />
                </div>
                <h1 className="text-[17px] font-semibold tracking-tight text-[var(--text-primary)]">
                  {rolls.length === 0 ? "开始你的第一卷胶片归档" : "当前筛选下暂无内容"}
                </h1>
                <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                  寄出前可以先「新建项目」记下胶卷与器材信息；收到文件后，用「导入项目」选择照片文件夹开始选片（原片始终只读）。单张或零散照片用「打开照片」即可，会保留在首页「照片」栏。
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={() => setShowNewRoll(true)}
                    className="flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 text-[13px] font-medium text-[var(--text-primary)] transition hover:bg-[var(--hover-bg)]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    新建项目
                  </button>
                  <button
                    onClick={() => handlePickFolder(null)}
                    className="flex h-9 items-center gap-1.5 rounded-full bg-[var(--cta-bg)] px-4 text-[13px] font-semibold text-[var(--cta-text)] transition hover:opacity-90"
                  >
                    <FolderPlus className="h-3.5 w-3.5" />
                    导入项目
                  </button>
                  <button
                    onClick={handleOpenTempPhotos}
                    className="flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] px-4 text-[13px] font-medium text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                  >
                    <ImageIcon className="h-3.5 w-3.5" />
                    打开照片
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-8">
              {[
                { key: "projects", title: "项目", sub: "按文件夹/胶卷归档的项目", items: projectRolls, isTemp: false },
                { key: "temp", title: "照片", sub: "自由打开的本地照片（原片只读）", items: tempRolls, isTemp: true },
              ]
                .filter((sec) => sec.items.length > 0)
                .map((sec) => (
                  <div key={sec.key} className="space-y-3">
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                      <div className="flex items-center gap-2">
                        {sec.isTemp ? (
                          <ImageIcon className="h-3.5 w-3.5 text-[#0A84FF]" strokeWidth={1.7} />
                        ) : (
                          <Film className="h-3.5 w-3.5 text-[var(--text-secondary)]" strokeWidth={1.7} />
                        )}
                        <h2 className="text-[13px] font-semibold tracking-tight text-[var(--text-primary)]">
                          {sec.title}
                        </h2>
                        <span className="rounded-full bg-[var(--hover-bg)] px-2 py-0.5 font-mono tabular-nums text-[11px] text-[var(--text-muted)]">
                          {sec.items.length}
                        </span>
                        <span className="hidden text-[11.5px] text-[var(--text-muted)] md:inline">
                          {sec.sub}
                        </span>
                      </div>
                    </div>

                    {homeViewMode === "list" ? (
                      <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                        <div className="divide-y divide-[var(--border-subtle)]">
                          {sec.items.map((roll) => {
                            const accent = getBrandAccent(roll.filmStock);
                            const isPending = roll.status === "pending";
                            const isTemp = roll.status === "temp";
                            const thumb = roll.coverThumbs[0];
                            return (
                              <div
                                key={roll.id}
                                onClick={() => setOpenRollId(roll.id)}
                                className="group flex cursor-pointer items-center gap-3.5 px-3.5 py-2.5 transition hover:bg-[var(--hover-bg)]"
                              >
                                <div className="relative h-9 w-12 shrink-0 overflow-hidden rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                                  {thumb ? (
                                    <img
                                      src={convertFileSrc(thumb)}
                                      alt=""
                                      loading="lazy"
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                                      {isTemp ? (
                                        <ImageIcon className="h-3.5 w-3.5" />
                                      ) : (
                                        <Film className="h-3.5 w-3.5" />
                                      )}
                                    </div>
                                  )}
                                  {!isTemp && (
                                    <span
                                      className="absolute inset-x-0 top-0 h-[2px]"
                                      style={{ backgroundColor: accent.color }}
                                    />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                                    {roll.title}
                                  </div>
                                  <div className="truncate text-[11.5px] text-[var(--text-muted)]">
                                    {isTemp
                                      ? roll.formats.length
                                        ? `格式：${roll.formats.join(" / ")}`
                                        : "本地照片"
                                      : [roll.filmStock, roll.camera, roll.lens, roll.labName]
                                          .filter(Boolean)
                                          .join(" · ") || "未填写胶卷/器材信息"}
                                  </div>
                                </div>
                                <span className="hidden shrink-0 font-mono tabular-nums text-[11.5px] text-[var(--text-secondary)] sm:inline">
                                  {isPending ? "—" : `${roll.pickedCount}/${roll.totalPhotos}`}
                                </span>
                                <span
                                  className={`shrink-0 rounded-md border px-2.5 py-[3px] text-[11px] leading-tight font-medium ${
                                    isTemp
                                      ? "border-[#0A84FF]/35 bg-[#0A84FF]/12 text-[#0A84FF]"
                                      : isPending
                                      ? "border-[#E8A849]/35 bg-[#E8A849]/15 text-[#C68620]"
                                      : roll.status === "archived"
                                      ? "border-[#34C759]/30 bg-[#34C759]/15 text-[#22A346]"
                                      : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                                  }`}
                                >
                                  {isTemp
                                    ? "照片"
                                    : isPending
                                    ? "待导入"
                                    : roll.status === "archived"
                                    ? "已归档"
                                    : "选片中"}
                                </span>
                                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                                  {!isTemp && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setEditingRoll(roll);
                                      }}
                                      title="编辑项目信息"
                                      className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--active-bg)] hover:text-[var(--text-primary)]"
                                    >
                                      <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                                    </button>
                                  )}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleDeleteRoll(roll);
                                    }}
                                    title="仅从 Flimini 移除（绝不删除硬盘原片）"
                                    className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--active-bg)] hover:text-[#E5484D]"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ) : homeViewMode === "small" ? (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                        {sec.items.map((roll) => {
                          const accent = getBrandAccent(roll.filmStock);
                          const isPending = roll.status === "pending";
                          const isTemp = roll.status === "temp";
                          const thumb = roll.coverThumbs[0];
                          return (
                            <div
                              key={roll.id}
                              onClick={() => setOpenRollId(roll.id)}
                              className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition hover:border-[var(--border-strong)]"
                            >
                              {!isTemp && (
                                <div
                                  className="h-[2px] w-full opacity-90"
                                  style={{ backgroundColor: accent.color }}
                                />
                              )}
                              <div className="relative aspect-[16/10] w-full overflow-hidden bg-[var(--bg-canvas)]">
                                {thumb ? (
                                  <img
                                    src={convertFileSrc(thumb)}
                                    alt=""
                                    loading="lazy"
                                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                                  />
                                ) : (
                                  <div className="flex h-full w-full items-center justify-center text-[var(--text-muted)]">
                                    {isTemp ? (
                                      <ImageIcon className="h-5 w-5" />
                                    ) : (
                                      <Film className="h-5 w-5" />
                                    )}
                                  </div>
                                )}
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteRoll(roll);
                                  }}
                                  title="仅从 Flimini 移除（绝不删除硬盘原片）"
                                  className="absolute top-1.5 right-1.5 rounded-md bg-black/65 p-1 text-white/80 opacity-0 backdrop-blur-sm transition group-hover:opacity-100 hover:text-[#FF453A]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="flex flex-col gap-1 p-3">
                                <div className="truncate text-[12px] font-medium text-[var(--text-primary)]">
                                  {roll.title}
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                                  <span className="truncate">
                                    {isTemp
                                      ? "照片"
                                      : roll.filmStock || (isPending ? "待导入" : "未标胶卷")}
                                  </span>
                                  {!isPending && (
                                    <span className="shrink-0 font-mono tabular-nums">
                                      {roll.pickedCount}/{roll.totalPhotos}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                        {sec.items.map((roll) => {
                          const accent = getBrandAccent(roll.filmStock);
                          const isPending = roll.status === "pending";
                          const isTemp = roll.status === "temp";
                          const pickedPct =
                            roll.totalPhotos > 0
                              ? Math.round((roll.pickedCount / roll.totalPhotos) * 100)
                              : 0;
                          return (
                            <div
                              key={roll.id}
                              onClick={() => {
                                setOpenRollId(roll.id);
                              }}
                              className="metal-bevel group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] transition duration-200 hover:border-[var(--border-strong)]"
                            >
                              {!isTemp && (
                                <div
                                  className="h-[2px] w-full opacity-90"
                                  style={{ backgroundColor: accent.color }}
                                />
                              )}

                              {!isPending && (
                                <div className="relative h-28 w-full overflow-hidden border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                                  {roll.coverThumbs.length === 1 ? (
                                    <img
                                      src={convertFileSrc(roll.coverThumbs[0])}
                                      alt=""
                                      loading="lazy"
                                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                                    />
                                  ) : roll.coverThumbs.length > 1 ? (
                                    <div className="grid h-full w-full grid-cols-3 gap-[2px] bg-[var(--bg-canvas)]">
                                      {[0, 1, 2].map((idx) => {
                                        const thumb = roll.coverThumbs[idx];
                                        return thumb ? (
                                          <div key={thumb} className="overflow-hidden bg-[var(--bg-elevated)]">
                                            <img
                                              src={convertFileSrc(thumb)}
                                              alt=""
                                              loading="lazy"
                                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                                            />
                                          </div>
                                        ) : (
                                          <div key={idx} className="h-full w-full bg-[var(--bg-elevated)]" />
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center text-[12px] text-[var(--text-muted)]">
                                      {cacheProgress[roll.id]
                                        ? `后台缓存中 ${cacheProgress[roll.id].done}/${cacheProgress[roll.id].total}`
                                        : "点击打开"}
                                    </div>
                                  )}
                                  {cacheProgress[roll.id] && (
                                    <div className="absolute right-2 bottom-2 rounded-md border border-white/[0.1] bg-black/80 px-2 py-0.5 tabular-nums text-[11px] text-[#ECECEF] backdrop-blur-md">
                                      生成预览 {cacheProgress[roll.id].done}/{cacheProgress[roll.id].total}
                                    </div>
                                  )}
                                </div>
                              )}

                              <div className="flex flex-1 flex-col p-3.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <h3 className="truncate text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
                                      {roll.title}
                                    </h3>
                                    <p className="mt-0.5 truncate font-mono text-[11.5px] text-[var(--text-secondary)]">
                                      {isTemp
                                        ? roll.formats.join(" / ") || "本地图片"
                                        : roll.filmStock || "未标明胶卷型号"}
                                    </p>
                                  </div>
                                  <span
                                    className={`shrink-0 rounded-md border px-2.5 py-[3px] text-[11px] leading-tight font-medium ${
                                      isTemp
                                        ? "border-[#0A84FF]/35 bg-[#0A84FF]/12 text-[#0A84FF]"
                                        : isPending
                                        ? "border-[#E8A849]/35 bg-[#E8A849]/15 text-[#C68620]"
                                        : roll.status === "archived"
                                        ? "border-[#34C759]/30 bg-[#34C759]/15 text-[#22A346]"
                                        : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]"
                                    }`}
                                  >
                                    {isTemp
                                      ? "照片"
                                      : isPending
                                      ? "待导入"
                                      : roll.status === "archived"
                                      ? "已归档"
                                      : "选片中"}
                                  </span>
                                </div>

                                {!isTemp && (
                                  <div className="mt-2.5 space-y-1 text-[12px] text-[var(--text-secondary)]">
                                    {(roll.camera || roll.lens) && (
                                      <div className="flex items-center gap-1.5 truncate">
                                        <Camera className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
                                        <span className="truncate">
                                          {[roll.camera, roll.lens].filter(Boolean).join(" · ")}
                                        </span>
                                      </div>
                                    )}
                                    {roll.labName && (
                                      <div className="flex items-center gap-1.5 truncate">
                                        <Store className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.5} />
                                        <span className="truncate">{roll.labName}</span>
                                      </div>
                                    )}
                                    {roll.sceneNotes && (
                                      <p className="line-clamp-2 pt-0.5 text-[12px] text-[var(--text-muted)]">
                                        {roll.sceneNotes}
                                      </p>
                                    )}
                                  </div>
                                )}

                                {!isPending && roll.totalPhotos > 0 && (
                                  <div className="mt-3">
                                    <div className="h-[2px] w-full overflow-hidden rounded-full bg-[var(--border-subtle)]">
                                      <div
                                        style={{ width: `${pickedPct}%` }}
                                        className="h-full bg-[#34C759]/85 transition-all duration-300"
                                      />
                                    </div>
                                  </div>
                                )}

                                <div className="mt-auto flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5 text-[12px]">
                                  {isPending ? (
                                    <span className="flex items-center gap-1.5 font-medium text-[var(--text-primary)]">
                                      <FolderOpen className="h-3.5 w-3.5 text-[#E8A849]" strokeWidth={1.5} />
                                      关联照片文件夹
                                    </span>
                                  ) : (
                                    <span
                                      title={roll.formats.length ? `扫描格式：${roll.formats.join(" / ")}` : undefined}
                                      className="tabular-nums font-mono text-[12px] text-[var(--text-primary)]"
                                    >
                                      {roll.pickedCount}/{roll.totalPhotos}
                                    </span>
                                  )}

                                  <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                                    {!isTemp && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setEditingRoll(roll);
                                        }}
                                        title="编辑胶卷型号、机身、镜头与名称"
                                        className="rounded-md p-1 text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
                                      >
                                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.5} />
                                      </button>
                                    )}
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleDeleteRoll(roll);
                                      }}
                                      title="仅从 Flimini 档案移除（绝不删除硬盘原片）"
                                      className="rounded-md p-1 text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[#E5484D]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
            </div>
          )}
        </section>
      </main>
      </div>

      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-chrome)] px-3 text-[11.5px] text-[var(--text-muted)] select-none">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex items-center gap-1.5 truncate">
            <CheckCircle2 className="h-3 w-3 shrink-0 text-[#34C759]/85" strokeWidth={1.8} />
            <span className="truncate">{libraryConfig?.libraryRoot || "未设置胶片总库"}</span>
          </span>
          <span className="tabular-nums">
            {counts.projects} 个项目{counts.temp > 0 ? ` · ${counts.temp} 组照片` : ""} · {counts.favorites} 张精选
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex items-center gap-1 rounded px-1.5 py-0.2 transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
          >
            <Command className="h-2.5 w-2.5" />
            <span>命令面板</span>
            <kbd className="font-mono text-[11px] opacity-75">Ctrl+K</kbd>
          </button>
          <span className="font-mono text-[11px]">v{coreStatus?.version ?? "0.1.0"}</span>
        </div>
      </footer>

      {paletteOpen && (
        <CommandPalette commands={paletteCommands} onClose={() => setPaletteOpen(false)} />
      )}

      {showLibraryModal && libraryConfig && (
        <LibrarySetupModal
          config={libraryConfig}
          isFirstRun={!libraryConfig.libraryRoot}
          onClose={() => setShowLibraryModal(false)}
          onSaved={(root) => {
            setLibraryConfig({ ...libraryConfig, libraryRoot: root });
            showToast(`胶片总库已设为：${root}`);
          }}
          onImportDiscovered={handleImportDiscoveredInLibrary}
        />
      )}

      {showNewRoll && (
        <NewRollModal
          history={historyOptions}
          onClose={() => setShowNewRoll(false)}
          onSubmit={handleCreateRoll}
        />
      )}

      {importState && (
        <ImportModal
          folders={importState.folders}
          libraryRoot={libraryConfig?.libraryRoot ?? null}
          pendingRolls={pendingRolls}
          history={historyOptions}
          initialBindRollId={importState.bindRollId}
          onClose={() => setImportState(null)}
          onImportSingle={handleImportFolder}
          onImportBatch={handleImportBatch}
        />
      )}

      {editingRoll && (
        <EditRollModal
          roll={editingRoll}
          history={historyOptions}
          onClose={() => setEditingRoll(null)}
          onSaved={() => {
            refreshRolls();
            showToast("胶卷档案信息已更新");
          }}
        />
      )}

      {confirmAction && (
        <div
          onClick={() => setConfirmAction(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-white/[0.12] bg-[#1E1E22] p-5 shadow-2xl"
          >
            <h3 className="text-[15px] font-semibold text-[#F5F5F7]">{confirmAction.title}</h3>
            <p className="mt-2 text-[12.5px] leading-relaxed text-[#A1A1A6]">
              {confirmAction.desc}
            </p>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-full border border-white/[0.12] px-4 py-1.5 text-[12px] text-[#A1A1A6] transition hover:bg-white/[0.06] hover:text-white"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  await fn();
                }}
                className="rounded-full bg-[#FF453A] px-4 py-1.5 text-[12px] font-medium text-white transition hover:bg-[#FF453A]/90"
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}

      {settingsTab && (
        <SettingsModal
          initialTab={settingsTab}
          theme={theme}
          onChangeTheme={setTheme}
          settings={appSettings}
          onChangeSettings={handleUpdateSettings}
          libraryConfig={libraryConfig}
          onLibraryRootSaved={(root) => {
            if (libraryConfig) setLibraryConfig({ ...libraryConfig, libraryRoot: root });
            showToast(`胶片总库已设为：${root}`);
          }}
          onImportDiscovered={handleImportDiscoveredInLibrary}
          onOpenWelcomeGuide={() => setShowWelcomeGuide(true)}
          coreVersion={coreStatus?.version ?? "0.1.0"}
          onClose={() => setSettingsTab(null)}
        />
      )}

      {showWelcomeGuide && !showLibraryModal && (
        <WelcomeGuideModal onClose={handleCloseWelcomeGuide} />
      )}

      {dragOverlay}

      {toast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full border border-white/[0.12] bg-[#242428]/95 px-4 py-2 text-[12px] text-[#F5F5F7] shadow-xl backdrop-blur-md">
          {toast}
        </div>
      )}
    </div>
  );
}
