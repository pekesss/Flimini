# Flimini 技术路线规划与 GitHub 开源借鉴清单

---

## 一、核心研发策略：先拆解成熟商业客户端 + 合法单点借鉴 + 自建干净骨架

1. **先对标成熟桌面客户端再动手**：在进入正式编码前，先系统拆解成熟商业摄影客户端（如 Apple Photos、Photo Mechanic、Darkroom、Lightroom 等）的核心功能清单与必备底层基建（撤销重做、色彩管理、快捷键体系、崩溃恢复、导出队列等），明确“必须做好哪些事、果断砍掉哪些冗余”。
2. **闭源商业合规**：本项目定位为**闭源商业软件，计划上架 Apple App Store 收费**。参考 GitHub 开源项目时仅借鉴架构思路与交互设计，**严禁复制 GPL/AGPL 等传染性协议源码**，第三方依赖严格限定在 MIT / Apache-2.0 / BSD 等商业友好协议内。
3. **保持轻量与苹果级审美**：不直接魔改庞大旧项目，以 Apple 生态的精致审美与原生质感为标准，精益求精。

---

## 二、推荐桌面端技术栈基线（Phase 1 起步方案）

> 当前处于架构确立与成熟客户端对标阶段，尚未初始化构建脚手架；若针对 Mac App Store 审核/跨平台体验有更优方案，可在 Phase 1 启动前确认并更新本文档。

| 层级 | 目录 | 推荐技术栈 | 选择原因（为什么轻快、好维护） |
|---|---|---|---|
| **桌面外壳 & 底层核心** | `core/` | **Tauri v2 + Rust + SQLite** | 安装包约 10MB 级（远小于 Electron/Bridge）；Rust 原生多线程解码 50MB+ BMP/TIFF 速度极快；SQLite 本地存储胶卷档案与非破坏性修图参数，离线零依赖，并支持打包为 macOS App Store 沙盒应用。 |
| **前端界面 & 预览** | `app/` | **React + TypeScript + Tailwind CSS** | 生态成熟、AI 协作编写准确度最高；极易打磨出类 Apple Photos 的精致排版、流畅键盘选片流以及所见即所得的留白/Logo 模板预览。 |
| **图像处理 & 导出** | `core/` | Rust 商业友好协议图像库（`image` / `fast_image_resize` / `kamadak-exif` 等） | 负责后台快速生成缩略图与高清预览图、BMP/TIFF 转 JPG/PNG、应用调色裁剪参数、高分辨率合成留白/水印并写入 EXIF。 |
| **轻量 AI 辅助层** | `ai/` | **通用 OpenAI 兼容多模态 API（开发期默认硅基流动 SiliconFlow）+ 本地像素特征兜底** | 国内直连、不绑死单一厂商，通过低分辨率压缩缩略图完成拍照/一句话建档、回片文件夹认领、整卷 Contact Sheet 横竖正方向识别与中文语义打标；无需内置数 GB 本地模型，未填 Key 时核心看图/选片/修图/导出 100% 纯离线可用。 |

---

## 三、GitHub 开源项目借鉴对照表

| 参考项目（GitHub） | 技术栈 | 值得 Flimini 借鉴的部分（抄什么） | 明确舍弃的部分（不抄什么） |
|---|---|---|---|
| **[copicseal/copicseal](https://github.com/copicseal/copicseal)**（可图匠） | Tauri + React + TS | 与 Flimini 推荐技术栈高度一致；重点借鉴其**照片留白排版引擎、相机品牌 Logo 映射、参数铭牌模板与高分辨率导出渲染**。 | 仅服务数码 EXIF 的强绑定逻辑（Flimini 需改为优先读取胶卷档案表）。 |
| **[yomete/scancorrect](https://github.com/yomete/scancorrect)** | Electron + React + TS | 专门面向胶片扫描件的极简交互；借鉴其**相机/镜头/胶卷型号 EXIF 字段标准与批量回写扫描件流程**。 | Electron 较重的运行体积。 |
| **[erdemkosk/apertin](https://github.com/erdemkosk/apertin)** | Rust | 借鉴其**极速看图架构、零卡顿预览缓存策略以及卡片/键盘流极速筛片（保留/废片）状态机**。 | 数码相机 RAW 二进制专属解析依赖。 |
| **[DavidPandleton/photo-sorter-v3](https://github.com/DavidPandleton/photo-sorter-v3)** | Desktop + SQLite | 借鉴其**键盘驱动的大批量选片分组逻辑与 SQLite 状态持久化模型**。 | 直接移动/改写原文件夹结构的破坏性分拣方式（Flimini 严守非破坏性原则）。 |
| **[pasqualkreher/rollfilm](https://github.com/pasqualkreher/rollfilm)** | Desktop | 借鉴其**本地优先的按卷管理体验与本地语义搜图思路**。 | 复杂的第三方服务器同步（如 Immich 同步）依赖。 |

---

## 四、MVP 分阶段落地路线图

- **Phase 0（已完成）**：确定项目目录架构、需求基线、技术路线与多 AI 协作宪章。
- **Phase 1（核心闭环 MVP —— 先能用起来）**：
  - 胶卷建档（待冲扫 / 已回片）与本地文件夹导入（JPG / BMP / TIFF）；
  - 后台预览缓存 + 毫秒级键盘选片（保留/废片/100% 查焦点）；
  - 基础 90° 旋转、裁剪与纯净原图批量转 JPG / PNG（支持写入胶卷 EXIF）。
- **Phase 2（苹果式轻修与积木式出片）**：
  - “一键自动调色”算法 + 白平衡（色温/色调）+ 极简基础光影滑块 + 同卷一键同步 + 一键复原；
  - 导出面板三层可选开关（纯原图 / 留白边框 / 相机与胶卷 Logo 铭牌）及个人模板保存。
- **Phase 3（轻量 AI 提效闭环）**：
  - 一句话懒人建档解析 + 回片文件夹智能匹配认领；
  - 本地 AI 疑似废片预标记（脱焦/过欠曝）+ 画面语义自动识别横竖正方向；
  - 本地自然语言搜图（按场景/主体找片）。
- **Phase 4（跨端拓展）**：
  - 在保持统一胶卷档案数据结构的前提下，探索移动端 App 或微信小程序轻量伴侣。
