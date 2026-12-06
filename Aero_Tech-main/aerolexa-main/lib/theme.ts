import { BRAND_STORAGE_KEYS, brandKey } from "@/lib/brand";

export type ThemeName = "dark" | "light";
export type AccentName = "teal" | "blue" | "violet" | "amber" | "green" | "rose";

export const THEME_COOKIE = brandKey(BRAND_STORAGE_KEYS.theme);
export const ACCENT_COOKIE = brandKey(BRAND_STORAGE_KEYS.accent);

export const ACCENTS: { value: AccentName; label: string; swatch: string }[] = [
  { value: "teal", label: "Teal", swatch: "#218C83" },
  { value: "blue", label: "Blue", swatch: "#0066FF" },
  { value: "violet", label: "Violet", swatch: "#7C5CFF" },
  { value: "amber", label: "Amber", swatch: "#F5B700" },
  { value: "green", label: "Green", swatch: "#22C55E" },
  { value: "rose", label: "Rose", swatch: "#EC4899" },
];

export function parseTheme(value: string | undefined): ThemeName {
  return value ? (value === "light" ? "light" : "dark") : DEFAULT_THEME;
}

// Default theme for new users with no saved preference: light
// This ensures a consistent light-mode experience on first visit,
// and respects the principle that explicit saved preferences persist.
export const DEFAULT_THEME: ThemeName = "light";


export function parseAccent(value: string | undefined): AccentName {
  return value === "blue" || value === "violet" ? value : "teal";
}
