# Flimini 胶片与相机铭牌水印、词典与 App Store 商标合规调研报告

> **来源**：Gemini Deep Research（https://share.gemini.google/08qvsDjoiYcf）  
> **归档日期**：2026-12-16  
> **用途**：作为 Flimini S3.4（模块 ② 铭牌水印系统 + 内置胶卷/器材词典 + 个人模板保存）与 Mac App Store 上架合规的唯一权威参考依据。

---

# Flimini 商业桌面端胶片铭牌水印合规架构、排版美学规范与器材胶卷标准字典调研报告

## 报告概览与前置边界说明
面向闭源收费并计划上架 Apple Mac App Store 的桌面端软件 **Flimini**，本报告围绕留白边框与铭牌水印导出功能的四大核心建设板块提供系统调研与落地规格：
- **核心合规结论**：在闭源收费且上架 Mac App Store 的前提下，**绝不可在软件安装包内直接预置未经书面授权的相机或胶卷厂商官方矢量 Logo，亦不可在 App Store 元数据与截图中展示第三方品牌徽标**。成熟方案为“**纯排版工业字标（指示性合理使用）+ 抽象单色极简色条（规避商业外观侵权）+ 用户本地自定义 Logo 覆盖引擎（零预装矢量资产）**”三层解耦架构。
- **两项前置边界**：
  1. 胶片外包装受印刷批次与光照差异影响，不存在全行业统一的官方 HEX 色值库，下文提供的 HEX 为面向 UI 徽章校准的参考色。
  2. 合规章节基于公开法条、判例原则与苹果审核指南整理，不构成正式律师意见，上架前建议由知识产权律师作最终把关。

---

## 一、App Store 商业软件的商标与 Logo 合规边界

### 1.1 国内外主流摄影边框与水印产品的商标处理策略对比

| 代表产品/模式 | 商业与分发形态 | 相机/胶卷 Logo 处理方式 | 合规与审核风险评估 | 对 Flimini 的架构借鉴价值 |
|---|---|---|---|---|
| 小米×徕卡、OPPO/一加×哈苏、vivo×蔡司 | 手机硬件 OEM 系统原生相机 | 直接内置高保真官方红标、联名水印与专属版式 | **官方授权专属**：基于硬件厂商与光学品牌的深度商业联名合作，第三方软件不享有同等授权 | 不可误判“手机能印我就可用”；独立软件无权复刻厂商红标或联名视觉模板 |
| **Darkroom** | 闭源订阅/买断（iOS / macOS App Store） | 完全不内置第三方相机 Logo；核心主打纯白、暗房黑及画面内容自适应取色留白边框，Darkroom+ 支持用户自定义版权/签名水印 | **极低风险**：完全贴合 Apple 5.2 规范，无第三方知识产权争议 | **商业闭源标杆**：用画廊级留白美学、智能取色与批量工作流收费，而非依靠内置厂商商标卖点 |
| **Varlens（微单相机）** | 闭源内购/订阅（iOS / Mac / Vision Pro App Store） | 艺术相框展示 EXIF 厂商与型号纯文本参数，主打 Self-made Logo（自定义 PNG 水印导入）；针对富士 F-Log、索尼 S-Log3 等官方 LUT，明确引导用户自行从厂商官网下载并导入软件使用 | **低风险**：将第三方版权/商标素材的获取留给用户本地操作，软件本身保持中性渲染工具定位；滤镜命名多用缩写致敬（如 ACR100、ETN、HS Nature） | **核心合规范式**：闭源收费 App 应做中性排版引擎，把外部官方资产导入权完全交给用户本地 |
| **Copicseal（可图匠）** | 开源免费（Apache-2.0），GitHub 独立分发（未做 Apple 公证上架） | 采用三级优先级渲染：自定义用户 Logo（支持 SVG/PNG/JPG 并作安全清洗）> 内置 SVG 表（含 `*.auto.svg` 自动反色版）> 纯文字兜底 | **商业闭源不可照搬内置表**：开源免费且脱离 App Store 审核使其暂未触发商店拦截，但闭源收费上架 Mac App Store 若照搬内置品牌 SVG 表将直面 5.2.1 拒审与发函风险 | **极佳的工程蓝本**：彻底移除其内置第三方 SVG 表，复用其“本地自定义 Logo 优先 + 关键词匹配 + SVG 安全清洗 + `currentColor` 反色 + 文字兜底”机制 |
| **FocaFrame (Mark)** | 开源 Web/CLI（Apache-2.0）+ 移动 App 内购 | 本地 Rust/WASM 引擎可在 150 ms 内解析 EXIF，Web 端自动匹配 29 个品牌 Logo（12 光学品牌 + 17 手机品牌），并执行官方型号美化（如 `ILCE`→`α7`） | **中高风险**：面向商业应用商店的版本仍面临权利人投诉与复审波动；但其纯文本型号规范化与本地无上传处理链路值得借鉴 | 重点吸收其 EXIF 型号规范化美化规则、无损画质导出与强制 GPS 脱敏设计 |
| Liit、Cameramark、光影边框、一行水印等移动端 App | 闭源免费+内购（iOS App Store） | 实践高度分化：部分 App（如 Cameramark、部分版本光影边框）内置多品牌相机标志并允许修改颜色；另一些商店上架版本（如 App Store 端“光影边框水印”）则在功能介绍中收敛为“EXIF 读取 + 导入个人 Logo” | **幸存者偏差与高波动风险**：公开检索中虽暂未见上述国内边框 App 因相机 Logo 遭苹果公开通报下架的官方通告，但 App Store 已有应用因未经授权使用第三方商标（如甲骨文）被下架的先例，审核抽查存在显著波动性 | 桌面端付费软件研发投入高、生命周期长，不能将商业存续寄托在“审核员漏检”的侥幸心理上 |

### 1.2 闭源收费上架 Mac App Store 内置官方矢量 Logo 的双重风险
1. **Apple App Store 审核机制（Guideline 5.2 知识产权）硬性拦截与事后下架**：
   - 截至 2026 年 10 月修订的《App Store Review Guidelines》中，**Guideline 5.2.1 (Generally)** 明确禁止未经许可在应用内使用受保护的第三方材料（商标、版权作品、徽标、专利创意），要求必须由权利人或正式被许可方提交，并在 App Store Connect 审核信息中附上书面合同、许可函或官方确认邮件。
   - 据 asoitis 统计，2025 年全球 App Store 涉法律条款拒审高达 **495,673 起**，位列第二（仅次于性能问题）。
   - **全触点审查**：不仅 `.app` 包内预置的红标/绿标，**App 名称、副标题、关键词、应用图标、全语言本地化截图、预览视频、内购项目名称**中若含未授权第三方商标或徽标，均会直接触发 5.2.1 拒审。
   - **Guideline 5.2.5 (Apple Products)**：若未来支持 iPhone 摄影边框，不得嵌入苹果图形 Logo、Apple Emoji 或混淆性苹果产品视觉。即便初审放行，后续版本复审或品牌法务投诉仍会导致强制下架。
2. **中美商标法下的法律红线（纯文字指示性使用 vs. 图形商标/商业外观侵权）**：
   - **美国《兰哈姆法》（Lanham Act）与 Trade Dress（商业外观）**：美国“指示性合理使用（Nominative Fair Use）”要求满足三要件：(1) 不提及该商标则难以准确识别对象；(2) 使用限于合理必要限度——**核心界限是仅用纯文本字标（Word Mark），不得使用图形注册商标（Stylized Logo）、品牌专属配色体系或商业外观**；(3) 不暗示官方赞助或背书。使用 `Leica M6`、`Kodak Portra 400` 纯文字通常具备抗辩基础，但内置图形商标极易构成商标淡化或来源混淆。此外，**柯达标志性黄红、黄黑胶卷包装外观**已被美国法院多次判例认定为受联邦保护的显著商业外观（Trade Dress），即便抹去文字 Logo，高度还原盒绘或富士绿白经典盒绘仍存在侵权隐患。
   - **中国《商标法》（2026 年修订版）**：2026 年 6 月 26 日第十四届全国人大常委会第二十三次会议修订通过、将于 **2027 年 1 月 1 日施行**的新《中华人民共和国商标法》，在现行第 59 条基础上，于**第七十三条第三款**首次以成文法形式明确“指示性合理使用”制度：“仅为指示所提供商品的用途、适用对象、应用场景等信息或者表明真实来源，使用相关注册商标的，商标注册人无权禁止正当使用，但容易导致混淆的除外。” 边界与美国一致：仅在必要范围内以与正文一致的常规字体呈现文字名称，不单独放大、不图形化突出、不盖过软件自身品牌，严禁宣传“官方授权”“原厂合作”。

