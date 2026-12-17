import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, History } from "lucide-react";
import { ComboOption } from "../data/catalog";

interface ComboInputProps {
  value: string;
  onChange: (value: string) => void;
  historyOptions: string[];
  presetOptions?: string[];
  richOptions?: ComboOption[];
  placeholder?: string;
}

interface ResolvedItem {
  label: string;
  sublabel?: string;
  badgeHex?: string;
  tag?: string;
  isHistory: boolean;
  priority: number;
}

function matchesQuery(q: string, opt: { label: string; sublabel?: string; keywords?: string[] }): boolean {
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  const haystack = [opt.label, opt.sublabel ?? "", ...(opt.keywords ?? [])]
    .join(" ")
    .toLowerCase();
  const compactHaystack = haystack.replace(/[\s\-_./()[\]:'"]/g, "");

  return tokens.every((t) => {
    const compactT = t.replace(/[\s\-_./()[\]:'"]/g, "");
    return haystack.includes(t) || (compactT.length > 0 && compactHaystack.includes(compactT));
  });
}

export default function ComboInput({
  value,
  onChange,
  historyOptions,
  presetOptions = [],
  richOptions = [],
  placeholder,
}: ComboInputProps) {
  const [open, setOpen] = useState(false);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const items = useMemo(() => {
    const q = value.trim().toLowerCase();
    const seen = new Set<string>();
    const richByKey = new Map<string, ComboOption>();
    for (const r of richOptions) {
      richByKey.set(r.label.toLowerCase(), r);
    }

    const list: ResolvedItem[] = [];

    for (const h of historyOptions) {
      const key = h.toLowerCase();
      if (seen.has(key)) continue;
      const meta = richByKey.get(key);
      if (matchesQuery(q, { label: h, sublabel: meta?.sublabel, keywords: meta?.keywords })) {
        seen.add(key);
        list.push({
          label: h,
          sublabel: meta?.sublabel,
          badgeHex: meta?.badgeHex,
          tag: meta?.tag,
          isHistory: true,
          priority: (meta?.priority ?? 0) + 200,
        });
      }
    }

    for (const r of richOptions) {
      const key = r.label.toLowerCase();
      if (seen.has(key)) continue;
      if (matchesQuery(q, r)) {
        seen.add(key);
        list.push({
          label: r.label,
          sublabel: r.sublabel,
          badgeHex: r.badgeHex,
          tag: r.tag,
          isHistory: false,
          priority: r.priority ?? 0,
        });
      }
    }

    for (const p of presetOptions) {
      const key = p.toLowerCase();
      if (seen.has(key)) continue;
      if (matchesQuery(q, { label: p })) {
        seen.add(key);
        list.push({
          label: p,
          isHistory: false,
          priority: 0,
        });
      }
    }

    return list.slice(0, 40);
  }, [value, historyOptions, presetOptions, richOptions]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [value, open]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      setOpen(true);
      return;
    }
    if (!open || items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((i) => (i - 1 + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onChange(items[highlightIndex].label);
      setOpen(false);
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <input
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="h-9 w-full rounded-xl border border-white/[0.1] bg-white/[0.05] pr-8 pl-3 text-[13px] text-[#F5F5F7] placeholder-[#636366] outline-none transition focus:border-[#0A84FF]"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setOpen((v) => !v)}
          className="absolute right-2 flex h-5 w-5 items-center justify-center rounded text-[#636366] hover:text-[#F5F5F7]"
        >
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </div>

      {open && items.length > 0 && (
        <div className="absolute z-50 mt-1.5 max-h-56 w-full overflow-y-auto rounded-xl border border-white/[0.12] bg-[#222227]/95 p-1 shadow-2xl backdrop-blur-xl">
          {items.map((item, idx) => {
            const active = idx === highlightIndex;
            return (
              <button
                type="button"
                key={item.label}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(item.label);
                  setOpen(false);
                }}
                onMouseEnter={() => setHighlightIndex(idx)}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition ${
                  active ? "bg-[#0A84FF] text-white" : "text-[#E5E5EA] hover:bg-white/[0.06]"
                }`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {item.badgeHex && (
                    <span
                      className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/25"
                      style={{ backgroundColor: item.badgeHex }}
                    />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-medium leading-tight">
                      {item.label}
                    </div>
                    {item.sublabel && (
                      <div
                        className={`truncate text-[10.5px] leading-tight ${
                          active ? "text-white/75" : "text-[#8E8E93]"
                        }`}
                      >
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {item.tag && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] tabular-nums ${
                        active
                          ? "bg-white/20 text-white"
                          : item.priority >= 50 && !item.isHistory
                          ? "bg-[#0A84FF]/20 text-[#64B5FF]"
                          : "bg-white/[0.06] text-[#8E8E93]"
                      }`}
                    >
                      {item.tag}
                    </span>
                  )}
                  {item.isHistory && (
                    <span
                      className={`flex items-center gap-0.5 text-[10px] ${
                        active ? "text-white/85" : "text-[#8E8E93]"
                      }`}
                    >
                      <History className="h-2.5 w-2.5" />
                      常用
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
