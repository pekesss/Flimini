import React from "react";

export const ViewfinderCorners: React.FC<{
  className?: string;
  color?: string;
}> = ({ className = "", color = "#E8A849" }) => {
  const cornerStyle: React.CSSProperties = {
    borderColor: color,
    opacity: 0.7,
  };

  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 ${className}`}
    >
      <span
        style={cornerStyle}
        className="absolute top-0 left-0 h-3.5 w-3.5 border-t border-l"
      />
      <span
        style={cornerStyle}
        className="absolute top-0 right-0 h-3.5 w-3.5 border-t border-r"
      />
      <span
        style={cornerStyle}
        className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b border-l"
      />
      <span
        style={cornerStyle}
        className="absolute right-0 bottom-0 h-3.5 w-3.5 border-r border-b"
      />
    </div>
  );
};

export const SpecTicker: React.FC<{ items: string[] }> = ({ items }) => {
  return (
    <div className="border-y border-white/[0.08] bg-[#0B0B0E]">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2.5 px-4 py-3.5 font-mono-tech text-[11px] tracking-[0.14em] text-[#A1A1AA] uppercase sm:px-6">
        {items.map((item, idx) => (
          <React.Fragment key={item}>
            <span className="whitespace-nowrap">{item}</span>
            {idx < items.length - 1 && (
              <span aria-hidden className="hidden text-white/20 md:inline">
                /
              </span>
            )}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
};
