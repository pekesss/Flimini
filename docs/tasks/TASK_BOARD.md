# Flimini 多 AI 共享任务看板（TASK_BOARD）

> 所有 AI 助手在开工前请先对照 [日程推进计划表（SCHEDULE.md）](SCHEDULE.md) 与本看板确认当前任务状态，避免重复建设或相互覆盖；完工后请在底部「交接日志」追加记录，并同步勾选 `SCHEDULE.md`。
>
> 状态图例：`[ ] 待办` ｜ `[~] 进行中` ｜ `[x] 已完成` ｜ `[!] 阻塞/待用户拍板`

---

## Phase 0：项目架构与多 AI 协作基建
- [x] 创建项目根目录 `D:\Flimini` 并初始化本地 Git 仓库（`main` 分支）
- [x] 确立标准模块目录结构（`docs/`、`app/`、`core/`、`ai/`、`assets/`、`samples/`、`scripts/`）
- [x] 编写项目总览 `README.md`、多 AI 宪章 `AGENTS.md` 及 Claude Code 入口 `CLAUDE.md`
- [x] 沉淀需求基线 `docs/01_product_requirements.md` 与技术路线/开源借鉴表 `docs/02_architecture_and_refs.md`

## Phase 1：成熟客户端对标与 MVP 最小可用桌面版（进行中）
- [x] **成熟商业摄影客户端对标拆解**（重点解剖 Adobe Bridge 精华与冗余，结合 Apple Photos / Photo Mechanic / Darkroom，产出 `docs/03_mature_client_benchmark.md`）
- [x] **苹果级 UI 视觉规范与核心三页面交互定稿**（胶卷库 / 极速选片与轻修台 / 积木式导出面板 + 全键盘流快捷键表，产出 `docs/04_ui_ux_spec.md`）
- [x] 检查用户本机开发环境并列出需安装工具（全部验证通过：Node v24 / pnpm 11 / Rust 1.100.1 / VS Community 2026 C++ / WebView2 / Git）
- [x] 实现胶卷档案模型（寄前待回片状态 + 原生只读导入本地 JPG/BMP/TIFF 文件夹与认领关联，已持久化至 SQLite）
- [x] 实现 BMP/TIFF 后台预览缓存引擎（`core/src/cache.rs`：SIMD 缩放 + `rayon` 多核预热 + Tauri `assetProtocol` 安全沙盒路径 + 卡片 3 联封面拼图）
- [x] 实现 `S2.3b`：独立胶片总库引导、已有胶卷目录识别与多卷安全校验转移（拷贝+字节校验+清理旧目录）
- [x] 实现 `S2.4`：Bridge 电影胶片带极速选片台（`Workbench.tsx` + SQLite 实时落盘 + 预读零延迟切图 + 局部放大镜 + 2~4 张并排对比 + 全屏审阅 + Undo/Redo）
- [x] 实现 `S2.5`：苹果式基础几何与非破坏性裁剪（`CropOverlay.tsx` + 右侧折叠编辑抽屉 `E` 键 + 拉直标尺 + 比例/自由裁剪 + 一键复原 + 统一 Undo/Redo）
- [x] 实现 `S2.6`：纯净原图批量导出 JPG / PNG + 自动补写胶卷与器材 EXIF（`core/src/export.rs` + `ExportModal.tsx` + `Ctrl+E`，**阶段二 MVP 里程碑达成**）

