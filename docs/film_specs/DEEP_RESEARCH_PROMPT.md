# Gemini Deep Research 调研提示词：主流 135 & 120 胶卷真实底片边码（Film Rebate）权威档案

> 使用方式：直接全选复制下方「Prompt 正文」发给 **Gemini Deep Research**；待研究报告生成后，发回给本仓库 AI 助手核对并拆入 `docs/film_specs/` 各品牌档案及前端渲染配置。

---

## Prompt 正文（直接复制以下全部内容）

```markdown
我正在开发一款面向胶片摄影师的商业级桌面软件（Flimini），需要在软件的「灯箱观片台」和「接触印样」中，1:1 真实还原不同品牌、不同型号 135（35mm）与 120（中画幅）胶卷冲洗后的物理底片边缘印记（Film Rebate / Edge Markings）。

请你进行深度调研，基于**真实底片实拍扫描图（film border scans）、胶片官方 Technical Datasheet、摄影社区（Photrio / Reddit r/AnalogCommunity / Emulsive / 35mmc 等）实拍验证资料**，系统整理以下 **30 款主流热门胶卷** 的真实边码规范。

### 严格要求（非常重要）
1. **禁止凭印象编造**：任何不确定的乳剂代号、缩写或年份批次差异，请明确标注「存在批次差异」或「未证实」，绝不臆造。
2. **区分 135 与 120**：同一款胶卷的 135 和 120 边码往往不同（例如 Kodak Portra 400 在 120 上常带产品代号，且 120 无齿孔、无 `A` 半帧号、无 35mm DX 条码），必须分开写清。
3. **仅关注「已冲洗好的底片片基边缘（Rebate）」**：120 胶卷不要把背纸（Backing Paper）上的印字和底片片基本身边缘印字混淆。
4. **必须准确描述视觉特征**：包括在 5000K 灯箱透视下，底片边缘呈现的**底色倾向**与**边码文字颜色**（例如彩负的暖琥珀橙、黑白的冷银灰白、反转片的纯黑底+冷白/微青字、电影卷的 Keykode 风格）。

---

### 需要逐款查证的 30 款胶卷清单（按品牌分组）

#### A. Kodak（柯达）
1. `kodak-gold-200` — Kodak Gold 200 (135 & 120)
2. `kodak-colorplus-200` — Kodak ColorPlus 200 (135)
3. `kodak-ultramax-400` — Kodak UltraMax 400 (135)
4. `kodak-proimage-100` — Kodak Pro Image 100 (135)
5. `kodak-ektar-100` — Kodak Ektar 100 (135 & 120)
6. `kodak-portra-160` — Kodak Portra 160 (135 & 120)
7. `kodak-portra-400` — Kodak Portra 400 (135 & 120)
8. `kodak-portra-800` — Kodak Portra 800 (135 & 120)
9. `kodak-ektachrome-e100` — Kodak Ektachrome E100 (135 & 120, E-6)
10. `kodak-trix-400` — Kodak Tri-X 400 (135 & 120, B&W)
11. `kodak-tmax-100` — Kodak T-Max 100 (135 & 120, B&W)
12. `kodak-tmax-400` — Kodak T-Max 400 (135 & 120, B&W)
13. `kodak-double-x-5222` — Kodak Eastman Double-X 5222 (135, B&W 电影卷)
14. `kodak-vision3-250d` — Kodak Vision3 250D / 5207 (135 & 120, ECN-2)
15. `kodak-vision3-500t` — Kodak Vision3 500T / 5219 (135 & 120, ECN-2)

#### B. Fujifilm（富士）
16. `fuji-c200` — Fujicolor C200 (135)
17. `fuji-200` — Fujifilm 200（美版/柯达代工版，请特别核实它底片边码是印富士还是柯达特征）
18. `fuji-400` — Fujifilm 400（美版）
19. `fuji-superia-xtra-400` — Fujicolor Superia X-Tra 400 (135)
20. `fuji-superia-premium-400` — Fujicolor Superia Premium 400 (135)
21. `fuji-pro-400h` — Fujicolor Pro 400H (135 & 120)
22. `fuji-provia-100f` — Fujichrome Provia 100F / RDP III (135 & 120, E-6)
23. `fuji-velvia-50` — Fujichrome Velvia 50 / RVP 50 (135 & 120, E-6)
24. `fuji-acros-ii` — Fujifilm Neopan 100 Acros II (135 & 120, B&W)

#### C. Ilford / Harman / CineStill / 热门特色卷
25. `ilford-hp5-400` — Ilford HP5 Plus 400 (135 & 120, B&W)
26. `ilford-fp4-125` — Ilford FP4 Plus 125 (135 & 120, B&W)
27. `ilford-delta-400` — Ilford Delta 400 (135 & 120, B&W)
28. `ilford-xp2-400` — Ilford XP2 Super 400 (135 & 120, C-41 黑白)
29. `cinestill-800t` — CineStill 800T (135 & 120)
30. `cinestill-400d` — CineStill 400D (135 & 120)

*(如调研顺手查到 `fomapan-400` 福马 400、`lucky-shd-100` 乐凯 SHD 100、`shanghai-gp3-100` 上海 GP3 100 的真实边码，也欢迎作为彩蛋附在最后。)*

---

### 每款胶卷必须提供的 9 项字段

请先按品牌分章节输出 **清晰对比表格**，并在文末汇总一份 **可直接解析的 JSON 数组**，每条记录包含：
1. `filmId`：上方列表对应的 ID；
2. `format`：`"135"` 或 `"120"`（两种规格分两条写）；
3. `topRebateText`：上边缘实际印刷的完整英文/数字原样（例如 `KODAK PORTRA 400`、`GB 200-7`、`ILFORD HP5 PLUS`、`FUJI CA 200` 等，精确大小写）；
4. `bottomRebateText`：下边缘实际印刷的文字/帧号组合样貌（例如 `1  1A`、是否带 `SAFETY FILM`、是否带乳剂号如 `5063` / `6056` / `5219`）；
5. `pointerSymbol`：帧号旁的真实指向符号（例如实心小三角 `▸` / `▴`、箭头 `→`、圆点 `•` 或无符号）；
6. `dxBarcode`：是否有 35mm 光学 DX 条码，及其真实位置（如「下排齿孔外侧底边」还是「齿孔内侧」）；
7. `visualPalette`：在 5000K 灯箱透视下的真实视觉色调（`rebateBgHex` 片基边缘参考色 + `textColorHex` 边码字色参考色）；
8. `typographyStyle`：真实字体风格描述（如「柯达窄体等宽大写」「伊尔福粗体几何无衬线」「富士秀气窄体」「电影卷点阵/Keykode」）；
9. `evidenceNotes`：实拍特征说明或不同年份批次的差异备注（并附来源链接）。
```
