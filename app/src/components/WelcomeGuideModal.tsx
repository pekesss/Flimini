import { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Command,
  Film,
  Layers,
  Scissors,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";

interface WelcomeGuideModalProps {
  onClose: () => void;
}

interface GuideSlide {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  points: string[];
}

const SLIDES: GuideSlide[] = [
  {
    id: "cull",
    eyebrow: "01 · 极速看片与选片",
    title: "原片只读，大底片毫秒级翻阅",
    subtitle: "专为胶片冲扫店常见的大体积 BMP 与 16-bit TIFF 优化，不改动硬盘上的任何一张原图。",
    points: [
      "长按鼠标左键唤出弧边观片器查合焦，滚轮实时调节倍率",
      "支持 2~4 张并排对比、聚焦视图与非破坏性星级/精选筛选",
      "所有调色、裁剪与旋转均保存在本地，随时可一键复原",
    ],
  },
  {
    id: "light-table",
    eyebrow: "02 · 观片台与真实底片",
    title: "片缝微刀片裁切，亲手点亮观片台",
    subtitle: "还原胶片暗房的完整仪式感，内置 70+ 款柯达、富士、伊尔福真实 135 / 120 胶卷专属边码。",
    points: [
      "左侧未亮灯长胶卷平滑推进，点击片缝微刀片单张裁剪",
      "剪完停在方形亮灯观片台自由旋转细看，自己决定收入右侧",
      "观片台默认关灯，亲手开启光源并在柔和 / 标准 / 明亮三挡间切换",
    ],
  },
  {
    id: "export",
    eyebrow: "03 · 接触印样、底片边框与排版",
    title: "从整卷印样到画册排版，所见即所得",
    subtitle: "你在预览中看到的每一处边码、齿孔与构图，都会由本地引擎 1:1 高清无损输出。",
    points: [
      "4K 接触印样自动匹配项目胶卷边码、日产富士红绿边线与 DX 条码",
      "批量导出支持 135 齿孔底片、120 中画幅底片、画廊留白等边框",
      "自由标尺页面排版与经典幻灯机放映，满足作品集与分享需求",
    ],
  },
  {
    id: "shortcuts",
    eyebrow: "04 · 即刻上手",
    title: "记住这几个顺手的快捷键",
    subtitle: "无需复杂菜单，双手自然落在键盘上就能流畅完成整卷选片与创作。",
    points: [
      "随时可在设置「关于」或 Ctrl+K 命令面板重新打开本导览",
      "直接将电脑里的胶卷文件夹或照片拖进窗口即可开始",
    ],
  },
];

function SlideVisual({ index }: { index: number }) {
  if (index === 0) {
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#14141A] via-[#0E0E12] to-[#0A0A0D] p-6">
        <div className="relative flex h-[176px] w-[280px] items-center justify-center rounded-xl border border-white/[0.1] bg-[#18181F] shadow-[0_24px_56px_rgba(0,0,0,0.75)]">
          <div className="absolute inset-3 overflow-hidden rounded-lg bg-gradient-to-tr from-[#23262E] via-[#3A3E48] to-[#595F6D]">
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/65 to-transparent" />
            <div className="absolute top-6 left-8 h-12 w-12 rounded-full bg-[#F5D08A]/25 blur-md" />
            <div className="absolute bottom-4 left-4 flex items-center gap-1.5 font-mono text-[10px] text-white/75">
              <ShieldCheck className="h-3.5 w-3.5 text-[#30D158]" />
              <span>原片只读 · 16-bit TIFF</span>
            </div>
          </div>
          {/* 弧边尖角观片器微缩示意 */}
          <div className="absolute -right-5 -bottom-4 flex h-[92px] w-[92px] items-center justify-center rounded-[22px] rounded-tl-[4px] border-[3px] border-[#08080A] bg-gradient-to-br from-[#4D5464] via-[#2C313B] to-[#171920] shadow-[0_14px_32px_rgba(0,0,0,0.75)] ring-1 ring-white/15">
            <div className="h-10 w-10 rounded-full border border-white/25 bg-white/10" />
            <span className="absolute right-2 bottom-1.5 rounded bg-black/75 px-1 py-0.5 font-mono text-[9px] text-[#E8A849]">
              4.0×
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (index === 1) {
    return (
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#0D0D11] px-6">
        <div className="flex items-center">
          {/* 左侧未亮灯胶卷 */}
          <div className="relative flex h-[126px] w-[144px] flex-col justify-between overflow-hidden border border-r-0 border-white/[0.09] bg-[#12100E] px-2 py-1.5 opacity-60">
            <div className="flex justify-between">
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i} className="h-[8px] w-[5.5px] rounded-[1.5px] bg-[#1D1D22]" />
              ))}
            </div>
            <div className="h-[74px] w-full bg-[#1C1C22]" />
            <div className="flex justify-between">
              {Array.from({ length: 6 }).map((_, i) => (
                <span key={i} className="h-[8px] w-[5.5px] rounded-[1.5px] bg-[#1D1D22]" />
              ))}
            </div>
            <div className="pointer-events-none absolute inset-y-0 left-0 w-12 bg-gradient-to-r from-[#0D0D11] to-transparent" />
          </div>

          {/* 片缝微刀片 */}
          <div className="relative z-20 flex h-[170px] w-0 items-center justify-center">
            <div className="h-full w-[1.5px] bg-gradient-to-b from-transparent via-[#E8A849] to-transparent" />
            <div className="absolute top-3 flex h-5 w-4 items-center justify-center rounded-sm bg-gradient-to-r from-white via-[#B8B8C4] to-[#686874] shadow-md">
              <Scissors className="h-2.5 w-2.5 text-[#111115]" />
            </div>
          </div>

          {/* 右侧方形亮灯观片台 */}
          <div className="relative flex h-[182px] w-[182px] items-center justify-center rounded-r-2xl rounded-l-[5px] border-2 border-[#2C2C34] bg-[#1B1B21] p-2.5 shadow-[0_18px_46px_rgba(0,0,0,0.8)]">
            <div
              style={{
                backgroundColor: "#F4F4F0",
                boxShadow: "0 0 36px rgba(244,244,240,0.32), inset 0 0 24px rgba(255,255,252,0.9)",
              }}
              className="flex h-full w-full items-center justify-center rounded-xl border border-white/80 p-3"
            >
              <div className="relative flex h-[116px] w-[128px] flex-col justify-between overflow-hidden rounded-[2px] bg-[#12100E] px-2 py-1.5 shadow-lg">
                <div className="flex justify-between">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <span key={i} className="h-[7px] w-[5px] rounded-[1.5px] bg-[#F4F4F0]" />
                  ))}
                </div>
                <div className="flex items-center justify-between font-mono text-[6px] tracking-wider text-[#F0AF48]">
                  <span>KODAK PORTRA 400</span>
                </div>
                <div className="h-[62px] w-full rounded-[1px] bg-gradient-to-tr from-[#3B332A] via-[#6B5A45] to-[#B0926A]" />
                <div className="flex items-center justify-between font-mono text-[6px] text-[#F0AF48]">
                  <span>▴ 12</span>
                  <span>12A</span>
                </div>
                <div className="flex justify-between">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <span key={i} className="h-[7px] w-[5px] rounded-[1.5px] bg-[#F4F4F0]" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (index === 2) {
    return (
      <div className="relative flex h-full w-full items-center justify-center gap-5 overflow-hidden bg-gradient-to-br from-[#14141A] via-[#0E0E12] to-[#0A0A0D] px-6">
        {/* 4K 接触印样卡片 */}
        <div className="flex h-[156px] w-[200px] flex-col justify-between rounded-lg border border-white/[0.12] bg-[#141418] p-3 shadow-2xl">
          <div className="flex items-center justify-between font-mono text-[7px] text-[#E8A849]">
            <span>FUJI S-400 CH23</span>
            <span>36 EXP</span>
          </div>
          {[0, 1, 2].map((row) => (
            <div key={row} className="relative flex flex-col gap-[2px] rounded-[1px] bg-[#0B0B0D] px-1.5 py-1">
              <div className="h-[1px] w-full bg-[#C93B30]" />
              <div className="grid grid-cols-5 gap-1">
                {[0, 1, 2, 3, 4].map((c) => (
                  <div
                    key={c}
                    className="aspect-[3/2] rounded-[1px] bg-gradient-to-br from-[#2C313A] to-[#4A505E]"
                  />
                ))}
              </div>
              <div className="h-[1px] w-full bg-[#34A853]/80" />
            </div>
          ))}
        </div>

        {/* 自由排版 A4 卡片 */}
        <div className="relative flex h-[156px] w-[114px] flex-col gap-2 rounded-[4px] border border-white/20 bg-[#F7F4EE] p-3 shadow-2xl">
          <div className="h-[68px] w-full rounded-[2px] bg-gradient-to-tr from-[#2A2D34] to-[#636A7A]" />
          <div className="grid grid-cols-2 gap-1.5">
            <div className="h-[42px] rounded-[2px] bg-gradient-to-tr from-[#3B322A] to-[#8C735B]" />
            <div className="h-[42px] rounded-[2px] bg-gradient-to-tr from-[#253038] to-[#567185]" />
          </div>
          <div className="mt-auto h-1.5 w-14 rounded-full bg-black/20" />
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-gradient-to-br from-[#14141A] via-[#0E0E12] to-[#0A0A0D] px-6">
      <div className="grid w-full max-w-[460px] grid-cols-2 gap-3">
        {[
          { key: "P / X", label: "精选 / 未选", icon: Sparkles },
          { key: "长按左键", label: "弧边观片器放大", icon: Sun },
          { key: "E", label: "展开调色与裁剪", icon: Layers },
          { key: "Ctrl + K", label: "全局命令面板", icon: Command },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.key}
              className="flex items-center gap-3 rounded-xl border border-white/[0.09] bg-[#16161C] px-3.5 py-3 shadow-lg"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E8A849]/14 text-[#E8A849]">
                <Icon className="h-4 w-4" strokeWidth={1.7} />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-[12px] font-semibold text-[#F5F5F7]">
                  {item.key}
                </div>
                <div className="truncate text-[11px] text-[#8E8E93]">{item.label}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function WelcomeGuideModal({ onClose }: WelcomeGuideModalProps) {
  const [step, setStep] = useState(0);
  const current = SLIDES[step];
  const isLast = step === SLIDES.length - 1;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
        return;
      }
      if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        if (step < SLIDES.length - 1) setStep((s) => s + 1);
        else onClose();
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        e.stopPropagation();
        if (step > 0) setStep((s) => s - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [step, onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/72 p-5 backdrop-blur-md select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[720px] flex-col overflow-hidden rounded-2xl border border-white/[0.12] bg-[#141418] text-[#F5F5F7] shadow-[0_32px_90px_rgba(0,0,0,0.85)]"
      >
        {/* 顶部栏 */}
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.07] px-5">
          <div className="flex items-center gap-2">
            <Film className="h-3.5 w-3.5 text-[#E8A849]" strokeWidth={1.8} />
            <span className="text-[12px] font-medium tracking-wide text-[#D1D1D6]">
              欢迎使用 Flimini
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-[11.5px] text-[#8E8E93] transition hover:bg-white/[0.07] hover:text-white"
          >
            跳过
          </button>
        </div>

        {/* 视觉微缩舞台 */}
        <div className="h-[240px] w-full shrink-0 border-b border-white/[0.07]">
          <SlideVisual index={step} />
        </div>

        {/* 文案区 */}
        <div className="flex flex-col px-7 pt-6 pb-5">
          <span className="font-mono text-[11px] font-medium tracking-[0.12em] text-[#E8A849] uppercase">
            {current.eyebrow}
          </span>
          <h2 className="mt-1.5 text-[21px] font-semibold tracking-tight text-[#F5F5F7]">
            {current.title}
          </h2>
          <p className="mt-2 text-[13px] leading-relaxed text-[#A1A1AA]">
            {current.subtitle}
          </p>

          <ul className="mt-4 space-y-2">
            {current.points.map((pt) => (
              <li key={pt} className="flex items-start gap-2.5 text-[12.5px] text-[#D1D1D6]">
                <span className="mt-[6px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#E8A849]/85" />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* 底部导航 */}
        <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#101014] px-7 py-3.5">
          <div className="flex items-center gap-1.5">
            {SLIDES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                aria-label={`第 ${i + 1} 页`}
                onClick={() => setStep(i)}
                className={`h-1.5 rounded-full transition-all ${
                  i === step
                    ? "w-6 bg-[#E8A849]"
                    : "w-1.5 bg-white/[0.18] hover:bg-white/[0.35]"
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep((s) => s - 1)}
                className="flex h-8 items-center gap-1 rounded-full border border-white/[0.12] px-3.5 text-[12px] text-[#D1D1D6] transition hover:bg-white/[0.07] hover:text-white"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                上一步
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLast) onClose();
                else setStep((s) => s + 1);
              }}
              className="flex h-8 items-center gap-1 rounded-full bg-[#E8A849] px-5 text-[12.5px] font-semibold text-[#0B0B0D] transition hover:bg-[#F2BA63] active:scale-[0.98]"
            >
              <span>{isLast ? "开始使用" : "下一步"}</span>
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
