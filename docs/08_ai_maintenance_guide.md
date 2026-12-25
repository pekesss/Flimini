# Flimini 后续 AI 助手接手开发与避坑指南

> 本文档面向所有后续接手 **Flimini** 项目的 AI 助手与开发者。阅读 `AGENTS.md` 了解产品红线与协作流程后，**动工改代码前请务必通读本文档**，避免踩进已经解决过的工程坑或破坏既有全局一致性。

---

## 一、开发启动与提交前验证门禁

1. **项目结构特点**
   - Tauri v2 配置与 Rust 后端位于 `core/`（`core/tauri.conf.json`，**不是** `app/src-tauri/`）。
   - 前端位于 `app/`（React 19 + TypeScript + Vite 6 + Tailwind CSS v4），开发服务固定监听 `http://127.0.0.1:15173`。
   - 官网位于 `website/`，与桌面端独立构建。

2. **推荐开发启动方式**
   - 终端 1（前端热更新）：`pnpm --dir app dev`
   - 终端 2（桌面端宿主）：`cargo run --manifest-path core/Cargo.toml`
   - 改动前端代码会自动热更新；**改动任何 Rust 文件后必须重启 `flimini-core` 进程**才会生效。

3. **每次实质性改动后必跑的三道验证**
   - 前端类型检查与构建：`pnpm --dir app build`（必须 0 报错）
   - Rust 静态检查：`cargo clippy --manifest-path core/Cargo.toml --all-targets`（必须 0 警告）
   - Rust 单元测试：`cargo test --manifest-path core/Cargo.toml`（必须全部通过）

