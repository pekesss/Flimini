import { useEffect, useState } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  ChevronDown,
  Cpu,
  Folder,
  FolderCheck,
  Globe,
  HardDrive,
  Image as ImageIcon,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import { COPY, Lang } from "./i18n";
import { RELEASE_CONFIG } from "./config";
import { HeroWorkbenchMockup } from "./components/HeroWorkbenchMockup";
import { ViewfinderCorners, SpecTicker } from "./components/Viewfinder";
import { KeyboardCullingDemo } from "./components/KeyboardCullingDemo";
import {
  FilmTemplateShowcase,
  SlideProjectorDemo,
  SplitGradingDemo,
} from "./components/InteractiveDemos";

export default function App() {
  const [lang, setLang] = useState<Lang>(() => {
    const saved = localStorage.getItem("flimini.web.lang");
    if (saved === "zh" || saved === "en") return saved;
    return navigator.language.toLowerCase().startsWith("zh") ? "zh" : "en";
  });
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);

  const t = COPY[lang];

  useEffect(() => {
    localStorage.setItem("flimini.web.lang", lang);
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  const handleWindowsDownload = () => {
    if (RELEASE_CONFIG.windows.downloadUrl) {
      window.location.href = RELEASE_CONFIG.windows.downloadUrl;
      return;
    }
    setDownloadModalOpen(true);
  };

  const privacyIcons = [Lock, ShieldCheck, FolderCheck, Cpu];

  return (
    <div className="min-h-screen overflow-x-clip bg-[#0A0A0C] text-[#F4F4F6]">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#0A0A0C]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#" className="flex shrink-0 items-center gap-2.5 whitespace-nowrap">
            <img src="/flimini-mark.svg" alt="Flimini" className="h-6 w-6 rounded-md" />
            <span className="text-[15.5px] font-semibold tracking-tight text-white">Flimini</span>
            <span className="hidden rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 font-mono-tech text-[10px] text-[#A1A1AA] sm:inline">
              v{RELEASE_CONFIG.version}
            </span>
          </a>

          <nav className="hidden items-center gap-7 text-[13px] whitespace-nowrap text-[#A1A1AA] md:flex">
            <a href="#workflow" className="transition hover:text-white">
              {t.nav.workflow}
            </a>
            <a href="#features" className="transition hover:text-white">
              {t.nav.features}
            </a>
            <a href="#privacy" className="transition hover:text-white">
              {t.nav.privacy}
            </a>
            <a href="#faq" className="transition hover:text-white">
              {t.nav.faq}
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
            <button
              type="button"
              onClick={() => setLang((prev) => (prev === "zh" ? "en" : "zh"))}
              aria-label="Switch language"
              className="flex h-8 items-center gap-1.5 rounded-lg border border-white/[0.1] bg-white/[0.03] px-2.5 font-mono-tech text-[11.5px] text-[#D4D4D8] transition hover:border-white/25 hover:bg-white/[0.07] hover:text-white"
            >
              <Globe className="h-3.5 w-3.5 text-[#A1A1AA]" />
              <span>{lang === "zh" ? "EN" : "中文"}</span>
            </button>

            <button
              type="button"
              onClick={handleWindowsDownload}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[#F4F4F6] px-3 text-[12.5px] font-semibold text-[#0A0A0C] transition hover:bg-white"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" />
              <span>{t.nav.download}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section (Halide-inspired left-aligned editorial + viewfinder mockup) */}
      <section className="relative overflow-hidden pt-16 pb-16 sm:pt-24 sm:pb-24">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[360px] bg-[radial-gradient(ellipse_at_top_left,rgba(232,168,73,0.08),transparent_60%)]"
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-4xl">
            <p className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
              {t.hero.eyebrow}
            </p>

            <h1 className="mt-5 text-[44px] leading-[0.98] font-semibold tracking-[-0.03em] text-white sm:text-[72px] lg:text-[88px]">
              {t.hero.titleLine1}
              <br />
              <span className="text-[#A1A1AA]">{t.hero.titleLine2}</span>
            </h1>

            <p className="mt-6 max-w-xl text-[15.5px] leading-relaxed text-[#A1A1AA] sm:text-[17px]">
              {t.hero.subtitle}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleWindowsDownload}
                className="flex h-11 items-center gap-2 rounded-lg bg-[#F4F4F6] px-6 text-[14px] font-semibold text-[#0A0A0C] transition hover:bg-white"
              >
                <ArrowDownToLine className="h-4 w-4" />
                {t.hero.primaryCta}
              </button>
              <a
                href="#workflow"
                className="flex h-11 items-center gap-2 rounded-lg border border-white/[0.14] px-5 text-[14px] font-medium text-[#E4E4E7] transition hover:border-white/30 hover:bg-white/[0.04]"
              >
                <span>{t.hero.secondaryCta}</span>
                <ArrowRight className="h-4 w-4 text-[#E8A849]" />
              </a>
            </div>

            <p className="mt-4 font-mono-tech text-[11.5px] tracking-[0.04em] text-[#71717A]">
              {t.hero.metaLine}
            </p>
          </div>

          <div className="mt-12 sm:mt-16">
            <HeroWorkbenchMockup lang={lang} hint={t.hero.mockupHint} />
          </div>
        </div>
      </section>

      {/* Spec Ticker */}
      <SpecTicker items={t.hero.specItems} />

      {/* 01 — WORKFLOW (Narrative Select alternating rows) */}
      <section id="workflow" className="py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <p className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
              {t.workflow.eyebrow}
            </p>
            <h2 className="mt-3 text-[32px] leading-[1.08] font-semibold tracking-[-0.025em] text-white sm:text-[48px]">
              {t.workflow.title}
            </h2>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#A1A1AA]">
              {t.workflow.subtitle}
            </p>
          </div>

          <div className="mt-16 divide-y divide-white/[0.08] border-t border-white/[0.08]">
            {/* Step 01: Multi-folder project tree */}
            <div className="grid items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16">
              <div>
                <div className="flex items-center gap-3 font-mono-tech text-[11px] tracking-[0.18em] uppercase">
                  <span className="text-[22px] leading-none font-semibold text-[#E8A849]">
                    {t.workflow.steps[0].num}
                  </span>
                  <span className="text-white/25">/</span>
                  <span className="text-[#A1A1AA]">{t.workflow.steps[0].tag}</span>
                </div>
                <h3 className="mt-4 text-[24px] leading-snug font-semibold tracking-tight text-white sm:text-[30px]">
                  {t.workflow.steps[0].title}
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-[#A1A1AA]">
                  {t.workflow.steps[0].desc}
                </p>
              </div>

              {/* Project -> Folders schematic */}
              <div className="relative p-2.5">
                <ViewfinderCorners />
                <div className="border border-white/[0.1] bg-[#0D0D11] p-5 font-mono-tech text-[12.5px] sm:p-6">
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-3 text-[11px] tracking-[0.12em] text-[#71717A] uppercase">
                    <span>{lang === "zh" ? "本地项目目录树" : "LOCAL PROJECT TREE"}</span>
                    <span className="text-[#E8A849]">READ-ONLY</span>
                  </div>

                  <div className="mt-4 space-y-2.5 text-[#D4D4D8]">
                    <div className="flex items-center gap-2 text-white">
                      <Folder className="h-4 w-4 text-[#E8A849]" />
                      <span className="font-semibold">2026_Sayram/</span>
                      <span className="ml-auto text-[11px] text-[#71717A]">
                        {lang === "zh" ? "项目 · 72 张" : "Project · 72 frames"}
                      </span>
                    </div>

                    <div className="ml-2 space-y-2 border-l border-white/[0.12] pl-4 text-[#A1A1AA]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span className="text-white/25">├─</span>
                          <span className="text-[#E4E4E7]">scan_lab_A/</span>
                        </span>
                        <span className="text-[11px] text-[#71717A]">36 · TIFF · 2.4 GB</span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <span className="text-white/25">└─</span>
                          <span className="text-[#E4E4E7]">scan_lab_B/</span>
                        </span>
                        <span className="text-[11px] text-[#71717A]">36 · JPG · 640 MB</span>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] pt-4 text-[#A1A1AA]">
                      <span className="flex items-center gap-2 text-[#D4D4D8]">
                        <ImageIcon className="h-4 w-4 text-[#A1A1AA]" />
                        <span>
                          {lang === "zh" ? "打开图片（临时）" : "Open Photos (Temp)"}
                        </span>
                      </span>
                      <span className="text-[11px] text-[#71717A]">
                        {lang === "zh" ? "Ctrl+O · 退出即清理" : "Ctrl+O · Zero trace"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 02: Keyboard Culling Demo (swapped on lg) */}
            <div className="grid items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16">
              <div className="lg:order-2">
                <div className="flex items-center gap-3 font-mono-tech text-[11px] tracking-[0.18em] uppercase">
                  <span className="text-[22px] leading-none font-semibold text-[#E8A849]">
                    {t.workflow.steps[1].num}
                  </span>
                  <span className="text-white/25">/</span>
                  <span className="text-[#A1A1AA]">{t.workflow.steps[1].tag}</span>
                </div>
                <h3 className="mt-4 text-[24px] leading-snug font-semibold tracking-tight text-white sm:text-[30px]">
                  {t.workflow.steps[1].title}
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-[#A1A1AA]">
                  {t.workflow.steps[1].desc}
                </p>
              </div>

              <div className="lg:order-1">
                <KeyboardCullingDemo lang={lang} copy={t.workflow.keyboard} />
              </div>
            </div>

            {/* Step 03: ISO 135 / 120 Templates */}
            <div className="grid items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16">
              <div>
                <div className="flex items-center gap-3 font-mono-tech text-[11px] tracking-[0.18em] uppercase">
                  <span className="text-[22px] leading-none font-semibold text-[#E8A849]">
                    {t.workflow.steps[2].num}
                  </span>
                  <span className="text-white/25">/</span>
                  <span className="text-[#A1A1AA]">{t.workflow.steps[2].tag}</span>
                </div>
                <h3 className="mt-4 text-[24px] leading-snug font-semibold tracking-tight text-white sm:text-[30px]">
                  {t.workflow.steps[2].title}
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-[#A1A1AA]">
                  {t.workflow.steps[2].desc}
                </p>
              </div>

              <div>
                <FilmTemplateShowcase copy={t.features.templates} />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 02 — FEATURES */}
      <section id="features" className="border-t border-white/[0.08] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <p className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
              {t.features.eyebrow}
            </p>
            <h2 className="mt-3 text-[32px] leading-[1.08] font-semibold tracking-[-0.025em] text-white sm:text-[48px]">
              {t.features.title}
            </h2>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-[#A1A1AA]">
              {t.features.subtitle}
            </p>
          </div>

          <div className="mt-16 divide-y divide-white/[0.08] border-t border-white/[0.08]">
            {/* Alternating Row 1: Slide Projector */}
            <div className="grid items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16">
              <div>
                <span className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
                  {t.features.projector.badge}
                </span>
                <h3 className="mt-3.5 text-[24px] leading-snug font-semibold tracking-tight text-white sm:text-[30px]">
                  {t.features.projector.title}
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-[#A1A1AA]">
                  {t.features.projector.desc}
                </p>
              </div>

              <div>
                <SlideProjectorDemo copy={t.features.projector} />
              </div>
            </div>

            {/* Alternating Row 2: Split Curtain Grading */}
            <div className="grid items-center gap-10 py-14 lg:grid-cols-2 lg:gap-16">
              <div className="lg:order-2">
                <span className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
                  {t.features.grading.badge}
                </span>
                <h3 className="mt-3.5 text-[24px] leading-snug font-semibold tracking-tight text-white sm:text-[30px]">
                  {t.features.grading.title}
                </h3>
                <p className="mt-3 text-[15px] leading-relaxed text-[#A1A1AA]">
                  {t.features.grading.desc}
                </p>
              </div>

              <div className="lg:order-1">
                <SplitGradingDemo copy={t.features.grading} />
              </div>
            </div>
          </div>

          {/* 4-column hairline spec table (no cards) */}
          <div className="mt-4 grid border-t border-white/[0.08] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-white/[0.08]">
            {t.features.compactCards.map((card) => (
              <div
                key={card.title}
                className="border-b border-white/[0.08] py-8 sm:px-5 lg:border-b-0 lg:first:pl-0 lg:last:pr-0"
              >
                <p className="font-mono-tech text-[11px] tracking-[0.16em] text-[#E8A849] uppercase">
                  {card.tag}
                </p>
                <h3 className="mt-3 text-[17px] font-semibold tracking-tight text-white">
                  {card.title}
                </h3>
                <p className="mt-2.5 text-[13.5px] leading-relaxed text-[#A1A1AA]">{card.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 03 — PRIVACY */}
      <section id="privacy" className="border-t border-white/[0.08] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <p className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
            {t.privacy.eyebrow}
          </p>
          <h2 className="mt-4 max-w-4xl text-[36px] leading-[1.06] font-semibold tracking-[-0.03em] text-white sm:text-[56px]">
            {t.privacy.statement}
          </h2>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-xl text-[15px] leading-relaxed text-[#A1A1AA]">
              {t.privacy.subtitle}
            </p>
            <div className="inline-flex items-center gap-2 font-mono-tech text-[11.5px] tracking-[0.1em] text-[#D4D4D8] uppercase">
              <HardDrive className="h-3.5 w-3.5 text-[#E8A849]" />
              <span>Tauri v2 · Rust · SQLite WAL</span>
            </div>
          </div>

          <div className="mt-14 grid border-t border-white/[0.08] sm:grid-cols-2 lg:grid-cols-4 lg:divide-x lg:divide-white/[0.08]">
            {t.privacy.items.map((item, idx) => {
              const Icon = privacyIcons[idx % privacyIcons.length];
              return (
                <div
                  key={item.title}
                  className="border-b border-white/[0.08] py-8 sm:px-5 lg:border-b-0 lg:first:pl-0 lg:last:pr-0"
                >
                  <Icon className="h-4 w-4 text-[#E8A849]" />
                  <h3 className="mt-4 text-[16px] font-semibold tracking-tight text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-[#A1A1AA]">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Download Section (single open horizontal block) */}
      <section id="download" className="border-t border-white/[0.08] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid items-end gap-10 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
            <div>
              <p className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
                {t.download.eyebrow}
              </p>
              <h2 className="mt-3 text-[32px] leading-[1.08] font-semibold tracking-[-0.025em] text-white sm:text-[48px]">
                {t.download.title}
              </h2>
              <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-[#A1A1AA]">
                {t.download.subtitle}
              </p>
            </div>

            <div className="flex flex-col items-start gap-3 lg:items-end">
              <button
                type="button"
                onClick={handleWindowsDownload}
                className="flex h-12 w-full items-center justify-center gap-2.5 rounded-lg bg-[#F4F4F6] px-6 text-[14.5px] font-semibold text-[#0A0A0C] transition hover:bg-white sm:w-auto sm:min-w-[280px]"
              >
                <ArrowDownToLine className="h-4 w-4" />
                <span>{t.download.winBtn}</span>
                <span className="font-mono-tech text-[11.5px] font-medium text-[#52525B]">
                  v{RELEASE_CONFIG.version} · {RELEASE_CONFIG.windows.sizeLabel}
                </span>
              </button>

              <p className="font-mono-tech text-[11.5px] text-[#71717A]">
                {lang === "zh"
                  ? RELEASE_CONFIG.windows.requirementsZh
                  : RELEASE_CONFIG.windows.requirementsEn}
              </p>

              <div className="mt-1 flex items-center gap-2.5 font-mono-tech text-[12px] text-[#71717A]">
                <span className="border border-white/[0.1] px-2 py-0.5 text-[10px] tracking-wider text-[#A1A1AA] uppercase">
                  {t.download.macTag}
                </span>
                <span>
                  {t.download.macBtn} ({t.download.macDesc})
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 04 — FAQ (left-aligned hairline accordion, no box) */}
      <section id="faq" className="border-t border-white/[0.08] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <p className="font-mono-tech text-[11px] tracking-[0.18em] text-[#E8A849] uppercase">
              {t.faq.eyebrow}
            </p>
            <h2 className="mt-3 text-[32px] leading-[1.08] font-semibold tracking-[-0.025em] text-white sm:text-[44px]">
              {t.faq.title}
            </h2>

            <div className="mt-10 divide-y divide-white/[0.08] border-y border-white/[0.08]">
              {t.faq.items.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="py-5">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left"
                    >
                      <span className="text-[15.5px] font-medium text-white">{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#8E8E93] transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-[#E8A849]" : ""
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="mt-3 pr-6 text-[14px] leading-relaxed text-[#A1A1AA]">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/[0.08] bg-[#08080A] py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 text-[12.5px] text-[#71717A] sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-2.5">
            <img src="/flimini-mark.svg" alt="Flimini" className="h-5 w-5 rounded" />
            <span className="font-medium text-[#D4D4D8]">Flimini</span>
            <span className="text-white/20">·</span>
            <span>{t.footer.tagline}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono-tech text-[11.5px]">
            <span>{t.footer.localNote}</span>
            <span className="text-white/20">·</span>
            <span>{t.footer.rights}</span>
          </div>
        </div>
      </footer>

      {/* Download placeholder modal (only shown while downloadUrl in src/config.ts is empty) */}
      {downloadModalOpen && (
        <div
          onClick={() => setDownloadModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-white/[0.12] bg-[#16161B] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <img src="/flimini-mark.svg" alt="Flimini" className="h-7 w-7 rounded-lg" />
                <h3 className="text-[16px] font-semibold text-white">{t.download.modalTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDownloadModalOpen(false)}
                className="rounded-lg p-1 text-[#8E8E93] transition hover:bg-white/[0.08] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-[13.5px] leading-relaxed text-[#A1A1AA]">
              {t.download.modalBody}
            </p>
            <div className="mt-4 border border-white/[0.08] bg-[#0E0E12] px-3.5 py-2.5 font-mono-tech text-[12px] text-[#D4D4D8]">
              <span className="text-[#71717A]">{t.download.modalHint} </span>
              <span className="text-[#E8A849]">{RELEASE_CONFIG.windows.fileName}</span>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setDownloadModalOpen(false)}
                className="rounded-lg bg-[#F4F4F6] px-4 py-2 text-[13px] font-semibold text-[#0A0A0C] transition hover:bg-white"
              >
                {t.download.modalClose}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