### 1.3 Flimini 三层合规铭牌水印架构与落地规范
- **三层解耦渲染优先级**：`用户本地自定义资产 > 默认纯排版字标与抽象色条 > 纯文本兜底`
  1. **第一层（Mac App Store 安装包内零侵权默认层）**：
     - **默认方案 A — 纯排版工业字标（Swiss Typographic Wordmark）**：如 `LEICA M6 · SUMMICRON 35/2 · KODAK PORTRA 400`，完全由 Flimini 统一开源商用字体渲染，不描摹厂商艺术字形。
     - **默认方案 B — 抽象单色极简色条/圆点徽章（Abstract Color-Bar Badge）**：在纯文字胶卷型号左侧绘制一根 **3–4px 宽的垂直单色参考色条**，或一枚 **直径 6–8px 的实心小圆点**；绝不绘制拟物胶卷暗盒轮廓、多色块拼接包装或品牌斜条纹。
  2. **第二层（用户本地沙盒自定义扩展层 — 方案 C Local Asset Override）**：
     - 偏好设置提供“**本地铭牌徽标管理（Custom Emblem Manager）**”。
     - 安装包内**零预装**任何第三方相机或胶卷图形文件，仅内置 Flimini 自有标志及通用抽象几何线框图标作功能演示。
     - 用户自行拖入本地 SVG / PNG / JPEG 文件，通过不区分大小写的 `Make` / `Model` / `FilmStock` 关键词子串匹配自动覆盖默认项。
     - **SVG 安全清洗与自动反色**：内联渲染用户 SVG 前必须剥离 `<script>`、内联 `on*` 事件属性与 `javascript:` 协议，清洗失败降级为普通位图渲染；单色可内联 SVG 支持将 `currentColor` 绑定至当前相纸文字主色，实现纯白/暖纸白/暗房黑底色间自动反色；PNG/JPG 位图保持原色输出。
  3. **第三层（App Store 元数据卫生与非关联声明）**：
     - 提交审核前全语言排查 App 名称、副标题、关键词、图标、截图与预览视频，确保**零第三方商标及 Logo**。
     - 描述仅使用中性说明语句（如“为 135/120 胶片扫描件提供专业留白相框与参数铭牌排版”）。
     - 在“关于”页与官网页脚固定标注非关联免责声明：“*Flimini 为独立影像排版工具，与软件描述或用户自定义数据中提及的任何相机及胶卷制造商均无隶属、赞助或授权关系*”。

---

## 二、胶片摄影圈最受欢迎的铭牌水印排版美学规范

### 2.1 五大社区高频留白铭牌布局风格
1. **极简底部左右分栏（Minimalist Split Bar）**：小红书/Instagram 曝光度最高。上、左、右等宽窄边，底部信息栏：左侧“粗体机身主标 + 细体镜头副标”（如 `Nikon FM2 / AI-S 50mm f/1.4`），右侧 `0.5–1pt` 极细竖向分割线引出胶卷单色条、胶卷名与核心拍摄参数（如 `KODAK PORTRA 400 / 1/500s · f/2.8 · ISO 400`）。适合扫街、人文纪实与单图。
2. **居中画廊展签风（Gallery Passepartout / Fine-Art Print）**：脱胎于无酸卡纸装裱与手工银盐放印。四周边距明显加宽（上左右等宽大留白，底部略深），文字居中对称，全大写+宽字距（`+0.12em` 至 `+0.18em`），通常隐去快门/光圈数字，仅保留胶卷、机身与年份/城市。契合 6×6、6×7 风景、静物、人像组图。
3. **拍立得/即影即有宽底风（Instant / Polaroid & Instax Wide Chin）**：源自物理相纸底部容纳显影药包的“窄三边 + 极宽下巴”不对称比例。底部留白适合手写楷体或打字机等宽体的日期、心情短句与极简胶卷标记。
4. **135/120 胶片片边码与帧号风（Film Rebate & Edge Code / Contact Sheet）**：深黑片基为底，上下对称宽幅黑边（135 可选半透明圆角矩形齿孔，120 为无齿黑边），沿上下边轨用极窄等宽字印制琥珀金（`#E5A93C`）或低饱和银灰片边码、三角形指示符（`▶`）、帧号（`12A`、`13`）及经典代号（`KODAK 400TX`、`ILFORD HP5 PLUS`）。
5. **杂志图注风（Editorial / Zine Caption）**：四周利落薄边，底部左对齐双层结构：上层高对比衬线体排布作品名或中英短句（如 `雨后的高圆寺 / Koenji After Rain`），下方通栏细线分隔，小号等宽字标注图版编号与完整器材参数（`FIG. 04 — LEICA M6 · 35MM F/2 · CINESTILL 800T · 2026.11`）。

### 2.2 跨画幅响应式工程比例基准与即影即有物理规格
- **核心锚点**：以照片原始长边 `L = max(W, H)` 的百分比作为统一缩放基准。
- **极端宽幅保护**：针对 XPan（`65:24`）等宽高比超过 `2.2:1` 的画面，引入几何均值保护 `S = sqrt(W × H)` 或将底部留白钳制在短边高度的 `25%` 以内，防止扁长照片出现过厚底部白边。

#### 五大布局工程推荐基准（含 `L = 4000px` 像素换算参考）
| 布局模板名称 | 上边距 (% of L / @4000px) | 左右边距 (% of L / @4000px) | 底部留白 (% of L / @4000px) | 主标题字号 & 字重 | 副标题字号 & 字重 | 参数/元数据字号 & 字距 |
|---|---|---|---|---|---|---|
| 极简底部左右分栏 | `3.5%` (140px) | `3.5%` (140px) | `11.5%` (460px) | `1.85%` (74px) · SemiBold 600 | `1.15%` (46px) · Regular 400 | `1.05%` (42px) · Mono 400 · `+0.04em` |
| 居中画廊展签风 | `8.0%` (320px) | `8.0%` (320px) | `14.0%` (560px) | `1.60%` (64px) · Medium 500 | `1.05%` (42px) · Regular 400 | `0.95%` (38px) · Light/Reg · `+0.15em` |
| 拍立得宽底风（通用适配） | `5.5%` (220px) | `5.5%` (220px) | `24.0%` (960px) | `2.10%` (84px) · Medium 500 | `1.25%` (50px) · Regular 400 | `1.05%` (42px) · Mono 400 · `+0.06em` |
| 135/120 片边码风 | `12.0%` (480px) | `3.0%` (120px) | `12.0%` (480px) | `1.35%` (54px) · Bold 700 | `1.10%` (44px) · Medium 500 | `1.00%` (40px) · Condensed Mono · `+0.10em` |
| 杂志图注风 | `4.0%` (160px) | `4.0%` (160px) | `13.5%` (540px) | `1.75%` (70px) · Serif SemiBold | `1.10%` (44px) · Regular 400 | `1.00%` (40px) · Mono 400 · `+0.08em` |