4. **本地测试数据保护**
   - `samples/` 与 `%APPDATA%\com.flimini.app`（SQLite 数据库与预览缓存）属于用户真实测试环境，**严禁随意清空、覆盖或提交到 Git**。
   - 严禁在仓库根目录 `D:\Flimini\` 遗留临时脚本、测试图片或调试日志。

---

## 二、核心架构与前后端一致性铁律

### 1. 调色 / 负片 / 曲线管线必须前后端 1:1 数学同源
- 前端调色单一真相源：`app/src/utils/colorPipeline.ts`（供 WebGL2 GPU `<GradedImage />` 与 SVG `<ColorGradeFilter />` 共用）。
- 后端导出与缩略图渲染：`core/src/export.rs`、`core/src/negative.rs`。
- **铁律**：任何曝光、高光/阴影、自然饱和度、4 通道色调曲线、彩色负片光学密度去色罩（`D = -log10(T / Tbase)`）的公式修改，**必须同步更新前端与 Rust 后端**，并补齐 `cargo test` 数值校验，严禁前端预览与导出成片出现色差。

### 2. 双层渲染缓存避免重复叠滤镜
- Rust 后端在 `update_photo_edit` 时会生成带 FNV-1a 哈希的 `rendered_thumb` 缩略图。
- 前端回退使用 `rendered_thumb` 时必须保留 `usingRenderedThumbFallback` 判断，**严禁对已经烘焙了调色的 `rendered_thumb` 再次叠加 SVG/WebGL 滤镜**。

### 3. 大体积 BMP / TIFF 统一走只读安全解码
- 冲扫店常见 30MB ~ 350MB+ 的 16-bit TIFF / BMP，Rust 侧统一调用 `core/src/cache.rs` 中的 `decode_readonly`（已放宽 `max_alloc` 至 2 GiB 并带友好超限提示），**严禁直接调用默认 `image::open`** 导致内存上限误报错。

### 4. 原片绝对只读
- 任何删除、移除、标记未选（`X` / `Ctrl+X`）、收藏集移出操作，**只能修改 SQLite 记录，绝不可删除硬盘原始照片文件**（仅「移入总库」在逐张字节校验通过后按用户显式选择清理旧目录）。

---

## 三、隐性数据约定（最易“拆东墙补西墙”的高危区）

### 1. 「照片（`status === 'temp'`）」的全局身份边界
- 通过「打开照片（`Ctrl+O`）」或拖入散图打开的记录会以 `status = 'temp'` 持久化在 SQLite `rolls` 表中，并在首页「照片」分区长期展示。
- **禁止**在 `list_rolls` 中重新加回 `WHERE r.status != 'temp'`，也**禁止**在返回首页或切换项目时自动调用 `delete_roll` 清理 `temp` 记录。
- 凡涉及**项目专属操作**（编辑项目信息、标记已归档、追加文件夹、窗口拖放文件夹自动追加到当前项目），**必须同时判断 `!collection && !isTemp`**（`const isTemp = roll.status === "temp"`），否则会把新拖入的文件夹误合并进单张照片记录，或在 `Ctrl+K` 命令面板中暴露错误的编辑入口。

### 2. 双撤销栈与 `Ctrl+V` 调色粘贴规则
- 单张调色/裁剪撤销使用 `editUndoMap[photoId]`（按照片隔离，切换照片互不干扰）。
- 选片标记、旋转、以及未展开编辑栏或批量多选时的 `Ctrl+V` 调色粘贴，走全局 `undoStack`（`UndoEntry.batchEdits`）。
- 粘贴调色参数时必须保留每张照片各自的**旋转角度与裁剪框**，同时清空 `draftEdit` 防止滑块草稿覆盖刚粘贴的参数。
- `Ctrl+C / Ctrl+V` 已通过 `sessionStorage("flimini.copiedColor")` 打通跨项目复制粘贴。

### 3. 选区与筛选状态同步
- 当 `filteredPhotos` 变化（切换全部/精选/未选/星级/文件夹筛选）时，必须自动将 `selectedIds` 收敛为当前可见照片的交集，**严禁对已隐藏的不可见照片执行批量标记、批量粘贴或导出**。

### 4. 批量导入表单原则
- `ImportModal.tsx` 在批量导入多个文件夹时，**禁止默认自动填入上一次历史记录的胶卷/相机/镜头/冲扫店**（极易导致不同卷被批量写错）。默认保持留空逐卷可编辑，并通过可折叠的「批量统一填充」区按需应用；后端 `import_folders_batch` 已支持可选 `items` 逐卷字段。

---

## 四、Windows WebView2 / Tauri v2 工程避坑清单

1. **窗口内组件拖拽严禁使用 HTML5 `draggable / onDrop`**
   - Tauri v2 默认开启了原生外部文件拖放监听，Windows WebView2 会拦截 HTML5 原生拖放导致拖不动。
   - 窗口内部拖拽（例如 `PaperLayoutModal.tsx` 左侧照片拖入纸张、侧栏/底部胶片带拉伸）**必须使用 Pointer Events（`onPointerDown` + `window pointermove / pointerup`）**。

2. **高频拖动（观片器 / 画布平移）必须遵守 120fps 零重渲染原则**
   - `Workbench.tsx` 体积较大（4700+ 行），**严禁在 `pointermove` 中高频 `setState`** 触发全组件 React Re-render。
   - 观片器采用 `requestAnimationFrame` + Ref 直接写 `transform: translate3d(...)`，并在 `pointerdown` 缓存一次 `getBoundingClientRect()`，拖动期间零回流、零重渲染。
   - 移动的浮层上**禁止**使用每帧重算的 SVG `<feGaussianBlur>`、`filter: drop-shadow` 或 `backdrop-blur`，否则在窗口边缘翻转时会明显掉帧。
   - 若拖动期间伴随 React 重渲染（如滚轮调倍率 `loupeZoom`），JSX 初始坐标必须读取实时 Ref（`loupeClientRef.current`），避免闪跳回按下时的旧位置。

3. **`Ctrl + 滚轮` 缩放必须原生 `{ passive: false }` 拦截**
   - WebView2 默认把 `Ctrl + 滚轮` 解释为整页缩放，必须在舞台容器上用 `addEventListener("wheel", ..., { passive: false })` 调用 `e.preventDefault()`。

4. **Windows 下 `font-mono` 中文回退细宋体（SimSun）**
   - 已在 `app/src/index.css` 的 `@theme { --font-mono: ... "Microsoft YaHei UI", "PingFang SC", sans-serif; }` 全局根治。
   - 后续新增样式请直接使用 Tailwind `font-mono`，**不要**在内联样式里写死 `fontFamily: "monospace"`。

5. **多层弹窗的 `Escape` 键与快捷键防穿透**
   - 任意自定义弹窗打开时，务必阻止键盘事件穿透到底层 `Workbench`（`App.tsx` 通过 `externalModalOpen` 传入；有内部取消选中需求的弹窗如 `PaperLayoutModal` 需使用捕获阶段 `addEventListener("keydown", ..., true)` + `stopImmediatePropagation()`）。
   - 所有全局快捷键必须在 `HTMLInputElement / HTMLTextAreaElement / contentEditable` 聚焦时直接放行，绝不拦截输入框原生复制/粘贴/全选。

---

## 五、UI 交互定型与正式命名规范

### 1. 已拍板定型的核心交互（勿擅自推翻）
- **看图与观片器**：
  - `Ctrl + 滚轮`：以光标为中心缩放画布（`50% ~ 800%`），`Ctrl + 0` 复位；
  - `Space + 鼠标左键`：抓手拖动平移画布；
  - **鼠标左键长按**：激活 **Adobe Bridge 弧边纯黑观片器**（全站已取消方镜/圆镜选项）；单图模式隐藏鼠标光标、尖角指向采样点且夹紧在照片矩形内，倍率基于未缩放基础尺寸计算（`Math.max(loupeZoom, stageZoom * 1.5)`）防止与画布缩放双乘失真；对比模式以采样点为中心同步平滑跟随、不翻转跳变，并使用 `<img>` 支持旋转/翻转同步。
- **聚焦视图（`O`）**：顶部、底部操作条、底部胶片带、页脚、左侧目录栏、右侧编辑栏四周全部统一 `opacity-10 hover:opacity-100` 压暗。
- **页面排版（`PaperLayoutModal.tsx`）**：
  - 打开即纯空白纸张（或恢复当前项目已保存草稿），**禁止重新引入预设模板或默认标题文字**；
  - `contain`（完整留白）模式仅保留四角等比缩放圆点，切换纸张或替换照片时自动贴合真实显示比例；`cover`（铺满裁切）模式才显示四边裁切微条；
  - 文字入口在右侧面板，纸面文字无框无蓝底，顶栏提供整体「保存排版（`Ctrl+S`）」。
- **首页布局**：上方「项目」、下方「照片」双分区 + 左侧独立筛选 + 顶栏「大图标 / 小图标 / 列表」三视图切换。
- **主题与留白**：支持 4 套主题，所有新增弹窗与控件必须使用 `var(--bg-*) / var(--text-*) / var(--border-*)` CSS 变量，禁止写死深色硬编码；文字与边框、悬浮卡片与标题之间必须留足呼吸间距。

### 2. 全站正式产品术语表（禁止混回旧口语）
| 应使用（正式） | 禁止使用（已废弃旧称） |
|---|---|
| `照片` / `本地照片` / `打开照片` | `临时图片` / `临时打开` / `本地散图` / `打开图片` |
| `收藏集` | `我的清单` / `清单` |
| `聚焦视图` | `熄灯模式` |
| `待导入` / `关联照片文件夹` | `待冲扫` / `待添加照片` / `关联回片文件夹` |
| `导入照片文件夹` / `关联已有项目` / `新建项目导入` / `项目名称` | `导入回片文件夹` / `认领待冲扫档案` / `作为新胶卷导入` / `胶卷标题` |
| `移入总库` / `复制到总库` / `原地引用` | `安全转移` / `复制到库` / `原地只读` |
| `页面排版` | `A4 纸张排版` / `纸张排版设计工作台` |
| `导出接触印样` | `导出 4K 整卷接触印样大图` / `导出整卷印样大图` |
| `自动校正方向` | `一键离线智能扶正整卷` |
| `生成预览` | `预热` |
| `滑动对比` / `左右对比` | `拉帘分屏` / `左右双图` |
| `全部照片` / `精选照片` / `当前项目` | `整卷` / `保留片` / `本卷` |
| `观片台` | `灯箱` / `灯箱剪片` / `灯箱观片台` |

*(注：真实涉及胶片物理属性的地方仍保留「胶卷型号」「胶片总库」「135 / 120 胶片底片模板」。)*

---

## 六、打包与商业合规提醒（W3 / macOS 上架前必查）

1. **本地离线模型文件**：`ai/models/orientation_model_v2_0.9882.onnx` 因体积被 `.gitignore` 排除，打包 Release 前务必确认本地存在该文件，且与 `core/tauri.conf.json` 中 `bundle.resources` 路径一致。
2. **Windows NSIS 配置**：进入 `W3` 正式打包时，将 `core/tauri.conf.json` 的 `bundle.targets` 收敛为 `["nsis"]`，并补充中文安装向导（`SimpChinese`）与 WebView2 引导配置。
3. **开源协议红线**：本项目为闭源商业软件，引入任何新 Rust crate 或 npm 依赖前必须核查协议，**严禁 GPL / AGPL / LGPL 静态传染依赖**（已有审计基线见 `docs/07_license_audit.md`）。
4. **交接台账**：完成任何实质性改动后，务必在 `docs/tasks/TASK_BOARD.md` 追加交接日志，并同步勾选 `docs/tasks/SCHEDULE.md`。
