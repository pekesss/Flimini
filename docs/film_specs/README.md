# Flimini 真实胶卷底片与边码（Rebate）规范库

本目录用于沉淀各品牌、各型号 **135（35mm）** 与 **120（中画幅）** 真实胶卷的物理底片边码规范，作为 Flimini「灯箱剪片与实体观片台」和「4K 接触印样」渲染不同胶卷专属底片样式的权威依据。

---

## 一、目录规划

| 文件 | 覆盖范围 | 状态 |
|---|---|---|
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | 全站 3 大底片模块统一接入架构与 5 步实施计划 | 已定稿 |
| [Flimini_胶片底片边码规范调研报告.pdf](Flimini_胶片底片边码规范调研报告.pdf) | Gemini Deep Research 完整 33 款胶卷（57 条规格）实证报告（含完整 JSON） | 已归档 |
| [DEEP_RESEARCH_PROMPT.md](DEEP_RESEARCH_PROMPT.md) | 发给 Gemini Deep Research 的标准化深度调研提示词 | 已完成 |
| [rebates_raw.json](rebates_raw.json) | 57 条完整原始实证 JSON 资产归档 | 已落盘 |

---

## 二、单款胶卷统一记录字段（Schema）

每款胶卷（按 `app/src/data/films.json` 中的 `id` 映射）均需区分 `135` 与 `120` 分别记录以下物理特征：

```json
{
  "filmId": "kodak-portra-400",
  "format": "135",
  "process": "C-41",
  "rebateBgHex": "#13100E",
  "textColorHex": "#E8A23C",
  "fontStyle": "condensed-sans",
  "topRebateText": "KODAK PORTRA 400",
  "topSecondaryText": "",
  "bottomFramePrefix": "▸",
  "frameNumberPattern": "1, 1A, 2, 2A ... 36, 36A",
  "emulsionCode": "",
  "hasSafetyFilm": false,
  "hasDxBarcode": true,
  "dxBarcodePosition": "below-bottom-sprockets",
  "notes": "基于实拍底片与 Kodak 官方 Datasheet 核对"
}
```

---

## 三、落地方案（两层自动匹配）

1. **精确型号命中**：用户导入项目或编辑项目信息时选定了胶卷型号（匹配 `films.json` 的 `id`），直接采用该型号的专属真实底片边码样式；
2. **未命中 / 未填写时的兜底**：
   - 仅知工艺（`C-41` / `B&W` / `E-6` / `ECN-2`）：按工艺匹配对应真实底片色系（彩负暖琥珀、黑白冷银白、反转片纯黑冷白、电影卷暖金）；
   - 完全未填胶卷型号：仅显示干净的通用真实帧号与齿孔，绝不将文件夹名或项目标题印到底片上。