#### 即影即有物理相纸尺寸锁定模式规格（2026 年底现行官方规格）
| 物理相纸规格 | 整卡尺寸 (mm / 宽高比) | 成像区尺寸 (mm) | 左右单侧边距 (占成像宽 / 占卡宽) | 顶部边距 (占成像高 / 占卡高) | 底部宽底 (占成像高 / 占卡高) |
|---|---|---|---|---|---|
| Polaroid 600 / SX-70 / i-Type（经典正方形近似） | `88.0 × 107.0` (`0.822`) | `79.0 × 79.0` | `4.5 mm` (`5.7%` / `5.1%`) | `5.5 mm` (`7.0%` / `5.1%`) | `22.5 mm` (`28.5%` / `21.0%`) |
| Polaroid 600 / i-Type（官方 79×77 实标） | `88.0 × 107.0` (`0.822`) | `79.0 × 77.0` | `4.5 mm` (`5.7%` / `5.1%`) | `6.0 mm` (`7.8%` / `5.6%`) | `24.0 mm` (`31.2%` / `22.4%`) |
| Fujifilm Instax Mini | `54.0 × 86.0` (`0.628`) | `46.0 × 62.0` | `4.0 mm` (`8.7%` / `7.4%`) | `7.0 mm` (`11.3%` / `8.1%`) | `17.0 mm` (`27.4%` / `19.8%`) |
| Fujifilm Instax Square | `72.0 × 86.0` (`0.837`) | `62.0 × 62.0` | `5.0 mm` (`8.1%` / `6.9%`) | `7.0 mm` (`11.3%` / `8.1%`) | `17.0 mm` (`27.4%` / `19.8%`) |
| Fujifilm Instax Wide | `108.0 × 86.0` (`1.256`) | `99.0 × 62.0` | `4.5 mm` (`4.5%` / `4.2%`) | `7.0 mm` (`11.3%` / `8.1%`) | `17.0 mm` (`27.4%` / `19.8%`) |

### 2.3 三种核心相纸底色与 WCAG 2.1 色彩层级规范
避免纯黑文字（`#000000`）直印纯白底，确保文字色相与纸张色温同源调和（暗房黑主标题采用 `#F2F0EC` 抑制 OLED 屏幕光渗）；同时可借鉴 Darkroom 增设第四项“**画面低饱和智能取色**”扩展底色。

| 相纸主题 | 背景色 (HEX) | 一级主标题（机身/作品名） | 二级副标题（镜头/胶卷名） | 三级辅助标注（快门/日期/地点） | 装饰分割线 (0.5–1pt) |
|---|---|---|---|---|---|
| **纯白（Pure Gallery White）** | `#FFFFFF` | `#1A1A1A`（CR 17.40:1 · AAA） | `#666666`（CR 5.74:1 · AA） | `#8C8C8C`（CR 3.36:1 · AA-Large） | `#E5E5E5`（CR 1.26:1） |
| **暖纸白（Warm Archival Cotton）** | `#F7F4EE` | `#262320`（CR 14.24:1 · AAA） | `#6E6860`（CR 5.02:1 · AA） | `#8A837A`（CR 3.41:1 · AA-Large） | `#DFD9CE`（CR 1.28:1） |
| **暗房黑（Darkroom Matte Black）** | `#121212` | `#F2F0EC`（CR 16.46:1 · AAA） | `#A09D97`（CR 6.93:1 · AA） | `#73706B`（CR 3.80:1 · AA-Large） | `#2C2B29`（CR 1.32:1） |

### 2.4 商业闭源软件可安全内置的免费开源字体矩阵
- **许可原则**：全部内置字体锁定 **SIL Open Font License 1.1 (SIL OFL 1.1)**（允许随闭源收费软件打包分发，仅需在“开源许可声明”保留原版权声明与协议文本，不单独售卖字体文件）。
- **规避风险**：避开打包含企业自定义限制条款的厂商免费字体（如华为 **HarmonyOS Sans**、小米 **MiSans**、**阿里巴巴普惠体**）。
- **系统字体零包体积扩展**：macOS 端可通过 CoreText 动态调用系统预装的 `PingFang SC`、`SF Pro`、`SF Mono` 与 `New York`。

| 字体定位 | 推荐内置字体 | 许可协议 | 视觉气质与胶片铭牌适配场景 | 关键工程特性 |
|---|---|---|---|---|
| 英文工业无衬线 | **Inter** | SIL OFL 1.1 | 极简底部左右分栏主/副标；瑞士现代主义精密感 | 支持可变字重与等宽数字特性（`tnum`） |
| 英文经典科技无衬线 | **IBM Plex Sans** | SIL OFL 1.1 | 居中画廊展签、光学器材机身铭牌 | 字重完备，与 IBM Plex Mono 混排浑然一体 |
| 英文几何/复古无衬线 | **DM Sans / Space Grotesk** | SIL OFL 1.1 | 年轻化街拍、Lomo 与拍立得活泼铭牌 | Space Grotesk 具复古机身丝印韵味 |
| 英文画廊/杂志衬线 | **DM Serif Display** | SIL OFL 1.1 | 杂志图注风主标题、画廊展签作品名 | 高对比优雅衬线，凸显高级纸媒画册质感 |
| 英文等宽/EXIF 参数 | **IBM Plex Mono** | SIL OFL 1.1 | 极简分栏右侧参数、杂志图注底栏技术信息 | 极具经典胶片相机顶部取景窗与暗房数据表气息 |
| 高辨识度等宽数字 | **JetBrains Mono / DM Mono** | SIL OFL 1.1 | 高密度 EXIF 数据、`f/2.8 · 1/500s · ISO 400` | `0/O` 与 `1/I/l` 区分清晰；需关闭编程连字 |
| 窄体等宽（片边码专供） | **Iosevka** | SIL OFL 1.1 | 135/120 胶片片边码、帧号（`36A`）、暗房编号 | 极窄等宽比例神似柯达/富士底片片边光学打码 |
| 中文现代无衬线 | **思源黑体（Source Han Sans / Noto Sans CJK）** | SIL OFL 1.1 | 极简分栏、通用中文拍摄地与器材备注 | Adobe 与 Google 联合开源，字重齐全最稳妥 |
| 中文典雅衬线 | **思源宋体（Source Han Serif / Noto Serif CJK）** | SIL OFL 1.1 | 居中画廊展签、杂志图注风中文短句 | 与 DM Serif Display 中英混排协调度高 |
| 中文温润手写楷体 | **霞鹜文楷（LXGW WenKai）** | SIL OFL 1.1（开源） | 拍立得宽底风手写中文日记、情绪短注 | 开源手写楷体，合规替代缺乏授权的商业手写字 |

---

## 三、全面胶片型号标准字典（可直接转 JSON 内置）

### 3.1 数据库 JSON Schema 设计建议
```json
{
  "id": "kodak_vision3_250d_5207_ahu",
  "brand": "Kodak",
  "brand_zh": "柯达",
  "name_en": "Kodak Vision3 250D (5207) AHU",
  "display_name": "KODAK VISION3 250D",
  "aliases_zh": ["柯达5207无碳层", "250D AHU", "5207电影卷"],
  "iso": 250,
  "type": "无碳电影卷",
  "process": "ECN-2 (分装常兼容C-41)",
  "formats": ["135", "120", "65mm"],
  "remjet_free": true,
  "badge_hex": "#EB9C2D",
  "status": "active",
  "release_year": 2025
}
```

### 3.2 柯达（Kodak）— 民用、专业、2025–2026 Eastman 直营新系列与电影卷（含 AHU）
- **2025–2026 关键行业动态**：
  1. Eastman Kodak 自 2013 年后首次恢复静态胶片直营，2025 年 10 月推出 **Kodacolor 100 / 200**（行业普遍指出 Kodacolor 200 与 ColorPlus 200 同源，Kodacolor 100 官方仅称现有柯达乳剂子品牌），2026 年铺开 **Ektapan** 黑白系列（100/400/3200）及 Ektacolor 系列。
  2. 2025 年 9 月在《American Cinematographer》发布取消碳层（Remjet）、改用防光晕底层（**AHU**）的新版 Vision3 电影胶片（5219/5207/5213/5203，乳剂编号由 7 开头），2026 年成为市场新主力。

