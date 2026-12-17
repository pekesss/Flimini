# Flimini 闭源商业化与开源协议全量合规审计报告

> 审计日期：2026-12-17  
> 审计目标：验证 Flimini 桌面端（Windows 正式内测版 + 未来 Apple Mac App Store 闭源收费上架）在代码依赖、字体资产、本地 AI 模型与商标合规方面**零传染性风险（零 GPL / AGPL / SSPL）**。

---

## 一、审计结论总览

| 类别 | 检查范围 | 发现 GPL/AGPL | 商业闭源合规状态 |
|---|---|---|---|
| **Rust 核心依赖** | `core/Cargo.toml` 及全部 505 个传递依赖（`cargo metadata`） | **0 个** | **通过**（MIT / Apache-2.0 / BSD / ISC / Zlib / Unicode-3.0 / 未修改 MPL-2.0） |
| **前端运行时依赖** | `app/package.json` 全部运行时依赖 | **0 个** | **通过**（MIT / Apache-2.0 / ISC） |
| **内嵌字体资产** | `core/assets/fonts/` 与 `app/public/fonts/`（4 款静态 TTF） | **0 个** | **通过**（SIL Open Font License 1.1） |
| **本地离线 AI 模型** | `core/assets/models/orientation_model_v2_0.9882.onnx` | **0 个** | **通过**（MIT License，100% 离线推理） |
| **第三方品牌与商标** | 铭牌水印、词典与暗盒/片边元素 | 无第三方矢量 Logo | **通过**（符合 Apple App Store 审核准则 5.2） |

---

## 二、Rust 依赖审计明细（505 Crates）

经 `cargo metadata --format-version 1` 自动化全量扫描：

- **宽松开源协议（498 Crates）**：`MIT`、`Apache-2.0`、`MIT OR Apache-2.0`、`BSD-2-Clause`、`BSD-3-Clause`、`ISC`、`Zlib`、`Unlicense`、`0BSD`、`CC0-1.0`、`Unicode-3.0`、`BlueOak-1.0.0`。
- **多协议可选（2 Crates）**：`r-efi`（`MIT OR Apache-2.0 OR LGPL-2.1-or-later`）——商业发行时选用 **MIT / Apache-2.0** 协议，无传染性。
- **弱文件级协议（5 Crates，均未修改）**：`cssparser`、`cssparser-macros`、`dtoa-short`、`option-ext`、`selectors`（均为 Tauri 生态间接依赖，协议为 **MPL-2.0**）。MPL-2.0 允许未修改的库与闭源商业代码静态/动态链接发布，仅需保留版权声明（已在应用内「关于与开源许可」弹窗中完整声明）。

---

## 三、前端运行时依赖明细

- `react` / `react-dom` — **MIT**
- `@tauri-apps/api` / `@tauri-apps/plugin-dialog` — **Apache-2.0 OR MIT**
- `lucide-react` — **ISC**

---

## 四、内嵌字体与 AI 模型合规

- **IBM Plex Sans / IBM Plex Mono** — SIL Open Font License 1.1（允许随闭源商业软件打包分发，禁止单独转售字体文件本身）。
- **DM Serif Display** — SIL Open Font License 1.1。
- **中文字体策略**：不打包体积庞大的第三方商业中文字体，导出时自动安全读取操作系统自带系统字体（Windows `msyh.ttc` / macOS `PingFang.ttc`），零版权风险且零安装包体积膨胀。
- **Deep Image Orientation Detection ONNX** — MIT License，纯本地 `tract-onnx` 离线推理，无任何用户照片上传云端。

---

## 五、App Store 审核准则 5.2 商标合规防线

- 软件不内置任何相机或胶卷厂商的受版权保护矢量商标（如 Leica 红标、Kodak/Fuji 图形 Logo）。
- 胶卷与器材词典仅以纯文本描述用户拍摄的胶卷/机身/镜头型号（属于合理描述性使用），品牌徽标支持用户自行导入个人私用 PNG/SVG。