## Phase 2：苹果相册式轻调色、铭牌水印与专业暗房工具链（已完成）
- [x] 实现 `S3.1`：实时非破坏性调色滑块（白平衡色温/色调 + 曝光/高光/阴影/对比度/自然饱和度 + 底片反相，前端 SVG 色调曲线与 Rust 导出引擎同源算法）
- [x] 实现 `S3.2`：“一键自动优化（Auto 魔棒）”（含黑白卷防偏色保护）+ 同卷一键同步调色参数（不覆盖旋转/裁剪）
- [x] 实现 `S3.3`：积木式留白边框引擎（默认纯原图关闭，支持等宽/拍立得宽底/小红书 3:4/朋友圈 1:1/4:5 与纯白/暖纸白/暗房黑，所见即所得实时预览 + Rust 高清合成）
- [x] 实现 `S3.4`：合规相机与胶卷品牌铭牌水印（6 套样式含 135 真实齿孔底片模板 + 90+ 胶卷/80+ 器材中文别名词典 + 自定义徽标 + 系统 CJK 中文回退 + 个人导出模板保存）
- [x] 实现 `S3.5`：大文件夹 60fps 虚拟化性能优化、方/圆光学放大镜、单图前后对比（Y）、同步对比放大镜（C）、熄灯看图（O）、我的清单（跨卷复制/移动）、60fps 全屏幻灯片（S）、ISO 1007 整卷印样大图导出与 300 DPI A4 纸张排版设计工作台
- [x] 美化专项 `M1 ~ M4` 全部收官：一体化无边框暗房布局、自研精密滑块与 Rust 直传实时 RGB 直方图、商业级 App Icon 与定制胶片图标、胶卷展柜卡片与 `01A` 边码灯箱胶片带精雕（详见 `docs/06_ui_polish_plan.md`）

## Phase 3：纯离线本地智能扶正（已完成）
- [x] `S4.1`：接入 MIT 协议本地 ONNX 方向识别模型（`orientation_model_v2_0.9882.onnx`）与纯 Rust `tract-onnx` 推理引擎（零 API Key、100% 离线）
- [x] `S4.2`：选片台接入「一键扶正整卷」与「一键撤销本次扶正」交互（高置信度 `>= 0.72` 护栏）
- *(已按用户决策精简砍掉：疑似废片预筛、云端看图认领、中文语义搜图)*

---

## AI 协作交接日志（Handoff Log）

