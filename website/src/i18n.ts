export type Lang = "zh" | "en";

export interface CopyBundle {
  nav: {
    workflow: string;
    features: string;
    privacy: string;
    faq: string;
    download: string;
  };
  hero: {
    eyebrow: string;
    titleLine1: string;
    titleLine2: string;
    subtitle: string;
    primaryCta: string;
    secondaryCta: string;
    metaLine: string;
    specItems: string[];
    mockupHint: string;
  };
  workflow: {
    eyebrow: string;
    title: string;
    subtitle: string;
    steps: {
      num: string;
      title: string;
      desc: string;
      tag: string;
    }[];
    keyboard: {
      title: string;
      labels: Record<string, string>;
    };
  };
  features: {
    eyebrow: string;
    title: string;
    subtitle: string;
    projector: {
      badge: string;
      title: string;
      desc: string;
      soundOn: string;
      soundOff: string;
      nextBtn: string;
      modes: { id: "135" | "hasselblad" | "rollei"; label: string }[];
    };
    grading: {
      badge: string;
      title: string;
      desc: string;
      beforeLabel: string;
      afterLabel: string;
      dragHint: string;
    };
    templates: {
      badge: string;
      title: string;
      desc: string;
      mode135: string;
      mode120: string;
      spec135: string;
      spec120: string;
    };
    compactCards: {
      title: string;
      desc: string;
      tag: string;
    }[];
  };
  privacy: {
    eyebrow: string;
    statement: string;
    subtitle: string;
    items: {
      title: string;
      desc: string;
    }[];
  };
  download: {
    eyebrow: string;
    title: string;
    subtitle: string;
    winTitle: string;
    winDesc: string;
    winBtn: string;
    macTitle: string;
    macDesc: string;
    macBtn: string;
    macTag: string;
    modalTitle: string;
    modalBody: string;
    modalHint: string;
    modalClose: string;
  };
  faq: {
    eyebrow: string;
    title: string;
    items: { q: string; a: string }[];
  };
  footer: {
    tagline: string;
    rights: string;
    localNote: string;
  };
}

