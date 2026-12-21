import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";

export interface PaletteCommand {
  id: string;
  group: string;
  label: string;
  detail?: string;
  shortcut?: string;
  keywords?: string;
  run: () => void;
}

interface CommandPaletteProps {
  commands: PaletteCommand[];
  onClose: () => void;
}

export default function CommandPalette({ commands, onClose }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 18);
    const tokens = q.split(/\s+/).filter(Boolean);
    return commands
      .filter((cmd) => {
        const hay = `${cmd.group} ${cmd.label} ${cmd.detail ?? ""} ${cmd.keywords ?? ""}`.toLowerCase();
        return tokens.every((t) => hay.includes(t));
      })
      .slice(0, 18);
  }, [commands, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIdx((i) => (filtered.length > 0 ? (i + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIdx((i) =>
          filtered.length > 0 ? (i - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter") {
        e.preventDefault();
        const target = filtered[selectedIdx];
        if (target) {
          onClose();
          target.run();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [filtered, selectedIdx, onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/50 pt-[12vh] backdrop-blur-[2px]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[#1C1C20]/96 shadow-[0_24px_70px_rgba(0,0,0,0.7)] backdrop-blur-xl"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入命令、项目名、收藏集或功能（如：页面排版 / 校正方向 / 接触印样 / 幻灯片）..."
            className="w-full bg-transparent text-[13px] text-[#F5F5F7] placeholder-[#6E6E76] outline-none"
          />
          <kbd className="shrink-0 rounded border border-[var(--border-strong)] bg-[var(--hover-bg)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[12px] text-[var(--text-muted)]">
              没有匹配的命令或项目
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={cmd.id}
                  type="button"
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    onClose();
                    cmd.run();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition ${
                    active ? "bg-[#0A84FF]/22 text-white" : "text-[#D1D1D6] hover:bg-white/[0.05]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {cmd.group}
                    </span>
                    <span className="truncate text-[12.5px] font-medium">{cmd.label}</span>
                    {cmd.detail && (
                      <span className="truncate text-[11px] text-[var(--text-muted)]">{cmd.detail}</span>
                    )}
                  </div>
                  {cmd.shortcut && (
                    <kbd className="shrink-0 rounded border border-[var(--border-strong)] bg-[var(--hover-bg)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                      {cmd.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
