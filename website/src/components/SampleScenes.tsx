import React from "react";

/**
 * 真实样张替换方式：
 * 1. 将胶片扫描样张放入 website/public/samples/（例如 01.jpg、02.jpg）
 * 2. 在下方 DEMO_FRAMES 对应条目填入 src: "/samples/01.jpg"
 * 未填 src 时自动回退到内置 SVG 暗房场景。
 */
export interface DemoFrame {
  id: string;
  frameNo: string;
  fileName: string;
  ext: string;
  size: string;
  stock: string;
  camera: string;
  titleZh: string;
  titleEn: string;
  status: "picked" | "rejected" | "unflagged";
  rating: number;
  scene: "alpine" | "dusk" | "street" | "harbor";
  src?: string;
}

export const DEMO_FRAMES: DemoFrame[] = [
  {
    id: "f1",
    frameNo: "01",
    fileName: "000001_GOLD200.TIF",
    ext: "TIF",
    size: "74.2 MB",
    stock: "GOLD 200",
    camera: "M6 · 35MM",
    titleZh: "赛里木湖晨光",
    titleEn: "Sayram Lake Dawn",
    status: "picked",
    rating: 5,
    scene: "alpine",
  },
  {
    id: "f2",
    frameNo: "02",
    fileName: "000002_PORTRA400.TIF",
    ext: "TIF",
    size: "68.9 MB",
    stock: "PORTRA 400",
    camera: "X700 · 50MM",
    titleZh: "海岸落日余晖",
    titleEn: "Pacific Golden Dusk",
    status: "picked",
    rating: 4,
    scene: "dusk",
  },
  {
    id: "f3",
    frameNo: "03",
    fileName: "000003_HP5PLUS.JPG",
    ext: "JPG",
    size: "18.4 MB",
    stock: "HP5 PLUS",
    camera: "FM2 · 28MM",
    titleZh: "午后街角光影",
    titleEn: "Afternoon Street Shadow",
    status: "unflagged",
    rating: 3,
    scene: "street",
  },
  {
    id: "f4",
    frameNo: "04",
    fileName: "000004_CINESTILL800T.TIF",
    ext: "TIF",
    size: "71.6 MB",
    stock: "800T",
    camera: "F3 · 50MM",
    titleZh: "蓝调时刻港湾",
    titleEn: "Blue Hour Harbor",
    status: "picked",
    rating: 5,
    scene: "harbor",
  },
];

/**
 * Self-contained atmospheric film scenes (zero external network dependency).
 * Provide `src` on any frame to render a real film scan image instead.
 */