| 品牌 | 标准英文名 | 常用中文简称/俗称 | ISO | 胶卷类型 | 冲洗工艺 | 常见画幅 | 代表参考色 (HEX) |
|---|---|---|---|---|---|---|---|
| Kodak | Kodak ColorPlus 200 | 柯达 ColorPlus / CP200 | 200 | 彩负 | C-41 | 135 | `#E8A317` |
| Kodak | Kodak Gold 200 | 柯达金200 | 200 | 彩负 | C-41 | 135, 120 | `#F2B705` |
| Kodak | Kodak UltraMax 400 | 柯达全能400 / UM400 | 400 | 彩负 | C-41 | 135 | `#D98218` |
| Kodak | Kodak Pro Image 100 | 柯达 ProImage 100 / 人像100 | 100 | 彩负 | C-41 | 135 | `#E6B800` |
| Kodak | Kodak Kodacolor 100 | 柯达 Kodacolor 100（2025直营新卷） | 100 | 彩负 | C-41 | 135 | `#F4B41A` |
| Kodak | Kodak Kodacolor 200 | 柯达 Kodacolor 200（2025直营新卷） | 200 | 彩负 | C-41 | 135 | `#E59819` |
| Kodak | Kodak Ektar 100 | 柯达 Ektar 100 / 风景神卷 | 100 | 专业彩负 | C-41 | 135, 120, 4×5 | `#C8102E` |
| Kodak | Kodak Portra 160 | 柯达炮塔160 / Portra 160 | 160 | 专业彩负 | C-41 | 135, 120, 4×5 | `#D99B52` |
| Kodak | Kodak Portra 400 | 柯达炮塔400 / Portra 400 | 400 | 专业彩负 | C-41 | 135, 120, 4×5 | `#E07A2F` |
| Kodak | Kodak Portra 800 | 柯达炮塔800 / Portra 800 | 800 | 专业彩负 | C-41 | 135, 120 | `#C95B2B` |
| Kodak | Kodak Ektachrome E100 | 柯达 E100 正片 | 100 | 彩色反转片 | E-6 | 135, 120, 4×5 | `#1E6B9B` |
| Kodak | Kodak Tri-X 400 (400TX) | 柯达 Tri-X / 400TX | 400 | 黑白负片 | B&W | 135, 120, 4×5 | `#2B2B2B` |
| Kodak | Kodak T-Max 100 (100TMX) | 柯达 T-Max 100 / TMX | 100 | 黑白负片 | B&W | 135, 120, 4×5 | `#D6C23E` |
| Kodak | Kodak T-Max 400 (400TMY) | 柯达 T-Max 400 / TMY | 400 | 黑白负片 | B&W | 135, 120, 4×5 | `#4A4A4A` |
| Kodak | Kodak T-Max P3200 (TMZ) | 柯达 P3200 高感黑白 | 3200 | 黑白负片 | B&W | 135 | `#1F1F1F` |
| Kodak | Kodak Ektapan 100 / 400 / 3200 | 柯达 Ektapan 黑白系列（2026直营） | 100/400/3200 | 黑白负片 | B&W | 135, 120, 大画幅 | `#3D3D3D` |
| Kodak | Kodak Eastman Double-X 5222 | 柯达5222 / Double-X 电影黑白 | 250 | 电影黑白 | B&W | 135分装 | `#595959` |
| Kodak | Kodak Vision3 50D (5203) | 柯达5203 / 50D 电影卷 | 50 | 电影彩负 | ECN-2 | 135/120分装 | `#E8C547` |
| Kodak | Kodak Vision3 50D (5203) AHU | 柯达5203无碳层 / 50D AHU | 50 | 无碳电影卷 | ECN-2（兼容C-41） | 135/120分装 | `#F0B92E` |
| Kodak | Kodak Vision3 200T (5213) | 柯达5213 / 200T 灯光电影卷 | 200 | 电影彩负 | ECN-2 | 135/120分装 | `#2E6F9E` |
| Kodak | Kodak Vision3 200T (5213) AHU | 柯达5213无碳层 / 200T AHU | 200 | 无碳电影卷 | ECN-2（兼容C-41） | 135/120分装 | `#3B82B6` |
| Kodak | Kodak Vision3 250D (5207) | 柯达5207 / 250D 电影卷 | 250 | 电影彩负 | ECN-2 | 135/120分装 | `#E09124` |
| Kodak | Kodak Vision3 250D (5207) AHU | 柯达5207无碳层 / 250D AHU | 250 | 无碳电影卷 | ECN-2（兼容C-41） | 135/120分装 | `#EB9C2D` |
| Kodak | Kodak Vision3 500T (5219) | 柯达5219 / 500T 夜景电影卷 | 500 | 电影彩负 | ECN-2 | 135/120分装 | `#1B4F72` |
| Kodak | Kodak Vision3 500T (5219) AHU | 柯达5219无碳层 / 500T AHU | 500 | 无碳电影卷 | ECN-2（兼容C-41） | 135/120分装 | `#24638E` |
| Kodak | Kodak Aerocolor IV 2460 | 柯达航空卷 / 2460 | 125 | 航空彩负 | C-41 | 135/120分装 | `#B83A2D` |

### 3.3 富士（Fujifilm）— 在产型号与经典冷冻库存常驻词条
（停产经典型号建议在 JSON 中标注 `status: "discontinued"` 便于筛选。）

| 品牌 | 标准英文名 | 常用中文简称/俗称 | ISO | 胶卷类型 | 冲洗工艺 | 常见画幅 | 代表参考色 (HEX) |
|---|---|---|---|---|---|---|---|
| Fujifilm | Fujifilm 200 | 富士200（美版/新版） | 200 | 彩负 | C-41 | 135 | `#00914C` |
| Fujifilm | Fujifilm 400 | 富士400（美版/新版） | 400 | 彩负 | C-41 | 135 | `#007A3D` |
| Fujifilm | Fujicolor C200 | 富士 C200 | 200 | 彩负 | C-41 | 135 | `#009A44` |
| Fujifilm | Fujicolor 100 (Japan) | 富士业务100 / 日版100 | 100 | 彩负 | C-41 | 135 | `#148F4B` |
| Fujifilm | Fujicolor Superia X-Tra 400 | 富士 X-Tra 400 | 400 | 彩负 | C-41 | 135 | `#00843D` |
| Fujifilm | Fujicolor Superia Premium 400 | 富士 SP400 / 日版400 | 400 | 彩负 | C-41 | 135 | `#0E6E3B` |
| Fujifilm | Fujicolor Pro 400H | 富士 400H（经典停产） | 400 | 专业彩负 | C-41 | 135, 120 | `#5A9E8F` |
| Fujifilm | Fujicolor Pro 160NS | 富士 160NS（经典停产） | 160 | 专业彩负 | C-41 | 120 | `#4A8C7C` |
| Fujifilm | Fujicolor Natura 1600 | 富士月光1600（经典停产） | 1600 | 高感彩负 | C-41 | 135 | `#2D3A6E` |
| Fujifilm | Fujichrome Provia 100F (RDP III) | 富士 RDP3 / Provia 100F | 100 | 彩色反转片 | E-6 | 135, 120, 4×5 | `#2B7A4B` |
| Fujifilm | Fujichrome Velvia 50 (RVP 50) | 富士 RVP50 / 维尔维亚50 | 50 | 彩色反转片 | E-6 | 135, 120, 4×5 | `#1C6B3A` |
| Fujifilm | Fujichrome Velvia 100 (RVP 100) | 富士 RVP100 / 维尔维亚100 | 100 | 彩色反转片 | E-6 | 135, 120, 4×5 | `#0F5A2E` |
| Fujifilm | Fujifilm Neopan 100 Acros II | 富士 Acros II / 二代黑白 | 100 | 黑白负片 | B&W | 135, 120 | `#262626` |
| Fujifilm | Fujifilm Eterna 250D / 250T / 500T | 富士永恒电影卷（分装库存） | 250/500 | 电影彩负 | ECN-2 | 135分装 | `#1F5E5B` |

