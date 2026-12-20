import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Download,
  Eye,
  FolderOpen,
  HardDrive,
  Info,
  Keyboard,
  Palette,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  X,
} from "lucide-react";
import { AppSettings, DEFAULT_APP_SETTINGS } from "../settings";
import { THEME_PRESETS, ThemeId } from "../theme";
import { FolderInspectResult, LibraryConfig, SetLibraryResult } from "../types";

export type SettingsTab =
  | "general"
  | "culling"
  | "library"
  | "export"
  | "shortcuts"
  | "about";

interface SettingsModalProps {
  initialTab?: SettingsTab;
  theme: ThemeId;
  onChangeTheme: (theme: ThemeId) => void;
  settings: AppSettings;
  onChangeSettings: (next: AppSettings) => void;
  libraryConfig: LibraryConfig | null;
  onLibraryRootSaved: (newRoot: string) => void;
  onImportDiscovered?: (folders: FolderInspectResult[]) => Promise<void>;
  coreVersion?: string;
  onClose: () => void;
}

const CATEGORIES: { id: SettingsTab; label: string; icon: typeof Settings }[] = [
  { id: "general", label: "常用与外观", icon: Palette },
  { id: "culling", label: "选片与放大镜", icon: Eye },
  { id: "library", label: "胶片总库与存储", icon: HardDrive },
  { id: "export", label: "导出与印样默认", icon: Download },
  { id: "shortcuts", label: "快捷键速查", icon: Keyboard },
  { id: "about", label: "关于与开源许可", icon: Info },
];

const SHORTCUTS_LIST = [
  { group: "全局与布局", key: "Ctrl + K", desc: "打开全局命令面板（搜项目 / 切清单 / 快捷命令）" },
  { group: "全局与布局", key: "Ctrl + ,", desc: "打开设置中心" },
  { group: "全局与布局", key: "Ctrl + B", desc: "展开 / 收起左侧边栏（选片台快速切项目）" },
  { group: "全局与布局", key: "Ctrl + J", desc: "展开 / 收起底部 35mm 电影胶片带" },
  { group: "全局与布局", key: "E", desc: "展开 / 收起右侧调色与裁剪面板" },
  { group: "选片与标记", key: "← / →", desc: "上一张 / 下一张" },
  { group: "选片与标记", key: "P / X / U", desc: "精选 / 未选 / 清除标记（待选）" },
  { group: "选片与标记", key: "1 ~ 5 / 0", desc: "打 1～5 星 / 清除星级" },
  { group: "选片与标记", key: "Ctrl / Shift + 点击", desc: "底片带多选 / 区间连选" },
  { group: "看图视图", key: "左键长按 / Space", desc: "放大镜查焦点（滚轮调倍率）" },
  { group: "看图视图", key: "G / C / Y", desc: "网格视图 / 多图对比 / 原图前后对比" },
  { group: "看图视图", key: "O / S / F", desc: "熄灯模式 / 幻灯机放映 / 全屏看图" },
  { group: "编辑与导出", key: "L / R / \\", desc: "逆时针旋转 / 顺时针旋转 / 按住对比原片" },
  { group: "编辑与导出", key: "Ctrl + Z / Ctrl + E", desc: "撤销上一步 / 批量导出照片" },
];

const OPEN_SOURCE_CREDITS = [
  { name: "Tauri v2 & WebView Runtime", license: "MIT / Apache-2.0" },
  { name: "React & React DOM", license: "MIT" },
  { name: "Lucide Icons", license: "ISC" },
  { name: "image / fast_image_resize / rayon / rusqlite / ab_glyph", license: "MIT / Apache-2.0" },
  { name: "tract-onnx & Orientation Model v2", license: "MIT / Apache-2.0" },
  { name: "IBM Plex Sans / Mono & DM Serif Display", license: "SIL OFL 1.1" },
  { name: "cssparser / selectors / option-ext (Unmodified)", license: "MPL-2.0" },
];

