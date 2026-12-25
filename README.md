# Flimini

**Flimini** 是一款专为胶片摄影师打造的**轻量化电子档管理、暗房观片台、极速选片与出片桌面工具**（100% 本地离线运行、原片绝对只读）。

> ### ⬇️ 立即下载体验（Windows v0.1.0 公测版）
> - **直接下载安装程序**：前往 [Releases 最新版本](https://github.com/pekesss/Flimini/releases/latest) 下载 `Flimini_0.1.0_x64-setup.exe`（中文安装向导、免管理员权限、零注册、纯离线）
> - **问题反馈与功能建议**：欢迎在 [Issues](https://github.com/pekesss/Flimini/issues) 提交 Bug、想要的 135/120 胶卷边码型号或新功能需求

---

## 为什么做 Flimini？

胶片摄影师在拿到冲扫电子档后，常面临几个反复出现的真实痛点：
1. **寄卷回片对不上号**：寄给淘宝冲扫店冲洗扫描后，经百度网盘收回的文件夹只有编号，没有 EXIF；一次寄多卷时很难分清哪卷是富士、哪卷是柯达。
2. **原扫文件杂且重**：冲扫原件包含 JPG、BMP、TIFF 等多种格式，单张动辄几十 MB，用 Adobe Bridge 等传统软件打开笨重且切图卡顿。
3. **废片多、每次必筛**：胶片拍摄不确定性高，脱焦、严重过曝/欠曝及横竖倒置非常常见，每卷回来第一件事就是快速选片。
4. **轻度出片门槛高**：发朋友圈、小红书等平台前，只需基础调色、裁剪转向、可选留白/相机或胶卷 Logo 水印并批量转成 JPG/PNG，不需要 Photoshop / Lightroom 那样沉重复杂的专业修图流程。

---

## 四大核心能力闭环

1. **寄前预建档 + AI 懒人认领**
   寄卷前随手记下（或直接一句话交给 AI 整理）胶卷型号、拍摄地点/场景主题、机身镜头与冲扫店铺；网盘回片导入时，AI 辅助匹配对应的待回片档案，导出时支持自动补写 EXIF。
2. **BMP / TIFF 毫秒级看图 + AI 辅助极速选片**
   后台自动生成轻量预览缓存，实现零延迟切图与 100% 焦点检查；AI 自动预标记疑似脱焦/曝光废片（绝不自动删片），并识别画面内容把躺倒的竖构图照片转正。
3. **苹果相册式几何与轻调色**
   对标 Apple Photos 的直觉体验：一键自动优化、白平衡（色温/色调）与核心基础滑块、自由旋转裁剪、同卷一键同步参数、随时一键复原原片。
4. **积木式导出（留白 / Logo / 水印全可选）**
   默认纯净原图批量转 JPG / PNG；按需自由开关“留白边框”与“相机/胶卷铭牌水印”，直接读取胶卷档案信息并可保存为常用出片模板。

---

## 项目目录架构

```text
D:\Flimini\
├── README.md                        # 项目总览与导航（当前文件）
├── AGENTS.md                        # 多 AI 助手协作宪章与开发红线（统一规范）
├── CLAUDE.md                        # Claude Code 兼容入口（指向 AGENTS.md）
├── .gitignore                       # Git 忽略规则（排除本地测试照片、缓存与密钥）
├── docs\
│   ├── 01_product_requirements.md   # 产品需求与胶片工作流基线（唯一需求真相源）
│   ├── 02_architecture_and_refs.md  # 技术路线规划、MVP 阶段与 GitHub 开源借鉴清单
│   └── tasks\
│       ├── SCHEDULE.md              # 全周期阶段与小步日程推进计划表（按步打勾推进）
│       └── TASK_BOARD.md            # 多 AI 共享任务看板与交接日志
├── app\                             # 桌面客户端界面与交互层（前端源码）
├── core\                            # 高性能图像引擎、预览缓存、非破坏性参数库与导出核心
├── ai\                              # 轻量 AI 辅助模块（懒人建档、方向识别、废片预筛等）
├── assets\
│   ├── logos\                       # 相机与胶卷品牌矢量 Logo 资源
│   └── templates\                   # 留白边框与铭牌水印导出预设模板
├── samples\                         # 本地开发测试样张（JPG/BMP/TIFF，仅本地使用，不入库）
└── scripts\                         # 开发辅助与构建打包脚本
```

---

## 多 AI 助手协作入口

本项目支持多位 AI 助手（Antigravity、Claude Code、Cursor、Codex 等）共同参与开发：

- **进入项目必读**：请先阅读 [AGENTS.md](AGENTS.md)（Claude Code 会自动读取 [CLAUDE.md](CLAUDE.md) 并跳转到同一套规范）。
- **了解产品与技术基线**：阅读 [docs/01_product_requirements.md](docs/01_product_requirements.md) 与 [docs/02_architecture_and_refs.md](docs/02_architecture_and_refs.md)。
- **认领任务与交接进度**：开工前和完工后均须查看并更新 [docs/tasks/TASK_BOARD.md](docs/tasks/TASK_BOARD.md)。