### 3.4 伊尔福（Ilford）、哈曼（Harman）与肯特梅尔（Kentmere）
- **Harman 2025–2026 新品**：Harman RED 125（2025.02 135 / 06 120）、Kentmere Pan 200（2025 春 135/120）、Harman Phoenix II 200（2025.07 135/120，建议曝光 EI 100–200）、Harman Switch Azure 125（2026.03.05 135/120 RGB 错位创意色移卷：蓝转橘红、黄转蓝绿、红转紫粉）。

| 品牌 | 标准英文名 | 常用中文简称/俗称 | ISO | 胶卷类型 | 冲洗工艺 | 常见画幅 | 代表参考色 (HEX) |
|---|---|---|---|---|---|---|---|
| Ilford | Ilford HP5 Plus 400 | 伊尔福 HP5 | 400 | 黑白负片 | B&W | 135, 120, 4×5 | `#2E2E2E` |
| Ilford | Ilford FP4 Plus 125 | 伊尔福 FP4 | 125 | 黑白负片 | B&W | 135, 120, 4×5 | `#525252` |
| Ilford | Ilford Pan F Plus 50 | 伊尔福 Pan F 50 | 50 | 黑白负片 | B&W | 135, 120 | `#3B5998` |
| Ilford | Ilford Delta 100 Professional | 伊尔福 Delta 100 | 100 | 专业黑白 | B&W | 135, 120, 4×5 | `#6E6E6E` |
| Ilford | Ilford Delta 400 Professional | 伊尔福 Delta 400 | 400 | 专业黑白 | B&W | 135, 120 | `#3F3F3F` |
| Ilford | Ilford Delta 3200 Professional | 伊尔福 Delta 3200 | 3200 | 高感黑白 | B&W | 135, 120 | `#1A1A1A` |
| Ilford | Ilford XP2 Super 400 | 伊尔福 XP2（彩冲黑白） | 400 | 彩冲黑白 | C-41 | 135, 120 | `#7D3C98` |
| Ilford | Ilford SFX 200 | 伊尔福 SFX 200（近红外） | 200 | 扩展红敏/红外 | B&W | 135, 120 | `#A93226` |
| Ilford | Ilford Ortho Plus 80 | 伊尔福正色黑白80 | 80 | 正色黑白 | B&W | 135, 120, 4×5 | `#1F618D` |
| Ilford | Ilford Pan 100 / Pan 400 | 伊尔福 Pan 100 / 400 | 100/400 | 经济黑白 | B&W | 135 | `#5D6D7E` |
| Ilford | Ilford Ilfocolor 400 Plus | 伊尔福 400 彩色 | 400 | 彩负 | C-41 | 135 | `#D35400` |
| Kentmere | Kentmere Pan 100 | 肯特梅尔 100 | 100 | 经济黑白 | B&W | 135, 120 | `#4E6E81` |
| Kentmere | Kentmere Pan 200 | 肯特梅尔 200（2025新款） | 200 | 经济黑白 | B&W | 135, 120 | `#364F6B` |
| Kentmere | Kentmere Pan 400 | 肯特梅尔 400 | 400 | 经济黑白 | B&W | 135, 120 | `#2C3E50` |
| Harman | Harman Phoenix 200 | 哈曼凤凰一代 200 | 200 | 实验彩负 | C-41 | 135, 120 | `#E85D2A` |
| Harman | Harman Phoenix II 200 | 哈曼凤凰二代 / 蓝凤凰 200 | 200 | 彩负（二代） | C-41 | 135, 120 | `#2B6CB0` |
| Harman | Harman RED 125 | 哈曼红 125（红调卷） | 125 | Redscale 红调 | C-41 | 135, 120 | `#C0392B` |
| Harman | Harman Switch Azure 125 | 哈曼蓝移 125（2026新款） | 125 | 创意色移彩负 | C-41 | 135, 120 | `#008B9B` |

### 3.5 CineStill、Lomography、Fomapan、Rollei、Adox、Agfa、ORWO 及欧美精品品牌

| 品牌 | 标准英文名 | 常用中文简称/俗称 | ISO | 胶卷类型 | 冲洗工艺 | 常见画幅 | 代表参考色 (HEX) |
|---|---|---|---|---|---|---|---|
| CineStill | CineStill 50D | CineStill 50D | 50 | 除碳电影彩负 | C-41 | 135, 120 | `#F1C40F` |
| CineStill | CineStill 400D (400Dynamic) | CineStill 400D | 400 | 除碳电影彩负 | C-41 | 135, 120, 4×5 | `#E67E22` |
| CineStill | CineStill 800T | CineStill 800T 夜景红晕 | 800 | 除碳灯光电影卷 | C-41 | 135, 120 | `#1A5276` |
| CineStill | CineStill BwXX | CineStill BwXX（5222） | 250 | 电影黑白 | B&W | 135, 120 | `#333333` |
| Lomography | Lomography Color Negative 100 / 400 / 800 | Lomo 彩负 100 / 400 / 800 | 100/400/800 | 彩负 | C-41 | 135, 120, 110 | `#E74C3C` |
| Lomography | LomoChrome Purple XR 100–400 | Lomo 紫调卷 | 100–400 | 创意色移彩负 | C-41 | 135, 120, 110 | `#7D3C98` |
| Lomography | LomoChrome Metropolis XR 100–400 | Lomo 大都会（冷调低饱和） | 100–400 | 创意彩负 | C-41 | 135, 120, 110 | `#4D5656` |
| Lomography | LomoChrome Turquoise XR 100–400 | Lomo 绿松石色移卷 | 100–400 | 创意色移彩负 | C-41 | 135, 120, 110 | `#16A085` |
| Lomography | LomoChrome Color '92 / Sun-kissed | Lomo 92 复古彩负 | 400 | 复古彩负 | C-41 | 135, 120, 110 | `#D35400` |
| Lomography | Lomography Earl Grey 100 / Lady Grey 400 | Lomo 伯爵灰100 / 格雷夫人400 | 100/400 | 黑白负片 | B&W | 135, 120 | `#566573` |
| Lomography | Lomography Berlin Kino 400 / Potsdam Kino 100 | Lomo 柏林400 / 波茨坦100电影黑白 | 400/100 | 电影黑白 | B&W | 135, 120 | `#2C3E50` |
| Lomography | Lomography Fantôme Kino 8 / Babylon Kino 13 | Lomo 幻影8 / 巴比伦13超低感黑白 | 8/13 | 超低感黑白 | B&W | 135 | `#1C2833` |
| Fomapan | Fomapan 100 Classic | 福马 100 | 100 | 黑白负片 | B&W | 135, 120, 4×5 | `#2E86C1` |
| Fomapan | Fomapan 200 Creative | 福马 200 | 200 | 黑白负片 | B&W | 135, 120, 4×5 | `#D4AC0D` |
| Fomapan | Fomapan 400 Action | 福马 400 | 400 | 黑白负片 | B&W | 135, 120, 4×5 | `#229954` |
| Fomapan | Foma Retropan 320 Soft | 福马柔调 320 | 320 | 复古柔调黑白 | B&W | 135, 4×5 | `#7B241C` |
| Fomapan | Fomapan R 100 | 福马 R100 黑白正片 | 100 | 黑白反转片 | B&W Rev | 135 | `#B03A2E` |
| Rollei | Rollei RPX 25 / 100 / 400 | 禄来 RPX 25 / 100 / 400 | 25/100/400 | 黑白负片 | B&W | 135, 120 | `#C0392B` |
| Rollei | Rollei Retro 80S / Retro 400S | 禄来 Retro 80S / 400S | 80/400 | 航空近红外黑白 | B&W | 135, 120 | `#34495E` |
| Rollei | Rollei Superpan 200 | 禄来 Superpan 200 | 200 | 航空全色黑白 | B&W | 135, 120 | `#5D6D7E` |
| Rollei | Rollei Infrared 400 | 禄来红外 400 | 400 | 红外黑白 | B&W | 135, 120, 4×5 | `#922B21` |
| Rollei | Rollei Ortho 25 Plus | 禄来正色 25 | 25 | 高锐正色黑白 | B&W | 135, 120, 4×5 | `#1F618D` |
| Rollei | Rollei CN 200 (Color Negative) | 禄来 CN200 无色罩彩负 | 200 | 彩负 | C-41 | 135, 120 | `#E67E22` |
| Adox | Adox CMS 20 II | Adox CMS 20（超高解像力） | 20 | 超微粒黑白 | B&W | 135, 120 | `#1B2631` |
| Adox | Adox CHS 100 II / Silvermax 100 / HR-50 | Adox 经典黑白系列 | 100/50 | 黑白负片 | B&W | 135, 120, 4×5 | `#900C3F` |
| Adox | Adox Scala 50 / Scala 160 | Adox Scala 黑白正片 | 50/160 | 黑白反转片 | B&W Rev | 135 | `#581845` |
| Adox | Adox Color Mission 200 | Adox 色彩使命 200 | 200 | 彩负 | C-41 | 135 | `#D94F2A` |
| AgfaPhoto | AgfaPhoto APX 100 / APX 400 | 爱克发 APX 100 / 400 | 100/400 | 黑白负片 | B&W | 135 | `#D62828` |
| AgfaPhoto | AgfaPhoto Vista Plus 200 / 400 | 爱克发 Vista（经典停产） | 200/400 | 彩负 | C-41 | 135 | `#E63946` |
| ORWO | ORWO Wolfen NC400 / NC500 | 奥沃狼族 NC400 / NC500 | 400/500 | 德产彩负 | C-41 | 135, 120 | `#2C5F2D` |
| ORWO | ORWO Wolfen UN54 / NP100 / P400 | 奥沃电影黑白系列 | 100/400 | 电影黑白 | B&W | 135 | `#2F3640` |
| Candido | Candido 200 / 400 / 800 | Candido 200 / 400 / 800（英国除碳卷） | 200/400/800 | 除碳电影彩负 | C-41 | 135, 120 | `#F39C12` |
| Dubblefilm | Dubblefilm Apollo / Bubblegum / Jelly / Pacific 200 | Dubblefilm 创意预曝彩负系列 | 200 | 创意预曝彩负 | C-41 | 135, 120 | `#E84393` |
| Dubblefilm | Dubblefilm Glitch 200 | Dubblefilm Glitch 黑白 | 200 | 黑白负片 | B&W | 135 | `#4A4A4A` |
| Ferrania | Film Ferrania P30 Alpha / Orto 50 | 意大利法拉尼亚 P30 / Orto | 80/50 | 电影/正色黑白 | B&W | 135 | `#8E44AD` |
| Bergger | Bergger Pancro 400 | 法国百格 400 | 400 | 双乳剂黑白 | B&W | 135, 120, 4×5 | `#2E4053` |
| Kosmo Foto | Kosmo Foto Mono 100 / Agent Shadow 400 | 宇宙胶片 100 / 特工400 | 100/400 | 黑白负片 | B&W | 135, 120 | `#C0392B` |
| Film Washi | Film Washi S / W / X | 和纸胶片（声音记录/手工宣纸/无色罩彩负） | 50/25/400 | 艺术实验卷 | B&W/C-41 | 135, 120 | `#7F8C8D` |
| SantaColor | SantaColor 100 | 芬兰圣诞卷 100（2460 航空乳剂） | 100 | 航空彩负 | C-41 | 135 | `#B8292F` |
| JCH | JCH StreetPan 400 | 东京街拍盘 400 | 400 | 近红外黑白 | B&W | 135, 120 | `#212121` |

