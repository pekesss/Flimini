import React, { useState } from "react";
import {
  Compass,
  Download,
  Flag,
  LayoutGrid,
  Maximize2,
  Moon,
  PanelBottom,
  PanelLeft,
  PanelRight,
  Play,
  Star,
  X,
} from "lucide-react";
import { DEMO_FRAMES, FilmSceneArtwork } from "./SampleScenes";
import { ViewfinderCorners } from "./Viewfinder";
import { Lang } from "../i18n";

export const HeroWorkbenchMockup: React.FC<{ lang: Lang; hint: string }> = ({ lang, hint }) => {
  const [frames, setFrames] = useState(DEMO_FRAMES);
  const [activeIdx, setActiveIdx] = useState(0);
  const [lightsOut, setLightsOut] = useState(false);

  const active = frames[activeIdx];
  const pickedCount = frames.filter((f) => f.status === "picked").length;

  const togglePick = (status: "picked" | "rejected") => {
    setFrames((prev) =>
      prev.map((f, idx) =>
        idx === activeIdx
          ? { ...f, status: f.status === status ? "unflagged" : status }
          : f
      )
    );
  };

  const setRating = (rating: number) => {
    setFrames((prev) =>
      prev.map((f, idx) =>
        idx === activeIdx ? { ...f, rating: f.rating === rating ? 0 : rating } : f
      )
    );
  };

  return (
    <div className="w-full max-w-6xl">
      <div className="relative p-2.5">
        <ViewfinderCorners />

        <div className="metal-bevel overflow-hidden rounded-xl border border-white/[0.12] bg-[#111114]">
          {/* Top bar */}
          <div
            className={`flex h-10 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#151519] px-3.5 text-[11.5px] transition-opacity duration-300 ${
              lightsOut ? "opacity-25 hover:opacity-100" : "opacity-100"
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-[#8E8E93]">
                {lang === "zh" ? "‹ 项目库" : "‹ Library"}
              </span>
              <span className="truncate font-semibold text-[#F4F4F6]">2026_Sayram_Gold200</span>
              <span className="hidden shrink-0 rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 font-mono-tech text-[10px] text-[#A1A1AA] sm:inline">
                {active.stock}
              </span>
              <span className="hidden shrink-0 font-mono-tech text-[11px] text-[#71717A] sm:inline">
                {active.frameNo} / 0{frames.length}
              </span>
            </div>

            <div className="hidden items-center gap-1 rounded-lg border border-white/[0.08] bg-[#1C1C22] p-0.5 md:flex">
              <span className="rounded-md bg-white/[0.1] px-2 py-0.5 text-[11px] font-medium text-white">
                {lang === "zh" ? `全部 ${frames.length}` : `All ${frames.length}`}
              </span>
              <span className="px-2 py-0.5 text-[11px] text-[#34C759]">
                {lang === "zh" ? `精选 ${pickedCount}` : `Picked ${pickedCount}`}
              </span>
              <span className="px-2 py-0.5 text-[11px] text-[#8E8E93]">
                {lang === "zh" ? "待选" : "Unflagged"}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <div className="hidden items-center gap-0.5 rounded-lg border border-white/[0.08] bg-[#1A1A1F] p-0.5 sm:flex">
                <span className="flex h-5 w-5 items-center justify-center rounded text-[#8E8E93]">
                  <LayoutGrid className="h-3 w-3" />
                </span>
                <span className="flex h-5 w-5 items-center justify-center rounded text-[#8E8E93]">
                  <PanelLeft className="h-3 w-3" />
                </span>
                <span className="flex h-5 w-5 items-center justify-center rounded bg-white/[0.1] text-white">
                  <PanelBottom className="h-3 w-3" />
                </span>
                <span className="flex h-5 w-5 items-center justify-center rounded text-[#8E8E93]">
                  <PanelRight className="h-3 w-3" />
                </span>
              </div>
              <span className="flex h-6 items-center gap-1 rounded-md bg-[#F4F4F6] px-2.5 text-[11px] font-semibold text-[#111114]">
                <Download className="h-3 w-3" />
                {lang === "zh" ? "导出" : "Export"}
              </span>
            </div>
          </div>

          {/* Main stage */}
          <div
            className={`relative flex aspect-[16/9] items-center justify-center overflow-hidden p-4 transition-colors duration-300 sm:p-6 ${
              lightsOut ? "bg-[#050507]" : "bg-[#0B0B0E]"
            }`}
          >
            {/* Floating 4-icon stage toolbar */}
            <div className="absolute top-3 right-3 z-20 flex items-center gap-0.5 rounded-lg border border-white/[0.1] bg-black/60 p-0.5 backdrop-blur-md">
              <a
                href="#projector-demo"
                title={lang === "zh" ? "幻灯机放映 (S)" : "Slide Projector (S)"}
                className="flex h-6 w-6 items-center justify-center rounded-md text-[#E5E5EA] transition hover:bg-white/[0.14] hover:text-white"
              >
                <Play className="h-3 w-3" />
              </a>
              <button
                type="button"
                onClick={() => setLightsOut((v) => !v)}
                title={lang === "zh" ? "切换熄灯模式 (O)" : "Toggle Lights Out (O)"}
                className={`flex h-6 w-6 items-center justify-center rounded-md transition hover:bg-white/[0.14] ${
                  lightsOut ? "bg-white/[0.14] text-[#E8A849]" : "text-[#E5E5EA]"
                }`}
              >
                <Moon className="h-3 w-3" />
              </button>
              <span className="flex h-6 w-6 items-center justify-center rounded-md text-[#8E8E93]">
                <Maximize2 className="h-3 w-3" />
              </span>
              <div className="mx-0.5 h-3 w-px bg-white/[0.14]" />
              <span className="flex h-6 w-6 items-center justify-center rounded-md text-[#8E8E93]">
                <Compass className="h-3 w-3" />
              </span>
            </div>

            <div
              key={active.id}
              className="animate-slide-advance relative aspect-[3/2] h-full max-w-full overflow-hidden rounded-sm shadow-[0_20px_60px_rgba(0,0,0,0.85)] ring-1 ring-white/[0.08]"
            >
              <FilmSceneArtwork scene={active.scene} src={active.src} />
              <div className="pointer-events-none absolute right-3 bottom-2.5 rounded bg-black/55 px-2 py-0.5 font-mono-tech text-[10px] text-[#E5E5EA] backdrop-blur-sm">
                {lang === "zh" ? active.titleZh : active.titleEn} · {active.camera}
              </div>
            </div>
          </div>

          {/* Bottom action bar */}
          <div
            className={`grid h-10 grid-cols-[1fr_auto] items-center gap-2 border-t border-white/[0.08] bg-[#141418] px-3.5 text-[11px] transition-opacity duration-300 md:grid-cols-[1fr_auto_1fr] ${
              lightsOut ? "opacity-25 hover:opacity-100" : "opacity-100"
            }`}
          >
            <div className="flex min-w-0 items-center gap-1.5 truncate font-mono-tech text-[#8E8E93]">
              <span className="truncate text-[#D4D4D8]">{active.fileName}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">{active.ext}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">{active.size}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => togglePick("picked")}
                className={`flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition ${
                  active.status === "picked"
                    ? "bg-[#30D158]/20 text-[#34C759] ring-1 ring-[#30D158]/40"
                    : "text-[#A1A1AA] hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                <Flag className="h-3 w-3" />
                {lang === "zh" ? "精选" : "Pick"}
                <span className="font-mono-tech text-[9.5px] opacity-60">P</span>
              </button>
              <button
                type="button"
                onClick={() => togglePick("rejected")}
                className={`flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition ${
                  active.status === "rejected"
                    ? "bg-[#FF453A]/20 text-[#FF6961] ring-1 ring-[#FF453A]/40"
                    : "text-[#A1A1AA] hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                <X className="h-3 w-3" />
                {lang === "zh" ? "未选" : "Reject"}
                <span className="font-mono-tech text-[9.5px] opacity-60">X</span>
              </button>
              <div className="ml-1 hidden items-center gap-0.5 sm:flex">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-0.5 transition hover:scale-110"
                    aria-label={`Rate ${star}`}
                  >
                    <Star
                      className={`h-3 w-3 ${
                        star <= active.rating
                          ? "fill-[#E8A849] text-[#E8A849]"
                          : "text-white/20"
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="hidden justify-end font-mono-tech text-[10.5px] text-[#71717A] md:flex">
              {lang === "zh" ? "原片只读 · ICC 已保留" : "Read-Only · ICC Preserved"}
            </div>
          </div>

          {/* 35mm filmstrip selector */}
          <div className="border-t border-white/[0.06] bg-[#0D0D10] px-3.5 py-2.5">
            <div className="grid grid-cols-4 gap-2.5">
              {frames.map((frame, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={frame.id}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    className={`group relative overflow-hidden rounded-lg border p-1.5 text-left transition ${
                      isActive
                        ? "border-[#E8A849]/70 bg-[#1B1B20]"
                        : "border-white/[0.07] bg-[#131317] hover:border-white/20"
                    }`}
                  >
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[10px]">
                      <span className={isActive ? "text-[#E8A849]" : "text-[#71717A]"}>
                        {frame.frameNo}
                      </span>
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          frame.status === "picked"
                            ? "bg-[#34C759]"
                            : frame.status === "rejected"
                            ? "bg-[#FF453A]"
                            : "bg-white/20"
                        }`}
                      />
                    </div>
                    <div className="aspect-[3/2] overflow-hidden rounded-[3px]">
                      <FilmSceneArtwork scene={frame.scene} src={frame.src} />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-3 flex flex-col justify-between gap-1.5 px-2.5 font-mono-tech text-[11px] tracking-[0.08em] text-[#71717A] sm:flex-row sm:items-center">
        <span>{hint}</span>
        <span className="text-[#A1A1AA]">
          ROLL 2026_SAYRAM · FRAME {active.frameNo}/0{frames.length} · {active.stock} · READ-ONLY
        </span>
      </div>
    </div>
  );
};
