import { THEME_PRESETS, ThemeId } from "../theme";

interface ThemeSwitcherProps {
  theme: ThemeId;
  onChange: (theme: ThemeId) => void;
}

export default function ThemeSwitcher({ theme, onChange }: ThemeSwitcherProps) {
  return (
    <div className="flex items-center justify-between px-2.5 py-1.5">
      <span className="text-[11px] text-[var(--text-muted)]">外观主题</span>
      <div className="flex items-center gap-1.5">
        {THEME_PRESETS.map((preset) => {
          const active = preset.id === theme;
          return (
            <button
              key={preset.id}
              type="button"
              title={preset.label}
              onClick={() => onChange(preset.id)}
              style={{
                backgroundColor: preset.swatch,
                borderColor: active ? "var(--text-primary)" : preset.ring,
              }}
              className={`h-4 w-4 rounded-full border transition-transform duration-150 ${
                active ? "scale-115 ring-2 ring-[var(--border-strong)]" : "hover:scale-110"
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}