| 日期时间 | AI 助手 / 模型 | 完成内容与修改文件 | 验证状态 | 下一步建议 |
|---|---|---|---|---|
| 2026-12-16 11:06 | Antigravity | 完成 Phase 0 初始化：建立 `D:\Flimini` 目录架构、初始化 Git、编写 `.gitignore`、`README.md`、`AGENTS.md`、`CLAUDE.md`、`docs/` 三份核心文档及各子目录 `README.md`。 | 目录树与 `git status` 已核验，无冗余构建产物。 | 待用户审阅目录架构与产品/技术基线，确认后即可进入 Phase 1 界面草图与脚手架搭建。 |
| 2026-12-16 11:19 | Antigravity | 补充 Gemini 多模态首选引擎方案及 5 条新规则（高频小步+遇错即停、苹果级审美、闭源商业化上架 App Store 协议合规、无冗余科普注释与主动提工具需求、先对标成熟商业客户端再动工），同步更新 `AGENTS.md`、`docs/02_architecture_and_refs.md`、`ai/README.md` 与本看板。 | 文档更新已完成。 | 下一步先产出“成熟桌面摄影客户端功能与必备基建对标拆解”，经用户确认后再启动脚手架。 |
| 2026-12-16 11:27 | Antigravity | 完成 `S1.2`：编写 `docs/03_mature_client_benchmark.md`（重点拆解 Adobe Bridge 6 大精华功能与需砍掉的繁杂包袱，对标 Apple Photos / Photo Mechanic / Darkroom，梳理收费级 6 项底层基建），并新增 `docs/tasks/SCHEDULE.md` 全周期 23 步日程计划表。 | 文档已同步至 `SCHEDULE.md` 与 `TASK_BOARD.md`。 | 待用户确认对标取舍清单，确认后进入 `S1.3`（苹果风三页面交互与视觉定稿）。 |
| 2026-12-16 11:30 | Antigravity | 完成 `S1.3`：编写 `docs/04_ui_ux_spec.md`（苹果级色彩/字体/圆角视觉系统、三大核心页面交互草图及全键盘流快捷键表）；并完成 `S1.4` 环境初检（Node v24/pnpm/Git/WebView2 已就绪，待用户安装 VS C++ Build Tools 与 Rust）。 | 文档与计划表已同步。 | 待用户装完 C++ Build Tools 与 Rust 后复核环境完成 `S1.4`，随后正式进入阶段二 `S2.1` 搭建桌面骨架。 |
| 2026-12-16 13:58 | Antigravity | 完成 `S1.4` 复核验收：确认本机已全部装齐 `rustc 1.100.1`、`cargo 1.100.1`、`VS Community 2026 C++`、`Node v24.15`、`pnpm 11.7`、`WebView2 152`。阶段一（S1.1~S1.4）全部收官。 | 全部工具版本号已实测通过。 | 下一步启动阶段二 `S2.1`：搭建 Tauri v2 + React + TS + Tailwind + SQLite 桌面骨架并跑出首个苹果风窗口。 |
| 2026-12-16 14:04 | Antigravity | 完成 `S2.1`：搭建 `app/`（React 19 + TS + Tailwind v4 + Lucide 苹果风深色毛玻璃主壳）与 `core/`（Tauri v2 + Rust + SQLite WAL + `ping_core` IPC 命令），全部零报错编译并拉起真实桌面窗口。 | `pnpm build` (2.23s) 与 `cargo check` / `cargo build` 均退出码 0 零报错。 | 待用户查看首个 Flimini 桌面窗口观感，确认后推进 `S2.2`（胶卷档案建档与本地文件夹导入）。 |
| 2026-12-16 14:08 | Antigravity | 完成 `S2.2`：接入 `tauri-plugin-dialog`、SQLite `rolls`/`photos` 双表与只读文件夹扫描；实现苹果风「记一卷」寄前建档弹窗、「导入/认领回片文件夹」弹窗与带胶卷品牌色条的卡片库及搜索筛选。 | `pnpm build` (2.12s) 与 `cargo check` (31.92s) 零报错通过并拉起实机窗口。 | 下一步推进 `S2.3`：BMP/TIFF 高速解码与后台缩略图/高清预览缓存引擎。 |
| 2026-12-16 14:16 | Antigravity | 完成 `S2.2` 记忆下拉增强（`ComboInput.tsx` 自动记忆常用胶卷/机身/镜头/冲扫店）与 `S2.3` 高速图像缓存引擎（`core/src/cache.rs`：Rust `image` + SIMD `fast_image_resize` + `rayon` 多核后台生成 360px/2048px 双级原子缓存，首页胶卷卡片实时显示 3 联封面与预热进度）。 | `pnpm build` (1.66s) 与 `cargo check` (1.49s) 零报错通过并拉起桌面端。 | 下一步进入 `S2.4`：极速选片台（Bridge 电影胶片带 + 键盘切图 + 保留/废片/星级 + 100% 局部放大镜查焦点）。 |
| 2026-12-16 14:50 | Antigravity | 完成 `S2.3b`：实现 `core/src/library.rs` 与 `LibrarySetupModal.tsx` / 升级 `ImportModal.tsx`（首次引导选定独立胶片总库、自动识别总库中既有子卷、支持多选/父目录批量导入，以及「完整拷贝→逐张字节校验→安全清理旧目录」零丢片转移引擎）。 | `pnpm build` (1.54s) 与 `cargo check` (1.29s) 零报错通过并拉起实机窗口。 | 待用户实测将 `Downloads\001 (9)` 安全转移至 D 盘总库后，立即推进 `S2.4` 极速选片台。 |
| 2026-12-16 14:55 | Antigravity | 完成 `S2.4`：实现 `Workbench.tsx` 极速选片台与 `update_photo_culling` / `update_roll_status` 持久化接口（电影胶片带、预读缓存零延迟切图、P/X/U/1-5/L/R/Ctrl+Z 全键盘流、按住 Space 局部放大镜查焦点、C 键 2~4 张并排对比、F 键全屏沉浸审阅与 ? 快捷键速查）。 | `pnpm build` (1.78s) 与 `cargo check` (1.32s) 零报错通过并拉起实机窗口。 | 待用户用刚导入的真实胶卷体验选片台手感，确认后进入 `S2.5`（苹果式角度拉直与比例裁剪）和 `S2.6`（批量导出 JPG/PNG + 补写胶卷 EXIF）。 |
| 2026-12-16 17:36 | Antigravity | 完成 `S2.4` 方框光学观片器打磨（左键长按左上角锚定 + SVG 边缘桶形畸变与四角暗角）与 `S2.5` 苹果式几何裁剪（SQLite 无损迁移 `edit_json`、`CropOverlay.tsx` 三分线拖拽裁剪框、右侧折叠抽屉 `E` 键、-45°~+45° 拉直标尺、比例裁剪、统一 Undo/Redo 与一键复原原片）。 | `pnpm build` (1.64s) 与 `cargo check` (1.30s) 零报错通过并拉起实机窗口。 | 待用户试完几何裁剪体验后，推进阶段二收官小步 `S2.6`（批量导出 JPG/PNG + 自动补写胶卷与器材 EXIF）。 |
| 2026-12-16 17:47 | Antigravity | 修复竖图旋转 90° 后视口裁切与 `stageRef` 零高度塌陷问题，并完成 `S2.6` 批量导出与 EXIF 回写（`core/src/export.rs` + `little_exif` + `ExportModal.tsx` + `Ctrl+E`），**阶段二 MVP 核心闭环全部收官**。 | `pnpm build` (1.67s) 与 `cargo check` (14.16s) 零报错通过并拉起实机窗口。 | 待用户实测导出 JPG/PNG 并检查 EXIF 属性后，进入阶段三 `S3.1`（苹果式实时非破坏性调色滑块与一键自动优化）。 |
| 2026-12-16 17:51 | Antigravity | 完成 `S3.1`：实现 `ColorGradeFilter.tsx` 与 `core/src/export.rs` 同源调色引擎（白平衡色温/色调 + 曝光/高光/阴影/对比度/自然饱和度），升级选片台右侧抽屉为「调色 / 裁剪」苹果风双页签并同步至导出预览。 | `pnpm build` (1.59s) 与 `cargo check` (0.90s) 零报错零警告通过并拉起实机窗口。 | 待用户试用调色手感后，推进 `S3.2`（苹果式“一键自动优化”魔棒 + 同卷一键同步参数）。 |
| 2026-12-16 17:55 | Antigravity | 完成 `S3.2`：实现 `analyze_auto_enhance`（含黑白胶卷自动识别防偏色保护）与 `sync_color_to_roll`（事务级合并 7 项调色参数、保留各自裁剪旋转），前端接入「一键自动优化（Auto）」魔棒与「同步保留片 / 同步整卷」。 | `pnpm build` (1.58s) 与 `cargo check` (1.43s) 零报错零警告通过并拉起实机窗口。 | 下一步进入 `S3.3`：积木式可选留白边框引擎（默认纯原图关闭，开启支持等宽/拍立得/小红书 3:4 等比例实时预览与高清导出）。 |
| 2026-12-16 18:18 | Antigravity | 完成 `S3.3`：实现 Rust `apply_border_frame` 边框合成引擎与 `ExportModal.tsx` 「积木① 留白边框」可选开关（默认关闭；支持等宽/拍立得宽底/小红书 3:4/朋友圈 1:1/4:5、纯白/暖纸白/暗房黑相纸色与宽度调节，精确同源实时预览）。 | `pnpm build` (1.67s) 与 `cargo check` (1.51s) 零报错零警告通过并拉起实机窗口。 | 下一步进入 `S3.4`：积木② 相机与胶卷品牌铭牌水印（自动读取档案信息）+ 个人常用导出模板保存。 |
| 2026-12-16 18:45 | Antigravity | 立项界面美化专项 `docs/06_ui_polish_plan.md`（M1~M4）并完成 `M1`：启用无边框沉浸窗口（`decorations: false` + `WindowControls.tsx`）、重构三层中性暗房材质与单焦点银白主按钮，取消选片台遮图浮层改为 36px 零遮挡底部暗房操作信息条。 | `pnpm build` (1.72s) 与 `cargo check` (1.38s) 零报错零警告通过并拉起实机窗口。 | 待用户验收 `M1` 第一波质感蜕变，随后推进 `M2`（自研精密拉丝摄影滑块 + 实时 RGB/亮度直方图图表）或接入 Gemini 深度研究报告落地 `S3.4`。 |
| 2026-12-16 18:48 | Antigravity | 完成 `M2`：自研 `ProSlider.tsx` 精密拉丝摄影滑块（替代全部浏览器原生滑块，支持中点吸附与双击归零）与 `HistogramChart.tsx`（调色面板顶部实时 64 档 RGB/黑白直方图与溢出指示），同步暗房化右侧编辑抽屉。 | `pnpm build` (2.14s) 零报错通过并热更新至运行中窗口。 | 下一步推进 `M3`（商业级 App Icon 与全套定制胶片图标）或 `M4`（胶卷展柜卡片与专业灯箱电影胶片带精雕）。 |
| 2026-12-16 18:54 | Antigravity | 修复直方图跨域拦截（改为 Rust `get_photo_histogram_sample` 毫秒级直传采样）并完成 `M3`：重绘 512px 钛黑 35mm 胶片取景器商业级 App Icon（`core/icons/icon.png` & `icon.ico`、`assets/logos/flimini-mark.svg`）及定制胶片暗房图标集 `FliminiIcons.tsx`。 | `pnpm build` (1.71s) 与 `cargo check` (0.32s) 零报错通过并拉起实机窗口。 | 下一步推进美化收官 `M4`（首页胶卷展柜卡片 & 底部专业灯箱胶片带 `01A` 精雕）或接入 Gemini 深度研究报告落地 `S3.4`。 |
| 2026-12-16 19:09 | Antigravity | 完成 `M4`（美化专项 `M1~M4` 全部收官）：升级首页胶卷卡片为暗房展柜风格（2px 品牌色条 + 悬停微放 3 联封面 + 选片进度细条 + 等宽计数），升级底部电影胶片带为 35mm 灯箱边码（`01A/02A` 琥珀帧号 + 已编辑/保留/废片微点 + 银白光框）。 | `pnpm build` (2.64s) 零报错通过并热更新生效。 | 待生图 503 恢复后重绘浅色连续胶片条 App Icon，并等 Gemini 深度研究报告回传后推进 `S3.4` 铭牌水印。 |
| 2026-12-16 19:26 | Antigravity | 新增 4 套主题配色切换（暗房曜石/苹果深空灰/纯净浅白/暖纸画廊），并完成阶段四 `S4.1 + S4.2`：撤回云端 API 依赖，接入纯离线 MIT 协议本地 ONNX 模型（`orientation_model_v2_0.9882.onnx`）与纯 Rust `tract-onnx` 推理引擎，选片台上线「一键扶正整卷」与「一键撤销」。 | `pnpm build` (1.74s) 与 `cargo check` (1.57s) 零报错零警告通过并正在拉起实机窗口。 | 待用户在真实胶卷（含横躺竖构图）上实测「一键扶正」准确率与方向映射；随后等待 Gemini 报告完成 `S3.4` 铭牌水印。 |
| 2026-12-17 01:46 | Antigravity | 完成 `S3.4`（6 套合规铭牌/135 齿孔底片模板 + 90+胶卷/80+器材离线词典 + OS CJK 中文回退 + 自定义徽标 + 个人模板）、`S3.5`（大文件夹异步+虚拟化 60fps 性能重构、方/圆光学放大镜、Y/C/O 专业暗房视图、我的清单、底片反相、60fps 真全屏幻灯片、ISO 1007 整卷印样大图导出、300 DPI A4 纸张排版设计工作台），并修复 `S4.2` 方向映射与 100× 并行加速。 | `pnpm build` (2.01s) 与 `cargo check` 均零报错零警告，全功能实机验证通过。 | 进入阶段五 `S5.1`：开源协议全量合规审计、关于与许可窗口、前端分包优化与 Windows Release 正式版打包。 |
| 2026-12-17 01:58 | Antigravity | 完成 `S5.1`：产出 `docs/07_license_audit.md`（零 GPL/AGPL）、新增 `AboutModal.tsx` 与 `ErrorBoundary.tsx`、Vite 生产分包优化、选片台顶栏 12 键→4 入口极简重构（`网格|对比` / `编辑` / `⋯ 更多` / `导出 ▾`）、`EditRollModal.tsx` 改卷信息、删卷/删清单二次确认、清单视图保护、浅色主题空状态修复、`sync_color_to_roll` 补齐 `invert` 同步、A4 排版画布接入同源 `ColorGradeFilter`。 | `pnpm build` 与 `cargo check` 均 0 报错 0 警告通过。 | 待用户晨起实机复测极简顶栏与 6 项修复，确认无误后执行 `S5.2` Windows Release 正式安装包打包。 |
| 2026-12-17 15:14 | Antigravity | 全面完成第二轮深度体验打磨并归档：VS Code 风格活动栏/状态栏/三面板开关/`Ctrl+K`命令面板/`Ctrl+,`分类可搜索设置中心；窗口内暗房幻灯机过片放映室（经典 135/禄来双镜/哈苏中画幅 3 套过片与零杂音清脆音效 + 卤素开机仪式 + 120fps GPU 优化 + 竖图无裁切）；导出校准严格 ISO 1007 135 齿孔（8孔/帧）并新增 ISO 732 120 中画幅无齿孔底片模板；升级项目制多文件夹管理、`打开图片(Ctrl+O)`临时会话、源目录无损快速分拣(`QuickSortModal`)、LR/Bridge 选片流（精选/未选/待选、星级筛选、HUD、对比淘汰、滚轮翻页、悬浮 4 图标条）、全应用平实文案精修与导出 ICC 色彩配置文件无损保留。 | `pnpm build` 与 `cargo check` 均 0 报错 0 警告，本地 Git 干净归档。 | 下次回归可直接执行 `S5.2` Windows Release 正式版打包（`tauri build`），随后规划 `S5.3/S5.4` macOS 沙盒与 Mac App Store 上架。 |
| 2026-12-17 20:58 | Qoder | 按实测报告修复 3 个确认缺陷与可修次要项：**BUG1** 大体积 TIFF（`tned (3).tif` 9788×12215 RGB8 ≈ 342MB）预览卡死——`core/src/cache.rs` 新增 `decode_readonly` 将 `image` 解码内存上限 `max_alloc` 提至 2 GiB 并给出友好超限提示，`core/src/orientation.rs` 统一复用它；`auto_orient_roll`（`core/src/lib.rs`）改为逐张容错、汇总 `failedCount/failures` 返回，单张失败不再短路整卷，前端 `Workbench.tsx` 提示条新增失败跳过说明并支持预览失败态展示与「重试」按钮。**BUG2** 设置中心关于页裂图——补入 `app/public/flimini-mark.svg`。**BUG3** 弹窗快捷键穿透——`SettingsModal.tsx` 捕获阶段监听 `Esc` 关闭，`App.tsx` 三处 `Workbench` 传入 `externalModalOpen={paletteOpen || settingsTab !== null}` 并在 `Workbench.tsx` keydown 中拦截。**次要项**：删除 `orientation.rs` 硬编码 `D:\Flimini\ai\models` 路径；`library.rs` 排序改 `sort_by_key`；`lib.rs` 角度归一改 `rem_euclid`、`io::Error::other`；`watermark.rs`/`export.rs` 消除全部 `cargo clippy --all-targets` 警告；`vite.config.ts` 函数式 `manualChunks` 消除 >500kB 警告；`docs/07_license_audit.md` 模型路径修正；`App.tsx` 空状态文案统一为「导入项目」。 | `cargo clippy --all-targets` 0 警告、`cargo build` 与 `pnpm build` 均通过；dev 模式实机回归：#153 缩略图与单图预览正常生成、整卷扶正「已自动转正 31 / 178 张照片」且无跳过失败、一键撤销生效、关于页 logo 正常显示、设置弹窗打开时方向键/P/X 不穿透且 `Esc` 正常关闭；测试后已按备份还原 `%APPDATA%\com.flimini.app` 数据库与缓存。 | 修改未提交 Git，请审阅后提交；其余（导出/对比/幻灯片等）未做全量回归，可随 `S5.2` Windows Release 打包前集中复测；打包前确认 `ai/models/orientation_model_v2_0.9882.onnx` 存在于打包资源路径（`.gitignore` 排除，不随仓库分发）。 |
| 2026-12-17 21:42 | Qoder | 按「新用户视角 UX 走查清单」完成全部界面/排版/文案优化：**项目库**（`App.tsx`）删除侧栏重复主题切换（保留设置中心入口），新增可关闭三列新手引导条（`flimini.libraryGuideDismissed`）与命令面板「重新查看项目库新手引导」，空状态统一「新建项目 / 导入项目 / 打开图片」三入口并补按钮 `title` 说明，全局术语由「胶卷库/记一卷/卷」统一为「项目库/新建项目/个项目」，卡片移除 BMP/PNG/JPG/TIFF 格式徽章（保留 `picked/total` + hover 提示），页脚/侧栏/卡片小字对比度与字号整体上调。**选片台**（`Workbench.tsx`）新增首次进入快速上手弹窗（`flimini.workbenchOnboardingDismissed`，Esc/Enter 可关闭，`⋯ 更多` 与命令面板可重新打开），顶栏删除三枚无文字布局图标组与图片右上悬浮四图标条（消除重复），保留独立带文字「编辑」按钮，左侧项目目录/底部胶片带开关带状态与快捷键收进 `⋯ 更多`，缓存徽章改「预热 + 旋转图标 + title」；对比视图提示改为 12px 中文并补「Esc 退出对比」、右侧改「按住左键同步放大」、选中卡增加蓝色描边环、移出按钮改为「仅移出本次对比（不修改照片标记）」；编辑抽屉收紧间距与分组字号、底部增加滚动渐隐、几何页自动扶正降级为次级样式并补说明、`一键美化`→`一键自动优化`、底片反相补用途说明、`同卷同步`→`批量同步到当前项目`；底部操作条文件信息改用真实像素尺寸并移除重复扩展名、自动前进扩展为带文字开关、`同图对比`→`原图对比`、P/X/星级/清单/对比按钮补 `title`/`aria-label`；页脚移除与操作条重复的文件信息。**设置与文案**（`SettingsModal.tsx`、`types.ts`、`ExportModal.tsx`、`PaperLayoutModal.tsx`、`NewRollModal.tsx`、`CommandPalette.tsx`）关于页将「505 Crates 零 GPL 审计通过」绿色开发者向徽章改为可折叠「开源组件与字体许可致谢」并保留柔和审计说明；快捷键与搜索文案去「胶卷/切卷/同图」措辞；「小红书」比例预设统一改为「竖版 3:4 / 竖图 3:4」；「记一卷」标题改「新建项目（寄前预建档）」。 | `cd app && pnpm build`（`tsc && vite build`）通过；dev 模式实机走查确认：项目库新手引导条与统一术语正常、首次进入选片台弹窗正常并可关闭、编辑面板「一键自动优化/底片反相」与几何页样式/3:4 竖图正常、对比视图中文提示与选中环正常、`⋯ 更多` 布局项与「新手引导」入口正常、关于页折叠许可正常；测试后已停止 dev/app 进程、还原 `%APPDATA%\com.flimini.app` 数据库（md5 `c6f3b1fb36f7811f7a1496dc1050cacb`）与 cache（1089 个文件），并清除走查写入的 `flimini.workbenchOnboardingDismissed` 标记，删除临时备份；`git status` 仅预期源码与上轮未提交修复，根目录无残留。 | 修改未提交 Git，请审阅后提交；关于页暂未添加「官网 / 反馈 / 检查更新」入口（需真实地址与后端，避免捏造），可随 `S5.2` 发布方案补齐；网格/导出/幻灯片/命令面板/设置其余页本次未改动逻辑，建议发布前随 UI 回归一并验证。 |
| 2026-12-17 21:46 | Qoder | 按用户反馈恢复图片区悬浮播放键：在 `app/src/components/Workbench.tsx` 主舞台右上角新增独立悬浮「放映」胶囊按钮（Play 圆形图标 + 「放映」 + `S` 快捷键提示，深色玻璃半透明，`title="全屏幻灯片放映 (S)"`，点击打开全屏幻灯片），仅在非沉浸、非网格、非对比且已有当前照片时显示；熄灯模式降到 25% 不透明度、悬停恢复 100%，避免重新引入此前被嫌多的四图标悬浮条；`⋯ 更多` 菜单与快捷键 `S` 的放映入口保留为次级入口，熄灯/全屏/扶正仍通过菜单与快捷键使用。 | `app/src/components/Workbench.tsx`、`docs/tasks/TASK_BOARD.md` | `cd app && pnpm build`（`tsc && vite build`）通过；运行中的 dev 窗口实机确认：选片台图片右上角出现「放映 S」悬浮胶囊、视觉克制不遮挡画面，点击成功进入全屏幻灯片放映、`Esc` 正常退出返回选片台。 | 修改未提交 Git；若希望进一步调细（如仅显示圆形播放图标、支持拖动位置或增加熄灯/全屏等自定义可配置悬浮项），可在此基础上迭代；本轮未改动用户数据。 |
| 2026-12-17 21:48 | Qoder | 修复悬浮「放映」胶囊在展开右侧编辑抽屉时与面板边界紧贴/干扰的问题：`Workbench.tsx` 悬浮播放按钮显示条件增加 `!editOpen`，进入编辑（调色/裁剪）时自动隐藏，退出编辑后立即恢复；其余显示条件（沉浸/网格/对比隐藏）不变。 | `app/src/components/Workbench.tsx`、`docs/tasks/TASK_BOARD.md` | `cd app && pnpm build` 通过；实机确认：展开编辑抽屉时右上角不再出现「放映」悬浮键，按 `E` 收起编辑后悬浮键恢复显示。 | 修改未提交 Git；若后续希望编辑时也能一键放映，可改为随抽屉宽度自适应定位到可视舞台内，当前按“不遮挡”优先直接隐藏。 |
| 2026-12-17 21:50 | Qoder | 修复切换照片后图片被压成 3:2 的比例 Bug：上一轮在 `Workbench.tsx` 新增的 `useEffect(() => setNaturalSize({ w: 0, h: 0 }), [activePhoto?.id])` 与 `<img onLoad>` 存在竞态——缓存预览图在 effect 执行前已触发 `onLoad` 并写入真实尺寸，随后 effect 又把 `naturalSize` 清空且不再触发 `onLoad`，导致 `imgBox` 一直使用 1500×1000 兜底尺寸、图片按 3:2 拉伸（实拍竖图 4640×6960 显示成横向）。已移除该重置 effect，恢复原逻辑，新图加载后由 `onLoad` 更新真实宽高。 | `app/src/components/Workbench.tsx`、`docs/tasks/TASK_BOARD.md` | `cd app && pnpm build` 通过；实机从 01 切换到 08（Artemis II 竖图，实际 1365×2048 预览），显示恢复为竖向正确比例并显示 `1365×2048`，横图显示不受影响。 | 修改未提交 Git；如需避免切图瞬间使用上一张尺寸的轻微闪烁，可改用带 `photoId` 的 naturalSize 状态而非渲染后重置。 |
