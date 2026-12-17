export type ThemeId = "darkroom" | "graphite" | "light" | "paper";

export interface ThemePreset {
  id: ThemeId;
  label: string;
  swatch: string;
  ring: string;
  isLight: boolean;
}

export const THEME_PRESETS: ThemePreset[] = [
  { id: "darkroom", label: "暗房曜石", swatch: "#0E0E11", ring: "#3F3F46", isLight: false },
  { id: "graphite", label: "苹果深空灰", swatch: "#232329", ring: "#52525B", isLight: false },
  { id: "light", label: "纯净浅白", swatch: "#F5F5F7", ring: "#C7C7CC", isLight: true },
  { id: "paper", label: "暖纸画廊", swatch: "#EFEAE0", ring: "#C8BFA8", isLight: true },
];

const STORAGE_KEY = "flimini.theme";

export function loadSavedTheme(): ThemeId {
  try {
    const raw = localStorage.getItem(STORAGE_KEY) as ThemeId | null;
    if (raw && THEME_PRESETS.some((t) => t.id === raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return "darkroom";
}

export function applyTheme(theme: ThemeId) {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    // ignore storage errors
  }
}
