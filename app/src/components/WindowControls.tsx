import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";

export default function WindowControls() {
  const win = getCurrentWindow();
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;

    const syncMaximized = async () => {
      try {
        const maximized = await win.isMaximized();
        if (active) setIsMaximized(maximized);
      } catch {
        // Ignore outside Tauri runtime
      }
    };

    syncMaximized();
    win
      .onResized(() => {
        syncMaximized();
      })
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {});

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, [win]);

  return (
    <div className="flex h-full items-stretch">
      <button
        type="button"
        onClick={() => win.minimize()}
        title="最小化"
        aria-label="最小化"
        className="flex h-full w-[46px] items-center justify-center rounded-none text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
      >
        <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>
      <button
        type="button"
        onClick={() => win.toggleMaximize()}
        title={isMaximized ? "还原" : "最大化"}
        aria-label={isMaximized ? "还原" : "最大化"}
        className="flex h-full w-[46px] items-center justify-center rounded-none text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
      >
        {isMaximized ? (
          <svg
            width="12"
            height="12"
            viewBox="0 0 12 12"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.2"
            aria-hidden="true"
          >
            <rect x="1.5" y="3.5" width="7" height="7" rx="0.5" />
            <path d="M3.5 3.5V2a0.5 0.5 0 0 1 0.5-0.5H10a0.5 0.5 0 0 1 0.5 0.5v6a0.5 0.5 0 0 1-0.5 0.5H8.5" />
          </svg>
        ) : (
          <Square className="h-3 w-3" strokeWidth={1.5} />
        )}
      </button>
      <button
        type="button"
        onClick={() => win.close()}
        title="关闭"
        aria-label="关闭"
        className="flex h-full w-[46px] items-center justify-center rounded-none text-[var(--text-muted)] transition hover:bg-[#C42B1C] hover:text-white"
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
}