### 3.6 国产胶片品牌（乐凯 2025–2026 复兴系列、上海 GP3、公元等）
- **乐凯复兴节点**：2025 年 7 月重启 Lucky C200，2026 年上市 Lucky C400，**2026 年 12 月 9 日**正式发售 **Lucky Mono 400**（ISO 400 彩冲黑白卷，C-41 工艺，绿基片底，对标 Ilford XP2）。

| 品牌 | 标准英文名 | 常用中文简称/俗称 | ISO | 胶卷类型 | 冲洗工艺 | 常见画幅 | 代表参考色 (HEX) |
|---|---|---|---|---|---|---|---|
| Lucky | Lucky Color C200 | 乐凯 C200（2025复活彩负） | 200 | 国产彩负 | C-41 | 135 | `#C8102E` |
| Lucky | Lucky Color C400 | 乐凯 C400（2026新款彩负） | 400 | 国产彩负 | C-41 | 135 | `#A61C2B` |
| Lucky | Lucky Mono 400 | 乐凯 Mono 400（2026.12 彩冲黑白） | 400 | 国产彩冲黑白 | C-41 | 135 | `#2E6F5E` |
| Lucky | Lucky SHD 100 / SHD 400 | 乐凯 SHD 100 / 400 黑白 | 100/400 | 国产黑白 | B&W | 135, 120 | `#B71C1C` |
| Shanghai | Shanghai GP3 100 / GP3 400 | 上海 GP3 100 / 400 | 100/400 | 国产黑白 | B&W | 135, 120, 4×5, 8×10 | `#1E4D8C` |
| Era | Era 100 (Gongyuan) | 公元 100（经典国产黑白） | 100 | 国产黑白 | B&W | 135, 120 | `#8B2635` |
| Reflx Lab | Reflx Lab Pro 100 / 400D / 800T | 莱克实验室分装系列 | 100/400/800 | 分装彩负/电影卷 | C-41/ECN-2 | 135, 120 | `#E06D1B` |

---

## 四、经典与现代胶片相机及镜头词典

### 4.1 器材数据库智能记忆联想与铭牌规范展示机制
1. **卡口联动与固定镜头自动带出**：选中可换镜头机身（如 `Leica M6`、`Nikon FM2`）后按卡口置顶过滤镜头；选中固定镜头机型（如 `Contax T2`、`Lomography MC-A`、`Rollei 35AF`、`Pentax 17`）自动预填固定镜头规格。
2. **中英文俗称模糊检索**：如“喵2”→`Olympus µ[mju:]-II`、“大F”→`Nikon F`、“七枚玉”→`Summicron-M 35mm f/2 (4th)`、“太苦玛”→`SMC Takumar 50mm f/1.4`。
3. **光学铭牌标准化排版**：统一焦段空格、光圈格式（`f/2` 或 `F2.0` 全局可选）、罗马数字大写（`II`、`III`）及光学镀膜标识（`T*`、`ASPH.`）。
4. **整卷器材套组记忆（Roll Kit Presets）**：保存常用“机身 + 镜头 + 胶卷”三元组，导入整卷扫描图时一键批量写入。

### 4.2 全品牌经典与现代胶片相机机身标准词典

