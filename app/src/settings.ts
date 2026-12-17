import { ProjectorStyle } from "./projectorAudio";

export interface AppSettings {
  defaultSidebarOpen: boolean;
  defaultBottomPanel: boolean;
  autoAdvance: boolean;
  loupeShape: "square" | "circle";
  defaultLoupeZoom: 2.5 | 4 | 6 | 8;
  slideshowIntervalSec: 2 | 3 | 4 | 5;
  projectorStyle: ProjectorStyle;
  projectorSound: boolean;
  defaultTransferMode: "move" | "copy" | "reference";
  defaultExportFormat: "jpg" | "png";
  defaultExportQuality: 85 | 92 | 95 | 100;
  defaultWriteExif: boolean;
  defaultContactPaper: "#F7F4EE" | "#FFFFFF" | "#111114";
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  defaultSidebarOpen: true,
  defaultBottomPanel: true,
  autoAdvance: false,
  loupeShape: "square",
  defaultLoupeZoom: 4,
  slideshowIntervalSec: 3,
  projectorStyle: "carousel",
  projectorSound: true,
  defaultTransferMode: "move",
  defaultExportFormat: "jpg",
  defaultExportQuality: 95,
  defaultWriteExif: true,
  defaultContactPaper: "#F7F4EE",
};

const SETTINGS_KEY = "flimini.settings.v1";

export function loadAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<AppSettings>) : {};
    const legacyAuto = localStorage.getItem("flimini.autoAdvance");
    const legacyShape = localStorage.getItem("flimini.loupeShape");
    return {
      ...DEFAULT_APP_SETTINGS,
      ...parsed,
      autoAdvance:
        parsed.autoAdvance !== undefined
          ? parsed.autoAdvance
          : legacyAuto === "1",
      loupeShape:
        parsed.loupeShape !== undefined
          ? parsed.loupeShape
          : legacyShape === "circle"
            ? "circle"
            : "square",
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export function saveAppSettings(next: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
    localStorage.setItem("flimini.autoAdvance", next.autoAdvance ? "1" : "0");
    localStorage.setItem("flimini.loupeShape", next.loupeShape);
  } catch {
    // ignore storage errors
  }
}