export const FilmSceneArtwork: React.FC<{
  scene: DemoFrame["scene"];
  src?: string;
  rawMode?: boolean;
  className?: string;
}> = ({ scene, src, rawMode = false, className = "h-full w-full" }) => {
  const filterStyle: React.CSSProperties = rawMode
    ? { filter: "saturate(0.58) contrast(0.76) brightness(1.06) sepia(0.08)" }
    : {};

  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={`${className} object-cover`}
        style={filterStyle}
        draggable={false}
      />
    );
  }

  if (scene === "alpine") {
    return (
      <svg
        viewBox="0 0 900 600"
        preserveAspectRatio="xMidYMid slice"
        className={className}
        style={filterStyle}
      >
        <defs>
          <linearGradient id="alp-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1B3A63" />
            <stop offset="52%" stopColor="#4A7BB0" />
            <stop offset="100%" stopColor="#D7C7AE" />
          </linearGradient>
          <linearGradient id="alp-water" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1D4774" />
            <stop offset="55%" stopColor="#143256" />
            <stop offset="100%" stopColor="#0C1E36" />
          </linearGradient>
          <radialGradient id="alp-sun" cx="76%" cy="34%" r="36%">
            <stop offset="0%" stopColor="#FFE9C2" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#FFE9C2" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="900" height="330" fill="url(#alp-sky)" />
        <rect width="900" height="330" fill="url(#alp-sun)" />
        <path
          d="M0,330 L95,248 L195,282 L310,210 L425,264 L545,198 L675,256 L790,224 L900,270 L900,330 Z"
          fill="#2B3D54"
        />
        <path
          d="M310,210 L355,232 L338,236 L362,250 L278,242 Z M545,198 L588,225 L560,228 L576,242 L512,230 Z"
          fill="#E5E9F0"
          opacity="0.72"
        />
        <path
          d="M0,330 L160,285 L340,308 L520,278 L720,305 L900,286 L900,330 Z"
          fill="#1B2A3C"
        />
        <rect y="330" width="900" height="270" fill="url(#alp-water)" />
        <g opacity="0.22" stroke="#D9E8F6" strokeWidth="1.5">
          <line x1="120" y1="362" x2="290" y2="362" />
          <line x1="460" y1="388" x2="730" y2="388" />
          <line x1="220" y1="432" x2="540" y2="432" />
          <line x1="560" y1="474" x2="820" y2="474" />
          <line x1="80" y1="520" x2="360" y2="520" />
        </g>
        <ellipse cx="670" cy="400" rx="110" ry="18" fill="#F2C98A" opacity="0.16" />
      </svg>
    );
  }

  if (scene === "dusk") {
    return (
      <svg
        viewBox="0 0 900 600"
        preserveAspectRatio="xMidYMid slice"
        className={className}
        style={filterStyle}
      >
        <defs>
          <linearGradient id="dusk-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1B1F34" />
            <stop offset="46%" stopColor="#7C453E" />
            <stop offset="78%" stopColor="#D98348" />
            <stop offset="100%" stopColor="#F2C078" />
          </linearGradient>
          <radialGradient id="dusk-glow" cx="50%" cy="62%" r="42%">
            <stop offset="0%" stopColor="#FFF0C4" stopOpacity="0.95" />
            <stop offset="40%" stopColor="#F09E52" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#F09E52" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="900" height="390" fill="url(#dusk-sky)" />
        <rect width="900" height="390" fill="url(#dusk-glow)" />
        <circle cx="450" cy="360" r="46" fill="#FFE8B6" opacity="0.92" />
        <rect y="388" width="900" height="212" fill="#181924" />
        <path d="M350,388 L550,388 L620,600 L280,600 Z" fill="#E89A54" opacity="0.22" />
        <g stroke="#F6C584" opacity="0.45" strokeWidth="2">
          <line x1="390" y1="406" x2="510" y2="406" />
          <line x1="370" y1="428" x2="530" y2="428" />
          <line x1="405" y1="454" x2="495" y2="454" />
          <line x1="385" y1="488" x2="515" y2="488" />
        </g>
        <path
          d="M0,390 L0,350 L170,368 L290,390 Z M900,390 L900,342 L740,366 L640,390 Z"
          fill="#111219"
        />
      </svg>
    );
  }

  if (scene === "street") {
    return (
      <svg
        viewBox="0 0 900 600"
        preserveAspectRatio="xMidYMid slice"
        className={className}
        style={filterStyle}
      >
        <defs>
          <linearGradient id="bw-bg" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#262629" />
            <stop offset="50%" stopColor="#5C5C62" />
            <stop offset="100%" stopColor="#141416" />
          </linearGradient>
          <linearGradient id="bw-shaft" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#F5F5F7" stopOpacity="0.88" />
            <stop offset="100%" stopColor="#D4D4D8" stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <rect width="900" height="600" fill="url(#bw-bg)" />
        <polygon points="0,0 380,0 240,600 0,600" fill="#161618" />
        <polygon points="600,0 900,0 900,600 720,600" fill="#1A1A1D" />
        <polygon points="360,0 640,0 500,600 180,600" fill="url(#bw-shaft)" />
        <rect x="280" y="340" width="340" height="260" fill="#111113" opacity="0.32" />
        <g fill="#E4E4E7" opacity="0.22">
          <rect x="48" y="90" width="90" height="120" />
          <rect x="48" y="240" width="90" height="120" />
          <rect x="740" y="110" width="110" height="140" />
        </g>
        <circle cx="445" cy="395" r="14" fill="#111113" />
        <path d="M431,412 L459,412 L468,510 L422,510 Z" fill="#111113" />
        <polygon points="424,510 466,510 340,600 265,600" fill="#0B0B0D" opacity="0.7" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 900 600"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      style={filterStyle}
    >
      <defs>
        <linearGradient id="harbor-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#081326" />
          <stop offset="65%" stopColor="#13294B" />
          <stop offset="100%" stopColor="#1E3D59" />
        </linearGradient>
        <radialGradient id="hal-red" cx="30%" cy="56%" r="16%">
          <stop offset="0%" stopColor="#FF6B4A" stopOpacity="0.85" />
          <stop offset="50%" stopColor="#D93829" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#D93829" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hal-amber" cx="68%" cy="54%" r="18%">
          <stop offset="0%" stopColor="#FFD28A" stopOpacity="0.82" />
          <stop offset="55%" stopColor="#E89A3C" stopOpacity="0.26" />
          <stop offset="100%" stopColor="#E89A3C" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="900" height="370" fill="url(#harbor-sky)" />
      <rect width="900" height="600" fill="url(#hal-red)" />
      <rect width="900" height="600" fill="url(#hal-amber)" />
      <rect y="370" width="900" height="230" fill="#09111E" />
      <path
        d="M0,370 L0,315 L90,315 L90,285 L165,285 L165,330 L280,330 L280,295 L350,295 L350,342 L560,342 L560,290 L645,290 L645,326 L770,326 L770,300 L900,300 L900,370 Z"
        fill="#0A0F18"
      />
      <circle cx="272" cy="336" r="5" fill="#FF9C84" />
      <circle cx="612" cy="324" r="6" fill="#FFE5B4" />
      <g opacity="0.45">
        <rect x="266" y="388" width="12" height="70" rx="6" fill="#FF6B4A" opacity="0.55" />
        <rect x="604" y="386" width="16" height="92" rx="8" fill="#F2B866" opacity="0.55" />
      </g>
    </svg>
  );
};