| 品牌体系 | 类别涵盖 | 胶片圈活跃代表机型（铭牌标准英文展示名） | 卡口 / 标配固定镜头规格 |
|---|---|---|---|
| **近年现代新款胶片机（2022–2026）** | 半格 / 紧凑 AF / 经典复刻 | Pentax 17（2024半格）、Rollei 35AF（MiNT 2024）、Lomography Lomo MC-A（2025.10）、Analogue aF-1（2025–2026）、Leica M6 (2022 Reissue)、Leica MP、Leica M-A (Typ 127)、Kodak Ektar H35 / H35N、MiNT InstantKon RF70 / TL70 | Pentax 17（25mm f/3.5，等效 35mm）；Rollei 35AF（35mm f/2.8）；Lomo MC-A（32mm f/2.8 五片五组玻璃镜，LiDAR AF）；Analogue aF-1（35mm f/2.8） |
| **Nikon（尼康）** | SLR 单反 / 旁轴 / P&S | Nikon F、F2、F3 / F3HP、F4、F5、F6、FM、FM2 / FM2n、FM3A、FE / FE2、FA、FG、Nikonos V（水下）；旁轴 S2 / S3 / SP；高端便携 35Ti、28Ti、L35AF | Nikon F-Mount；Nikon S-Mount；35Ti（35mm f/2.8）；28Ti（28mm f/2.8） |
| **Canon（佳能）** | SLR 单反 / 旁轴 / P&S / 半格 | Canon F-1 / New F-1、AE-1 / AE-1 Program、A-1、AV-1、T90、EOS-1V、EOS-3、EOS 5 / 50；旁轴 Canon 7 / 7s、P、Canonet QL17 GIII；半格 Demi EE17；便携 Autoboy / Sure Shot、Epoca | Canon FD；Canon EF；Leica M39（LTM）；QL17（40mm f/1.7） |
| **Olympus（奥林巴斯）** | SLR 单反 / 半格 / P&S | OM-1 / OM-1n、OM-2 / OM-2n、OM-3 / OM-3Ti、OM-4 / OM-4Ti；半格 PEN F / FT / FV、PEN EE-3、PEN-D；便携 XA / XA2、µ[mju:]-I、µ[mju:]-II（喵2）、µ[mju:] Zoom、35 SP / 35 RC / Trip 35 | Olympus OM-Mount；PEN F Mount；µ-II（35mm f/2.8）；XA（35mm f/2.8） |
| **Pentax（宾得）** | SLR 单反 / 120中画幅 / P&S / 半格 | Spotmatic SP / SP II、K1000、MX、ME Super、LX、MZ-S；中画幅 Pentax 67 / 67II、645 / 645N / 645NII；便携 Espio Mini、PC35AF；新款半格 Pentax 17 | M42 螺口；Pentax K-Mount；Pentax 67；Pentax 645 |
| **Minolta（美能达）** | SLR 单反 / 旁轴 / P&S | SR-T 101、XD-7 / XD-11、X-700、X-370、α-7 / Dynax 7、α-9；旁轴 CLE、Hi-Matic 7sII / F / E；高端便携 TC-1、Riva Mini | Minolta SR/MD；Minolta A-Mount；Leica M-Mount（CLE）；TC-1（G-Rokkor 28mm f/3.5） |
| **Fujifilm（富士）** | 120中画幅 / 宽幅 / 旁轴 / P&S | 中画幅旁轴 GW690 / GW690III（大徕卡）、GSW690III、GA645 / GA645i / GA645Zi、GS645S、GF670 / GF670W、GX680；宽幅 TX-1 / TX-2、GX617；便携 KLASSE W / S、Natura Classica / Black F1.9、Tiara / Cardia Mini | 多为固定 EBC Fujinon 镜头；TX 卡口（同 XPan）；GF670（80mm f/3.5） |
| **Contax / Yashica（康泰时/雅西卡）** | SLR / 旁轴 / P&S / 120中画幅 / 双反 | Contax RTS / RTS II / RTS III、Aria、139Q、S2、RX；自动旁轴 G1、G2；高端便携 T、T2、T3、TVS / TVS II / III；中画幅 Contax 645；雅西卡双反 Yashica Mat-124G、旁轴 Electro 35 GSN、便携 Yashica T4 / T5 | Contax/Yashica（C/Y）；Contax G；Contax 645；T2（38mm f/2.8）；T3（35mm f/2.8） |
| **Mamiya（玛米亚）** | 120中画幅单反 / 旁轴 / 双反 | 中画幅单反 RB67 Pro-S / Pro-SD、RZ67 / RZ67 Pro II、645 1000S / Pro / Pro TL / Super / 645AF；中画幅旁轴 Mamiya 6 / 6 MF、Mamiya 7 / 7II；双反 C220 / C330；旁轴 Press Universal | Mamiya RB/RZ、M645、Mamiya 6/7、TLR 可换双镜头组 |
| **Bronica（勃朗尼卡）** | 120中画幅单反 / 旁轴 | ETR / ETRS / ETRSi（6×4.5）、SQ-A / SQ-Ai / SQ-B（6×6）、GS-1（6×7）、S2A、RF645（中画幅旁轴） | Zenzanon PE（ETR）、PS（SQ）、PG（GS-1）、RF（RF645） |
| **Ricoh / Konica（理光/柯尼卡）** | 便携街拍 / 旁轴 / SLR | 理光 GR1 / GR1s / GR1v、GR21、XR-P；柯尼卡 Hexar AF（巧思）、Hexar RF（巧思 RF）、Big Mini BM-201 / BM-301 / F、Autoreflex T3、C35 | GR1v（28mm f/2.8）；GR21（21mm f/3.5）；Hexar AF（35mm f/2）；Hexar RF（M-Mount） |
| **Leica（徕卡·德系）** | 旁轴 / SLR / 便携 | 经典 M 旁轴 M2、M3、M4 / M4-P、M5、M6 / M6 TTL、M7、MP、M-A、CL；螺口巴纳克 IIIa / IIIc / IIIf / IIIg；单反 R3–R9 / Leicaflex SL2；便携 Minilux、CM | Leica M-Mount；Leica M39（LTM）；Leica R-Mount；Minilux/CM（40mm f/2.4） |
| **Rollei / Voigtländer / Zeiss Ikon（德系）** | 双反 TLR / 便携 / 旁轴 / 120单反 | 禄来双反 Rolleiflex 2.8F / 2.8GX / 2.8FX、3.5F / 3.5E、Rolleicord Vb；紧凑 Rollei 35 / 35S / 35SE / 35T / 35AF；中画幅 SL66 / 6008i；福伦达 Bessa R / R2A / R3A / R4A / R2M / R3M、Bessa 667；蔡司 Zeiss Ikon ZM、Contaflex、Super Ikonta | 固定 Planar/Xenotar 75mm f/3.5 或 80mm f/2.8；Rollei 35S（Sonnar 40mm f/2.8）；Bessa/ZM（M-Mount / LTM） |
| **Hasselblad（哈苏·瑞典）** | 120中画幅 / 宽幅 | V 系统 500C、500C/M、501CM、503CX / 503CW、2000FC / 203FE、SWC / 903SWC / 905SWC；宽幅 XPan / XPan II；H 系统 H1 / H2 | Hasselblad V-Mount（Carl Zeiss C/CF/CFE/CB）；SWC（Biogon 38mm f/4.5）；XPan 卡口 |
| **俄系经典（苏联/俄罗斯）** | 旁轴 / SLR / 中画幅 / 宽幅 | Zenit-E / 122 / TTL；Zorki-4 / 4K；FED-2 / 3 / 5；Kiev 4 / 4A（康泰时旁轴系）、Kiev 60 / 88 / 88CM（120中画幅）；LOMO LC-A / LC-A+、Horizon 202 / S3 Pro（摇头宽幅机）、Lubitel 166B（双反） | M42 / M39（LTM）；Contax RF；Pentacon Six（P6）；Kiev 88 螺口；LC-A（Minitar-1 32mm f/2.8） |
| **国产经典（中国）** | 双反 TLR / SLR / 旁轴 / 宽幅 / 大画幅 | 海鸥 Seagull 4A / 4A-107 / 4A-109 / 4B / 4B-1（双反）、DF-1 / DF-2 / DF-300（单反）；凤凰 Phenix 205 / 205E（旁轴）、DC303 / JG50（单反）；长城 Great Wall DF-4（120单反）；珠江 Pearl River S-201；红梅 Hongmei 1；大画幅 沙慕尼 Chamonix 45F-2 / 45N-2、神豪 Shen Hao、高坚宽幅 617 | 海鸥双反（75mm f/3.5）；海鸥 DF（MD 卡口）；凤凰 DC（PK 卡口）；凤凰 205（50mm f/2.8）；大画幅 Linhof 镜头板 |
| **宽幅 / 大画幅 / 即影即有专项** | 4×5 / 8×10 / 617 / 拍立得 | 大画幅 Linhof Master Technika、Sinar P2 / F2、Toyo-Field 45A、Intrepid 4×5 Mk5、Graflex Speed Graphic；宽幅 Linhof Technorama 617s III、Noblex 150；拍立得 Polaroid SX-70 / SLR 680 / I-2、Fujifilm Instax Wide 400 / Mini 99 / SQ6 | 大画幅 Copal 0/1/3 快门镜组（Schneider、Rodenstock、Nikkor-W、Fujinon-W） |

### 4.3 高频经典胶片镜头词典与铭牌规范展示表