export const COPY: Record<Lang, CopyBundle> = {
  zh: {
    nav: {
      workflow: "工作流",
      features: "功能",
      privacy: "原片安全",
      faq: "常见问题",
      download: "下载",
    },
    hero: {
      eyebrow: "v0.1.0 — LOCAL FILM DARKROOM",
      titleLine1: "为胶片扫描件",
      titleLine2: "而生的本地暗房",
      subtitle:
        "整理冲扫回片、键盘流选片、幻灯机放映、标准底片框与 4K 印样导出。原片只读，本地离线。",
      primaryCta: "下载 Windows 版",
      secondaryCta: "看看怎么用",
      metaLine: "Windows 10 / 11 (64-bit) · macOS 版即将推出",
      specItems: [
        "原片只读",
        "本地离线",
        "ICC 保留",
        "JPG / TIFF / BMP / PNG / WebP",
        "Rust 内核",
        "Windows 10/11",
      ],
      mockupHint: "点击下方胶片条，直接试用选片与打星",
    },
    workflow: {
      eyebrow: "01 — WORKFLOW",
      title: "从冲扫店回片到成片，顺着习惯走",
      subtitle: "不强制建库，不上传云端，按你硬盘里原本的文件夹工作。",
      steps: [
        {
          num: "01",
          title: "按项目挂文件夹，也能随时单图速看",
          desc: "寄卷前记下胶卷和器材，回片后直接挂入一个或多个本地目录；临时看几张图就用「打开图片」，关掉不留记录。",
          tag: "多文件夹项目 / 临时看图",
        },
        {
          num: "02",
          title: "键盘流选片，一键分拣原片",
          desc: "P 精选、X 未选、1–5 打星、C 并排对比、空格放大镜查焦点。选完直接在源目录新建子文件夹，无损复制或移动原片。",
          tag: "LR / Bridge 级选片体验",
        },
        {
          num: "03",
          title: "标准底片框与整卷 4K 印样",
          desc: "按 ISO 1007 (135) 与 ISO 732 (120) 比例绘制连续齿孔和黑边，支持单张套框与整卷多条 4K 印样导出。",
          tag: "135 齿孔 / 120 黑边 / 4K 印样",
        },
      ],
      keyboard: {
        title: "点击键帽或直接按键盘试用",
        labels: {
          P: "精选",
          X: "未选",
          U: "清除",
          "1-5": "星级",
          nav: "切图",
          C: "对比",
          Space: "放大镜",
        },
      },
    },
    features: {
      eyebrow: "02 — FEATURES",
      title: "围绕胶片扫描件打磨的桌面工具",
      subtitle: "没有多余的社交和云同步，把精力花在看图、调色和出图上。",
      projector: {
        badge: "点击画面听过片声效",
        title: "暗房幻灯机放映",
        desc: "内置经典 135、哈苏 6×6、禄来 6×6 三种片框与光幕，带卤素灯启动过场和清脆机械过片声。",
        soundOn: "音效已开",
        soundOff: "静音",
        nextBtn: "过下一张",
        modes: [
          { id: "135", label: "经典 135" },
          { id: "hasselblad", label: "哈苏 6×6" },
          { id: "rollei", label: "禄来 6×6" },
        ],
      },
      grading: {
        badge: "左右拖动对比原片",
        title: "非破坏性调色与拉帘对比",
        desc: "曝光、白平衡、色阶、反相与拉直裁剪全部保存为参数。按住 \\ 键或拉动分屏，随时对照未编辑原片。",
        beforeLabel: "扫描原片",
        afterLabel: "暗房精修",
        dragHint: "左右拖动滑块对比",
      },
      templates: {
        badge: "ISO 比例还原",
        title: "135 齿孔与 120 中画幅黑边",
        desc: "严格按照 ISO 1007 (135) 与 ISO 732 (120) 比例绘制连续齿孔与片边信息。",
        mode135: "135 齿孔",
        mode120: "120 黑边",
        spec135: "ISO 1007 · 35MM 连续齿孔 · 24×36MM",
        spec120: "ISO 732 · 61.5MM 片宽 · 中画幅黑边",
      },
      compactCards: [
        {
          title: "离线 AI 智能扶正",
          desc: "本地 ONNX 模型识别倒置和歪斜扫描件，一键扶正整卷，遇到坏图自动跳过，全程不联网。",
          tag: "离线推理",
        },
        {
          title: "300 DPI A4 排版台",
          desc: "选择常用纸张尺寸，自由摆放多张照片、文字和留白，直接导出印刷级高清图。",
          tag: "300 DPI 排版",
        },
        {
          title: "快速分拣原片",
          desc: "按精选、未选或待选在源文件夹下新建子目录，无损复制或移动原片，不重新压缩像素。",
          tag: "零重编码",
        },
        {
          title: "ICC 色彩配置保留",
          desc: "处理冲扫店常见的 Display P3、Adobe RGB、sRGB 大体积 TIFF / BMP / JPG，导出时保留原片 ICC。",
          tag: "色彩管理",
        },
      ],
    },
    privacy: {
      eyebrow: "03 — PRIVACY",
      statement: "你的原片，我们一个像素都不碰。",
      subtitle: "胶片扫描件动辄单张几十 MB，原片只读和本地离线是底层默认规则。",
      items: [
        {
          title: "原片绝对只读",
          desc: "看图、扶正、打标和调色都不改写原始扫描文件，所有记录独立存在本地 SQLite 数据库里。",
        },
        {
          title: "100% 本地离线",
          desc: "不需要登录账号，不上传任何照片，也不需要云端订阅，断网环境完整可用。",
        },
        {
          title: "不绑架目录结构",
          desc: "直接读取你硬盘里现有的文件夹，随时可以拷走原片或更换工具，没有迁移门槛。",
        },
        {
          title: "Rust 原生架构",
          desc: "基于 Tauri v2 与 Rust 多线程预览缓存，内置大图解码内存保护，几十 MB 的 TIFF 也能顺滑翻页。",
        },
      ],
    },
    download: {
      eyebrow: "DOWNLOAD",
      title: "开始整理你的下一卷胶片",
      subtitle: "下载桌面端，直接打开本地冲扫文件夹即可使用。",
      winTitle: "Windows 桌面版",
      winDesc: "Windows 10 / 11 (64-bit)",
      winBtn: "下载 Windows 版",
      macTitle: "macOS 版",
      macDesc: "Apple Silicon / Intel 适配中",
      macBtn: "macOS 版即将推出",
      macTag: "开发中",
      modalTitle: "下载 Flimini for Windows",
      modalBody:
        "当前版本的正式签名安装包正在最终打包校验中，发布后点击此处将直接开始下载。",
      modalHint: "目标安装包：",
      modalClose: "知道了",
    },
    faq: {
      eyebrow: "04 — FAQ",
      title: "常见问题",
      items: [
        {
          q: "Flimini 会修改或压缩我的原始扫描件吗？",
          a: "不会。所有原始图片文件均以只读方式访问，旋转、选片标记、星级与调色参数都记录在本地数据库中；只有当你主动导出成片或使用“快速分拣”时，才会输出新文件或按你的选择复制/移动原片。",
        },
        {
          q: "支持哪些胶片扫描文件格式？",
          a: "支持冲扫店常见的 JPG、PNG、BMP、TIFF 以及 WebP，并对大体积 TIFF / BMP 扫描件内置了解码内存保护与 ICC 色彩配置保留。",
        },
        {
          q: "需要联网或注册账号才能使用吗？",
          a: "不需要。包括 AI 一键自动扶正在内的全部功能都在本机离线运行，无需注册、无云端同步、不收集照片数据。",
        },
        {
          q: "什么时候推出 macOS 版本？",
          a: "Windows 版本先行发布，macOS 原生版本（支持 Apple Silicon 与 Intel）与 Mac App Store 适配已在排期中。",
        },
      ],
    },
    footer: {
      tagline: "为胶片摄影师打造的本地暗房工具。",
      rights: "© 2026 Flimini. 保留所有权利。",
      localNote: "100% 本地离线 · 原片只读",
    },
  },
  en: {
    nav: {
      workflow: "Workflow",
      features: "Features",
      privacy: "Privacy",
      faq: "FAQ",
      download: "Download",
    },
    hero: {
      eyebrow: "v0.1.0 — LOCAL FILM DARKROOM",
      titleLine1: "A darkroom",
      titleLine2: "for film scans.",
      subtitle:
        "Organize lab rolls, cull by keyboard, project slides with mechanical audio, and export ISO 135/120 frames and 4K contact sheets. Read-only and offline.",
      primaryCta: "Download for Windows",
      secondaryCta: "See how it works",
      metaLine: "Windows 10 / 11 (64-bit) · macOS coming soon",
      specItems: [
        "Read-Only Originals",
        "100% Offline",
        "ICC Preserved",
        "JPG / TIFF / BMP / PNG / WebP",
        "Rust Core",
        "Windows 10/11",
      ],
      mockupHint: "Click the filmstrip below to try flagging and rating",
    },
    workflow: {
      eyebrow: "01 — WORKFLOW",
      title: "From lab scans to prints, without friction",
      subtitle: "No forced cloud catalogs or subscriptions—work directly with your existing folders.",
      steps: [
        {
          num: "01",
          title: "Multi-folder projects & quick photo open",
          desc: "Log your roll before developing, then attach one or more local scan folders when they return. Open loose files anytime in a zero-trace temporary session.",
          tag: "Projects / Temp Open",
        },
        {
          num: "02",
          title: "Keyboard-first culling & lossless sort",
          desc: "Flag with P (Pick) and X (Reject), rate 1–5, compare side by side with C, and check focus with Space. Copy or move picks into subfolders right inside your source directory.",
          tag: "LR / Bridge Culling",
        },
        {
          num: "03",
          title: "ISO film borders & 4K contact sheets",
          desc: "Continuous 35mm sprockets and 120 black rabbets drawn to ISO 1007 and ISO 732 proportions—export single framed stills or full-roll 4K contact sheets.",
          tag: "135 / 120 / 4K Sheets",
        },
      ],
      keyboard: {
        title: "Click keys or type on your keyboard",
        labels: {
          P: "Pick",
          X: "Reject",
          U: "Clear",
          "1-5": "Rate",
          nav: "Prev/Next",
          C: "Compare",
          Space: "Loupe",
        },
      },
    },
    features: {
      eyebrow: "02 — FEATURES",
      title: "Built specifically for high-res lab scans",
      subtitle: "No social feeds or cloud bloat—just fast review, clean grading, and tactile output.",
      projector: {
        badge: "Click viewport for mechanical audio",
        title: "Darkroom Slide Projector",
        desc: "Switch between Classic 135, Hasselblad 6×6, and Rollei 6×6 mounts with halogen transitions and crisp slide-advance audio.",
        soundOn: "Audio On",
        soundOff: "Muted",
        nextBtn: "Next Slide",
        modes: [
          { id: "135", label: "Classic 135" },
          { id: "hasselblad", label: "Hasselblad 6×6" },
          { id: "rollei", label: "Rollei 6×6" },
        ],
      },
      grading: {
        badge: "Drag to compare original",
        title: "Non-Destructive Grading & Split Curtain",
        desc: "Exposure, white balance, levels, negative inversion, and crop are stored as metadata. Hold \\ or drag the curtain to inspect the untouched scan.",
        beforeLabel: "Raw Scan",
        afterLabel: "Graded",
        dragHint: "Drag slider left or right",
      },
      templates: {
        badge: "ISO Geometry",
        title: "135 Sprockets & 120 Medium Format",
        desc: "Continuous perforations and edge markings rendered to ISO 1007 (135) and ISO 732 (120) specs.",
        mode135: "135 Sprocket",
        mode120: "120 Border",
        spec135: "ISO 1007 · 35MM CONTINUOUS PERFORATIONS · 24×36MM",
        spec120: "ISO 732 · 61.5MM FILM WIDTH · CLASSIC BLACK RABBET",
      },
      compactCards: [
        {
          title: "Offline AI Auto-Orient",
          desc: "A local ONNX model detects upside-down or sideways scans and straightens the roll in one click, skipping corrupted files safely.",
          tag: "Local Inference",
        },
        {
          title: "300-DPI A4 Paper Studio",
          desc: "Arrange multiple frames, typography, and margins on standard paper sizes to export print-ready spreads.",
          tag: "300-DPI Layout",
        },
        {
          title: "Lossless Quick Sort",
          desc: "Sort Picked, Rejected, or Unflagged originals into subfolders inside your source directory via bit-exact copy or move.",
          tag: "Bit-Exact Ops",
        },
        {
          title: "ICC Color Pipeline",
          desc: "Preserves embedded Display P3, Adobe RGB, and sRGB profiles from heavy TIFF, BMP, and JPG scans through export.",
          tag: "Color Managed",
        },
      ],
    },
    privacy: {
      eyebrow: "03 — PRIVACY",
      statement: "We never touch a single pixel of your originals.",
      subtitle: "High-res film scans are irreplaceable. Read-only access and offline execution are non-negotiable.",
      items: [
        {
          title: "Originals Strictly Read-Only",
          desc: "Viewing, orienting, flagging, and grading never modify your source files. All edits live in a local SQLite database.",
        },
        {
          title: "100% Offline",
          desc: "No account sign-in, no cloud uploads, and no subscription lock-in. Works completely air-gapped.",
        },
        {
          title: "Your Folders Stay Yours",
          desc: "Point Flimini straight at your existing drive folders. Move or archive them anytime with zero friction.",
        },
        {
          title: "Native Rust Core",
          desc: "Built on Tauri v2 + Rust with multi-threaded preview caching and decode memory guards for 80 MB TIFFs.",
        },
      ],
    },
    download: {
      eyebrow: "DOWNLOAD",
      title: "Ready for your next roll from the lab",
      subtitle: "Install locally and point Flimini straight at your film scan folder.",
      winTitle: "Flimini for Windows",
      winDesc: "Windows 10 / 11 (64-bit)",
      winBtn: "Download for Windows",
      macTitle: "macOS",
      macDesc: "Apple Silicon & Intel in progress",
      macBtn: "macOS Coming Soon",
      macTag: "In Progress",
      modalTitle: "Download Flimini for Windows",
      modalBody:
        "The signed release installer is currently undergoing final packaging verification. Once published, this button will start the download directly.",
      modalHint: "Target installer:",
      modalClose: "Got it",
    },
    faq: {
      eyebrow: "04 — FAQ",
      title: "Frequently Asked Questions",
      items: [
        {
          q: "Does Flimini ever modify or recompress my original scan files?",
          a: "Never. Original scan files are opened strictly read-only. Flags, ratings, rotation, and grading live in a local database. New files are only created when you explicitly export or run Quick Sort.",
        },
        {
          q: "Which film scan formats are supported?",
          a: "JPG, PNG, BMP, TIFF, and WebP—including large lab TIFF/BMP scans with built-in decode memory protection and embedded ICC profile preservation.",
        },
        {
          q: "Does Flimini require an internet connection or an account?",
          a: "No. Everything—including AI auto-orientation—runs 100% locally on your machine with no sign-in or cloud sync.",
        },
        {
          q: "When will the macOS version be available?",
          a: "Windows ships first, with native macOS (Apple Silicon & Intel) and Mac App Store distribution planned next.",
        },
      ],
    },
    footer: {
      tagline: "A local darkroom crafted for film photographers.",
      rights: "© 2026 Flimini. All rights reserved.",
      localNote: "100% Offline · Read-Only Originals",
    },
  },
};