function SettingRow({
  title,
  desc,
  children,
}: {
  title: string;
  desc: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-[var(--border-subtle)] py-3.5 last:border-0">
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-[var(--text-primary)]">{title}</div>
        <div className="mt-0.5 text-[11.5px] leading-relaxed text-[var(--text-muted)]">{desc}</div>
      </div>
      <div className="shrink-0 pt-0.5">{children}</div>
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 rounded-full transition-colors ${
        checked ? "bg-[#0A84FF]" : "bg-white/[0.14]"
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-4 left-0.5" : "translate-x-0 left-0.5"
        }`}
      />
    </button>
  );
}

export default function SettingsModal({
  initialTab = "general",
  theme,
  onChangeTheme,
  settings,
  onChangeSettings,
  libraryConfig,
  onLibraryRootSaved,
  onImportDiscovered,
  coreVersion = "0.1.0",
  onClose,
}: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [query, setQuery] = useState("");
  const [rootInput, setRootInput] = useState(
    libraryConfig?.libraryRoot || libraryConfig?.suggestedDefault || "D:\\FliminiLibrary"
  );
  const [savingRoot, setSavingRoot] = useState(false);
  const [rootNotice, setRootNotice] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<FolderInspectResult[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onClose]);

  const update = <K extends keyof AppSettings>(key: K, val: AppSettings[K]) => {
    onChangeSettings({ ...settings, [key]: val });
  };

  const q = query.trim().toLowerCase();
  const matches = (keywords: string) => !q || keywords.toLowerCase().includes(q);

  const handleBrowseRoot = async () => {
    const picked = await open({ directory: true, multiple: false, title: "选择胶片总库根目录" });
    if (picked && typeof picked === "string") {
      setRootInput(picked);
    }
  };

  const handleSaveRoot = async () => {
    if (!rootInput.trim()) return;
    setSavingRoot(true);
    setRootNotice(null);
    try {
      const res = await invoke<SetLibraryResult>("set_library_root", {
        rootPath: rootInput.trim(),
      });
      onLibraryRootSaved(res.libraryRoot);
      const found = res.discoveredUnindexed ?? [];
      setDiscovered(found);
      setRootNotice(
        found.length > 0
          ? `总库已更新，并检测到 ${found.length} 个未纳管胶卷文件夹`
          : "胶片总库路径已保存"
      );
    } catch (err) {
      setRootNotice(`保存失败：${String(err)}`);
    } finally {
      setSavingRoot(false);
    }
  };

  const filteredShortcuts = useMemo(
    () =>
      SHORTCUTS_LIST.filter(
        (s) =>
          !q ||
          `${s.group} ${s.key} ${s.desc}`.toLowerCase().includes(q)
      ),
    [q]
  );

  const showSection = (tab: SettingsTab) => Boolean(q) || activeTab === tab;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-5 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[min(660px,calc(100vh-40px))] w-full max-w-[920px] flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-2xl"
      >
        <div className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] px-5">
          <div className="flex items-center gap-2">
            <Settings className="h-4 w-4 text-[#E8A849]" />
            <h2 className="text-[14.5px] font-semibold text-[var(--text-primary)]">设置</h2>
            <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              Ctrl+,
            </span>
          </div>

          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索设置项（如：主题 / 放大镜 / 导出 / 快捷键 / 总库）..."
              className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] pr-3 pl-8 text-[12px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[#0A84FF]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeSettings({ ...DEFAULT_APP_SETTINGS })}
              title="恢复全部偏好设置为默认值"
              className="flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--hover-bg)] px-2.5 text-[11px] text-[var(--text-secondary)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
              重置默认
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-full text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-1 overflow-hidden">
          <aside className="w-[188px] shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-chrome)] p-2.5">
            <div className="space-y-0.5">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = !q && activeTab === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setActiveTab(cat.id);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12.5px] font-medium transition ${
                      active
                        ? "bg-[#0A84FF]/20 text-white"
                        : "text-[var(--text-secondary)] hover:bg-white/[0.05] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${active ? "text-[#64B5FF]" : "text-[var(--text-muted)]"}`} />
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="flex-1 overflow-y-auto px-7 py-5">
            {showSection("general") && (
              <section className="mb-7">
                <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-[var(--text-muted)] uppercase">
                  常用与外观
                </h3>
                {matches("主题 配色 深黑 浅白 米白 深灰 theme appearance") && (
                  <SettingRow
                    title="界面主题配色"
                    desc="切换工作台与项目库的整体明暗材质，实时生效。"
                  >
                    <div className="flex items-center gap-1.5">
                      {THEME_PRESETS.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => onChangeTheme(t.id)}
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] transition ${
                            theme === t.id
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          }`}
                        >
                          <span
                            style={{ backgroundColor: t.swatch }}
                            className="h-3 w-3 rounded-full border border-white/25"
                          />
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
                {matches("侧边栏 默认展开 首页 布局 sidebar ctrl+b") && (
                  <SettingRow
                    title="启动时默认展开左侧边栏"
                    desc="关闭后首页将以极简无边栏模式打开，随时可按 Ctrl+B 展开。"
                  >
                    <ToggleSwitch
                      checked={settings.defaultSidebarOpen}
                      onChange={(v) => update("defaultSidebarOpen", v)}
                    />
                  </SettingRow>
                )}
                {matches("底片带 底部 胶片带 默认显示 filmstrip ctrl+j") && (
                  <SettingRow
                    title="进入选片台默认显示底部 35mm 胶片带"
                    desc="关闭后看竖图垂直视野更大，随时可按 Ctrl+J 切换显示。"
                  >
                    <ToggleSwitch
                      checked={settings.defaultBottomPanel}
                      onChange={(v) => update("defaultBottomPanel", v)}
                    />
                  </SettingRow>
                )}
              </section>
            )}

            {showSection("culling") && (
              <section className="mb-7">
                <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-[var(--text-muted)] uppercase">
                  选片与放大镜
                </h3>
                {matches("自动前进 选片 保留 废片 星级 auto advance") && (
                  <SettingRow
                    title="选片自动前进（Auto-Advance）"
                    desc="按 P 精选、X 未选或 1～5 打星后，自动跳转到下一张底片。"
                  >
                    <ToggleSwitch
                      checked={settings.autoAdvance}
                      onChange={(v) => update("autoAdvance", v)}
                    />
                  </SettingRow>
                )}
                {matches("放大镜 观片镜 方形 圆形 loupe shape") && (
                  <SettingRow
                    title="放大镜外观形状"
                    desc="按住左键或 Space 查焦点时使用的取景镜框样式。"
                  >
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: "square", label: "方形镜框" },
                          { id: "circle", label: "圆形镜框" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => update("loupeShape", opt.id)}
                          className={`rounded-lg border px-3 py-1 text-[11.5px] transition ${
                            settings.loupeShape === opt.id
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
                {matches("放大镜 倍率 缩放 zoom loupe") && (
                  <SettingRow
                    title="默认放大镜倍率"
                    desc="打开选片台时的初始查焦点倍率（看图时仍可用鼠标滚轮随时微调）。"
                  >
                    <div className="flex items-center gap-1">
                      {([2.5, 4, 6, 8] as const).map((z) => (
                        <button
                          key={z}
                          type="button"
                          onClick={() => update("defaultLoupeZoom", z)}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-[11.5px] transition ${
                            settings.defaultLoupeZoom === z
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {z}×
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
                {matches("幻灯机 风格 转盘 禄来 哈苏 projector style") && (
                  <SettingRow
                    title="幻灯机放映风格"
                    desc="选择幻灯机的过片样式与切换效果。"
                  >
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: "carousel", label: "经典转盘" },
                          { id: "rollei", label: "禄来双镜" },
                          { id: "hasselblad", label: "哈苏中画幅" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => update("projectorStyle", opt.id)}
                          className={`rounded-lg border px-2.5 py-1 text-[11.5px] transition ${
                            settings.projectorStyle === opt.id
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
                {matches("幻灯机 音效 声音 风扇 静音 projector sound") && (
                  <SettingRow
                    title="幻灯机物理机械音效"
                    desc="开启散热风扇轻柔低鸣与每次过片的机械换片声（放映时按 M 可随时静音）。"
                  >
                    <ToggleSwitch
                      checked={settings.projectorSound}
                      onChange={(v) => update("projectorSound", v)}
                    />
                  </SettingRow>
                )}
                {matches("幻灯片 放映 间隔 播放 slideshow") && (
                  <SettingRow
                    title="60fps 全屏幻灯片默认播放间隔"
                    desc="按 S 进入全屏放映时每张照片的自动停留时长。"
                  >
                    <div className="flex items-center gap-1">
                      {([2, 3, 4, 5] as const).map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => update("slideshowIntervalSec", sec)}
                          className={`rounded-lg border px-2.5 py-1 text-[11.5px] transition ${
                            settings.slideshowIntervalSec === sec
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {sec} 秒
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
              </section>
            )}

            {showSection("library") && (
              <section className="mb-7">
                <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-[var(--text-muted)] uppercase">
                  胶片总库与存储
                </h3>
                {matches("总库 路径 目录 文件夹 library root storage") && (
                  <div className="border-b border-[var(--border-subtle)] py-3.5">
                    <div className="text-[13px] font-medium text-[var(--text-primary)]">胶片总库根目录</div>
                    <div className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                      所有校验转移的胶片卷与默认导出文件夹都将归档于此目录下。
                    </div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <input
                        type="text"
                        value={rootInput}
                        onChange={(e) => setRootInput(e.target.value)}
                        className="h-8 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 font-mono text-[11.5px] text-[var(--text-primary)] outline-none focus:border-[#0A84FF]"
                      />
                      <button
                        type="button"
                        onClick={handleBrowseRoot}
                        className="flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-white/[0.05] px-3 text-[11.5px] text-[var(--text-primary)] hover:bg-[var(--hover-bg)]"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        浏览
                      </button>
                      <button
                        type="button"
                        disabled={savingRoot}
                        onClick={handleSaveRoot}
                        className="h-8 rounded-lg bg-[#0A84FF] px-3.5 text-[11.5px] font-medium text-white hover:bg-[#0A84FF]/90 disabled:opacity-45"
                      >
                        {savingRoot ? "保存中..." : "应用路径"}
                      </button>
                    </div>
                    {rootNotice && (
                      <div className="mt-2 flex items-center justify-between rounded-lg bg-[#30D158]/12 px-3 py-1.5 text-[11.5px] text-[#30D158]">
                        <span>{rootNotice}</span>
                        {discovered.length > 0 && onImportDiscovered && (
                          <button
                            type="button"
                            onClick={async () => {
                              await onImportDiscovered(discovered);
                              setDiscovered([]);
                              setRootNotice("已一键纳管所有既有胶卷文件夹");
                            }}
                            className="rounded bg-[#30D158] px-2 py-0.5 text-[11px] font-medium text-black"
                          >
                            一键纳管 ({discovered.length})
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
                {matches("导入 转移 复制 原地 只读 import transfer") && (
                  <SettingRow
                    title="导入本地文件夹默认方式"
                    desc="「安全转移」会先逐张字节校验再清理原目录，防止误删丢片。"
                  >
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: "move", label: "校验转移" },
                          { id: "copy", label: "复制入库" },
                          { id: "reference", label: "原地只读" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => update("defaultTransferMode", opt.id)}
                          className={`rounded-lg border px-2.5 py-1 text-[11.5px] transition ${
                            settings.defaultTransferMode === opt.id
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
              </section>
            )}

            {showSection("export") && (
              <section className="mb-7">
                <h3 className="mb-2 text-[11px] font-semibold tracking-[0.1em] text-[var(--text-muted)] uppercase">
                  导出与印样默认
                </h3>
                {matches("导出 格式 jpg png export format") && (
                  <SettingRow
                    title="默认导出图像格式"
                    desc="JPG 体积轻便适合分享与发图，PNG 为无损压缩适合打印留档。"
                  >
                    <div className="flex items-center gap-1.5">
                      {(["jpg", "png"] as const).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => update("defaultExportFormat", fmt)}
                          className={`rounded-lg border px-3 py-1 font-mono text-[11.5px] uppercase transition ${
                            settings.defaultExportFormat === fmt
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {fmt}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
                {matches("导出 画质 质量 quality jpg") && (
                  <SettingRow
                    title="默认 JPG 压缩画质"
                    desc="推荐 95%，在细节保真度与文件体积之间取得最佳平衡。"
                  >
                    <div className="flex items-center gap-1">
                      {([85, 92, 95, 100] as const).map((qual) => (
                        <button
                          key={qual}
                          type="button"
                          onClick={() => update("defaultExportQuality", qual)}
                          className={`rounded-lg border px-2.5 py-1 font-mono text-[11.5px] transition ${
                            settings.defaultExportQuality === qual
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          {qual}%
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
                {matches("exif 器材 胶卷 写入 元数据") && (
                  <SettingRow
                    title="导出时默认自动补写胶卷与器材 EXIF"
                    desc="将相机机身、镜头、胶卷型号写入导出图片 EXIF，方便发图平台自动识别。"
                  >
                    <ToggleSwitch
                      checked={settings.defaultWriteExif}
                      onChange={(v) => update("defaultWriteExif", v)}
                    />
                  </SettingRow>
                )}
                {matches("印样 纸底色 接触印样 contact sheet paper") && (
                  <SettingRow
                    title="接触印样默认纸张底色"
                    desc="打开 4K 整卷接触印样大图时的默认背景纸色。"
                  >
                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { hex: "#F7F4EE", label: "米白" },
                          { hex: "#FFFFFF", label: "纯白" },
                          { hex: "#111114", label: "黑色" },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.hex}
                          type="button"
                          onClick={() => update("defaultContactPaper", p.hex)}
                          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11.5px] transition ${
                            settings.defaultContactPaper === p.hex
                              ? "border-[#0A84FF] bg-[#0A84FF]/18 text-white"
                              : "border-[var(--border-subtle)] bg-[var(--bg-chrome)] text-[var(--text-secondary)]"
                          }`}
                        >
                          <span
                            style={{ backgroundColor: p.hex }}
                            className="h-3 w-3 rounded-full border border-white/25"
                          />
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </SettingRow>
                )}
              </section>
            )}

            {showSection("shortcuts") && filteredShortcuts.length > 0 && (
              <section className="mb-7">
                <h3 className="mb-2.5 text-[11px] font-semibold tracking-[0.1em] text-[var(--text-muted)] uppercase">
                  快捷键速查
                </h3>
                <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  {filteredShortcuts.map((s) => (
                    <div
                      key={`${s.group}-${s.key}`}
                      className="flex items-center justify-between gap-3 border-b border-white/[0.05] px-3.5 py-2 text-[12px] last:border-0"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0 rounded bg-[var(--hover-bg)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                          {s.group}
                        </span>
                        <span className="truncate text-[var(--text-secondary)]">{s.desc}</span>
                      </div>
                      <kbd className="shrink-0 rounded border border-[var(--border-strong)] bg-[var(--hover-bg)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)]">
                        {s.key}
                      </kbd>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {showSection("about") && matches("关于 版本 开源 许可 隐私 about license") && (
              <section className="space-y-4">
                <h3 className="text-[11px] font-semibold tracking-[0.1em] text-[var(--text-muted)] uppercase">
                  关于与开源许可
                </h3>
                <div className="flex items-center gap-3.5">
                  <img
                    src="/flimini-mark.svg"
                    alt="Flimini"
                    className="h-12 w-12 rounded-xl border border-[var(--border-subtle)] bg-[#111114] p-1 shadow-md"
                  />
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-[17px] font-semibold text-[var(--text-primary)]">Flimini</span>
                      <span className="rounded bg-[var(--active-bg)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                        v{coreVersion}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">
                      本地胶片选片、修图、印样与排版工具
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 rounded-xl border border-[#30D158]/25 bg-[#30D158]/[0.06] p-3.5 text-[11.5px] text-[var(--text-secondary)]">
                  <div className="flex items-center gap-1.5 font-medium text-[#30D158]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    原片只读保护与 100% 离线隐私承诺
                  </div>
                  <p className="leading-relaxed text-[var(--text-secondary)]">
                    所有原始底片扫描件严格只读，调色与裁剪以非破坏性参数存储于本地 SQLite；一键智能扶正基于纯离线本地模型运行，零照片上传云端。
                  </p>
                </div>

                <details className="group rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]">
                  <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-[11.5px] font-medium text-[var(--text-secondary)] transition hover:text-[var(--text-primary)] [&::-webkit-details-marker]:hidden">
                    <span>开源组件与字体许可致谢</span>
                    <span className="text-[11px] text-[var(--text-muted)] group-open:hidden">展开查看</span>
                    <span className="hidden text-[11px] text-[var(--text-muted)] group-open:inline">收起</span>
                  </summary>
                  <div className="space-y-1 border-t border-white/[0.05] px-3 py-2.5">
                    {OPEN_SOURCE_CREDITS.map((c) => (
                      <div
                        key={c.name}
                        className="flex items-center justify-between gap-2 border-b border-white/[0.04] pb-1.5 text-[11.5px] last:border-0 last:pb-0"
                      >
                        <span className="truncate text-[var(--text-secondary)]">{c.name}</span>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                          {c.license}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="border-t border-white/[0.05] px-3.5 py-2 text-[11px] leading-relaxed text-[var(--text-muted)]">
                    已对全部 505 个 Rust 与前端依赖完成协议审计，未包含 GPL / AGPL 等传染性许可组件。
                  </p>
                </details>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