| 卡口/光学体系 | 高频经典镜头标准英文铭牌名 | 常用中文简称/俗称 | 典型适用机身 |
|---|---|---|---|
| **Leica M / LTM** | Summicron-M 35mm f/2（八枚玉/六枚玉/七枚玉/ASPH.）、Summilux-M 35mm f/1.4（钢嘴/Pre-ASPH/FLE）、Summicron-M 50mm f/2（刚性/DR/现行）、Summilux-M 50mm f/1.4 ASPH.、Noctilux-M 50mm f/1.0 / f/0.95、Elmarit-M 28mm f/2.8 ASPH.、Summaron-M 35mm f/2.8 / 28mm f/5.6 | 七枚玉、八枚玉、夜神、小光圈28、50/2 现行 | Leica M2–M7 / MP / M-A、Bessa、Zeiss Ikon ZM |
| **Voigtländer / Zeiss ZM（M口副厂主力）** | Voigtländer Nokton Classic 35mm f/1.4 II、Ultron Vintage Line 35mm f/2 Asph.、Color-Skopar 35mm f/2.5 PII、Nokton 40mm f/1.4 / 50mm f/1.5、Heliar Classic 50mm f/1.5；Carl Zeiss Biogon T* 35mm f/2 ZM、Planar T* 50mm f/2 ZM、C Sonnar T* 50mm f/1.5 ZM | 福伦达35/1.4、小八枚、彩斯科普、蔡司ZM35/2、ZM50/2 | Leica M 系列、Bessa R2A/R3A、Hexar RF |
| **Nikon F-Mount** | AI-S Nikkor 50mm f/1.4、AI-S Nikkor 50mm f/1.2、AI-S Nikkor 35mm f/1.4 / f/2、AI-S Nikkor 28mm f/2.8（近摄0.2m）、AI-S Nikkor 105mm f/2.5、Series E 50mm f/1.8、AF Nikkor 50mm f/1.4D / 85mm f/1.4D | 尼康50/1.4、105/2.5人像王、28/2.8近摄王、百变妖 | Nikon F/F2/F3/FM2/FE2/FM3A/F6 |
| **Canon FD / FL** | Canon New FD 50mm f/1.4、FD 55mm f/1.2 S.S.C.、New FD 50mm f/1.2L、New FD 35mm f/2（凹玉/新版）、New FD 28mm f/2.8、New FD 85mm f/1.2L | 佳能 FD 50/1.4、55/1.2 SSC、凹玉35/2 | Canon F-1、AE-1、A-1、T90 |
| **Olympus OM** | G.Zuiko Auto-S 50mm f/1.4、Zuiko Auto-S 50mm f/1.8、Zuiko Auto-W 28mm f/2.8 / f/2、Zuiko Auto-W 35mm f/2 / f/2.8、Zuiko Auto-T 85mm f/2、Zuiko Auto-Macro 90mm f/2 | 奥巴50/1.4、28/2.8、90微 | Olympus OM-1/2/3/4Ti |
| **Pentax K / M42** | SMC Takumar 50mm f/1.4（八片/七片太苦玛）、Super-Takumar 55mm f/1.8、SMC Pentax-M 50mm f/1.4 / f/1.7、SMC Pentax-M 40mm f/2.8（饼干头）、SMC Pentax-FA 43mm f/1.9 Limited、FA 77mm f/1.8 Limited、FA 31mm f/1.8 Limited | 太苦玛50/1.4、宾得三公主（31/43/77） | Pentax SP、K1000、MX、LX、MZ-S |
| **Minolta SR/MD** | MC Rokkor-PG 50mm f/1.4、MC Rokkor-PF 58mm f/1.4、MC Rokkor-PG 58mm f/1.2（鹰眼）、MD W.Rokkor 28mm f/2.8 / 35mm f/2.8、M-Rokkor 40mm f/2（CLE 标头） | 美能达鹰眼58/1.2、40/2小饼干 | Minolta X-700、XD-7、SR-T 101、CLE |
| **Contax C/Y & G** | Carl Zeiss Planar T* 50mm f/1.4 MMJ/AEJ、Planar T* 50mm f/1.7、Distagon T* 28mm f/2.8 / 35mm f/1.4、Planar T* 85mm f/1.4；G 口 Carl Zeiss Planar T* 45mm f/2、Biogon T* 28mm f/2.8、Planar T* 35mm f/2、Sonnar T* 90mm f/2.8、Hologon T* 16mm f/8 | 康泰时50/1.4、G45神头、G28、G35 | Contax RTS/Aria、Contax G1/G2 |
| **Hasselblad V & XPan** | Carl Zeiss Planar T* 80mm f/2.8 C/CF/CFE、Distagon T* 50mm f/4 CF FLE、Distagon T* 60mm f/3.5 CF、Planar T* 100mm f/3.5 CF、Makro-Planar T* 120mm f/4 CF、Sonnar T* 150mm f/4 / 180mm f/4 CF；XPan Hasselblad 45mm f/4、30mm f/5.6、90mm f/4 | 哈苏80/2.8标头、50/4 FLE、100/3.5神头、XPan 45/4 | Hasselblad 500C/M、503CW、XPan |
| **120 日系中画幅（Mamiya / Pentax / Contax 645 / Bronica）** | SMC Pentax 67 105mm f/2.4、Pentax 67 55mm f/4、90mm f/2.8；Mamiya-Sekor Z 110mm f/2.8W（RZ67 标头）、Sekor C 90mm f/3.8（RB67）、Mamiya 7 N 80mm f/4 L、65mm f/4 L、43mm f/4.5 L、Mamiya-Sekor C 80mm f/1.9（645 大光圈）；Carl Zeiss Planar T* 80mm f/2（Contax 645）；Zenzanon-PS 80mm f/2.8（Bronica SQ） | 宾得105/2.4大眼睛、玛米亚110/2.8、M7 80/4、康泰时645 80/2 | Pentax 67、Mamiya RZ67/RB67/7II/645、Contax 645、Bronica SQ |
| **俄系经典镜头（M39 / M42）** | Helios-44-2 58mm f/2（八羽怪旋焦）、Jupiter-8 50mm f/2、Jupiter-3 50mm f/1.5、Jupiter-9 85mm f/2、Industar-61 L/D 55mm f/2.8（星芒镜）、Mir-1B 37mm f/2.8 | 八羽怪58/2、木星8、木星9、红星55/2.8 | Zenit、Zorki、FED、转接各类机身 |

---

## 五、面向 Flimini 产品落地的四步工程路线图
1. **合规护栏前置（MVP 提审硬门槛）**：构建脚本静态检查 `.app` 资源包、App Store Connect 全语言元数据及截图，确保零第三方相机/胶卷图形 Logo 与品牌独占词汇；仅内置 SIL OFL 1.1 字体并在“开源许可”页完整列明版权声明；设置面板优先完成本地自定义 SVG/PNG 导入、安全清洗与关键词匹配覆盖功能。
2. **模板引擎响应式实现**：以照片长边 `L` 百分比模型落地五大高频铭牌模板与三套 WCAG 2.1 验证相纸主题，拍立得模板提供“通用宽底”与“物理相纸锁定（Polaroid 600 / Instax Mini / Square / Wide）”双模式切换，超宽画幅引入短边比例钳制保护。
3. **本地 JSON 词典与联想引擎上线**：将第三、四部分编译为只读 `films.json` 与 `gears.json`，配套中英文别名、拼音首字母、ISO 与卡口联动检索，置顶支持 2025–2026 新卷（Vision3 AHU、Kodacolor 100/200、Phoenix II、Switch Azure 125、Kentmere 200、乐凯 C200/C400/Mono 400）与新款胶片机（Pentax 17、Rollei 35AF、Lomo MC-A）。
4. **暗房级画质与隐私导出闭环**：导出管线标配广色域 ICC（Display P3 / sRGB）保留、无损 PNG 或 JPEG Q100（4:4:4 色度采样）输出、以及一键剥离 GPS 隐私定位信息。