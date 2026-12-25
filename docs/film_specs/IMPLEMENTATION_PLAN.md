# Flimini 全站真实胶卷底片样式统一接入计划

> 状态：**已全部完成（5 / 5 步落地并通过前后端编译校验）**  
> 创建日期：2026-12-25  
> 权威数据源：[Flimini_胶片底片边码规范调研报告.pdf](Flimini_胶片底片边码规范调研报告.pdf)（33 款 135/120 胶卷共 57 条实证记录）

---

## 一、核心架构原则（避免拆东墙补西墙）

1. **单一数据源（Single Source of Truth）**
   - 仅在前端维护唯一一份结构化配置与解析器 `app/src/data/filmRebates.ts`（由 57 条实证记录提炼生成，对齐 `app/src/data/films.json` 的 `id`）；
   - 通过统一函数 `resolveFilmRebateSpec(filmStock: string, format: "135" | "120")` 输出当前胶卷的精确底片渲染参数（`FilmRebateSpec`）；
   - 调用 Rust 后端导出（单张/批量底片边框、4K 接触印样）时，直接把解析好的 `FilmRebateSpec` 字段透传给 Rust 引擎，**Rust 侧不重复硬编码 57 条胶卷字典**，确保前后端 1:1 渲染同源且零维护漂移。

2. **正像展示光学定稿（独立把关结论）**
   - Flimini 面向的是冲扫后的**正像照片**，底片边框统一保持深邃沉稳片基（`#111114` ~ `#141210`），不照搬未反转负片的亮橙/浅灰底色；
   - 不同胶卷与工艺的真实物理差异，通过以下 5 个维度精准还原：
     1. **边码工艺色系**：C-41 彩负（暖琥珀金 `#F0AF48`）、B&W 黑白（冷银白 `#C8CFD6`）、E-6 反转片（纯黑高密度边 + 明亮冷白微青 `#E8F3F8`）、ECN-2 电影卷（电影暖金 `#E6A84C`）、Ilford XP2（微粉银 `#D9B6C0`）、Fuji Acros II（标志性低密度浅灰 `#7C848E`）；
     2. **品牌与规格专属边码原样**：区分 135 与 120（如 `Portra 800-3` vs `800-2`、`Gold 200` 的 `GB 200-7` vs `KODAK 200`、`ColorPlus` 的 `KODAK 200-8`、`Tri-X` 的 `KODAK 400TX`、`Fomapan 400` 的 `ULTRA 400`、`Vision3 120` 裁切无边码等）；
     3. **帧号与半帧规则**：135 使用不补零主帧号 + `A` 半帧号（如 `1 / 1A`）；Ilford & Fujifilm 120 使用 `1–19` 连续数字、无 `A` 半帧号；电影卷 135 使用 `EASTMAN 5207 / 5219` + Keykode 参考圆点风格；
     4. **日本原厂富士红绿边线（Racing Stripes）**：`Fujicolor C200`（单侧 1 绿实线 + 2 红虚线）、`Superia X-Tra 400`（双侧 1 红实线 + 1 绿短虚线）；美版 `FUJI 200 / 400` 按实证不画红绿边线；
     5. **135 DX 光学条码真实位置**：仅 135 静态卷在**下排齿孔外侧的最底边缘**绘制双轨光学 DX 条码；120 无齿孔、无 DX 条码；未填写胶卷型号时仅展示干净的通用帧号，绝不印文件夹名。

3. **暂缓项（避免过度工程）**
   - 不做柯达 2026 新旧包装批次手动切换开关，默认采用摄影师最认可的经典现行版；
   - 不做画幅随机相位偏移（Phase Offset）开关。

---

## 二、全站涉及底片的触点清单

| 模块 | 前端文件 | Rust 后端文件 | 联动方式 |
|---|---|---|---|
| **源头：项目胶卷识别** | `app/src/data/films.json`、`ImportRollModal.tsx`、`EditRollModal.tsx` | 数据库 `rolls.film_stock` | 用户导入/编辑项目时确定胶卷型号，全站自动生效 |
| **1. 灯箱剪片与观片台** | `app/src/components/LightTableModal.tsx` | 纯前端 | 裁切台与观片台实时渲染专属真实底片，支持顶栏快速切换预览 |
| **2. 批量导出 · 底片边框** | `app/src/components/ExportModal.tsx` | `core/src/watermark.rs`（`sprocket_135`、`rebate_120`） | 前端预览与 Rust 导出共用同一份 `FilmRebateSpec` 参数 |
| **3. 4K 接触印样导出** | `app/src/components/ContactSheetExportModal.tsx` | `core/src/lib.rs`（`export_contact_sheet`） | 整卷 4K 接触印样预览与出图同步支持专属胶卷边码、字色与富士红绿边线 |

---

## 三、分步实施路线（5 个独立小步，每步完结即汇报验证）

| 步骤 | 实施内容 | 涉及文件 | 验收标准 |
|---|---|---|---|
| **Step 1** | **规范数据入库与样式引擎**：将 57 条原始 JSON 归档至 `docs/film_specs/rebates_raw.json`，新建 `app/src/data/filmRebates.ts`（含 `FilmRebateSpec` 类型、33 款精确型号映射、4 种工艺兜底及 `resolveFilmRebateSpec()`）。 | `docs/film_specs/rebates_raw.json`、`app/src/data/filmRebates.ts` | `pnpm --dir app build` 0 报错，不影响任何现有 UI。 |
| **Step 2** | **接入「灯箱剪片与观片台」**：改造 `LightTableModal.tsx` 的 `FilmFrameStrip`，接入 `resolveFilmRebateSpec()`；支持品牌专属字样、工艺字色、富士红绿边线、底排齿孔外侧 DX 条码、Vision3 120 空白边码、Acros II 低密度浅灰边码。 | `app/src/components/LightTableModal.tsx` | 软件内切换不同胶卷项目（或预览切换）可直观看到截然不同的真实底片效果。 |
| **Step 3** | **接入「批量导出 · 135/120 底片边框」（前后端 1:1）**：`ExportModal.tsx` 预览接入 `resolveFilmRebateSpec()`，通过导出参数透传 `rebateSpec` 给 `core/src/watermark.rs`，同步升级 Rust `sprocket_135` / `rebate_120` 渲染（字色、上下缘文字、富士红绿边线、DX 条码）。 | `app/src/components/ExportModal.tsx`、`core/src/watermark.rs` | `pnpm --dir app build` + `cargo check` 通过，实测导出单张成片与预览 1:1 一致。 |
| **Step 4** | **接入「4K 接触印样」（前后端 1:1）**：`ContactSheetExportModal.tsx` 预览接入 `resolveFilmRebateSpec()`，透传 `rebateSpec` 给 `core/src/lib.rs` 中的 `export_contact_sheet`，同步升级 Rust 4K 接触印样渲染。 | `app/src/components/ContactSheetExportModal.tsx`、`core/src/lib.rs` | `pnpm --dir app build` + `cargo check` 通过，实测导出 4K 接触印样与预览 1:1 一致。 |
| **Step 5** | **全站联动回归与归档**：检查新建/批量导入/编辑项目修改胶卷后三大模块的即时同步，更新 `docs/tasks/TASK_BOARD.md` 交接日志并本地提交归档。 | `docs/tasks/TASK_BOARD.md` | 全流程回归无报错、工作区整洁归档。 |
