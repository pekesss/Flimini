import { getCurrentWindow } from "@tauri-apps/api/window";
import { Minus, Square, X } from "lucide-react";

export default function WindowControls() {
  const win = getCurrentWindow();

  return (
    <div className="flex items-center gap-0.5 pl-2">
      <button
        type="button"
        onClick={() => win.minimize()}
        title="最小化"
        className="flex h-7 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
      >
        <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>
      <button
        type="button"
        onClick={() => win.toggleMaximize()}
        title="最大化 / 还原"
        className="flex h-7 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-[var(--hover-bg)] hover:text-[var(--text-primary)]"
      >
        <Square className="h-3 w-3" strokeWidth={1.5} />
      </button>
      <button
        type="button"
        onClick={() => win.close()}
        title="关闭"
        className="flex h-7 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition hover:bg-[#E5484D] hover:text-white"
      >
        <X className="h-3.5 w-3.5" strokeWidth={1.5} />
      </button>
    </div>
  );
}
