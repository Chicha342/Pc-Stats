import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Period } from "../lib/period";

export type ThemeMode = "light" | "dark" | "auto";
export type Lang = "ru" | "uk" | "en";

interface UiState {
  theme: ThemeMode;
  lang: Lang;
  reduceTransparency: boolean;
  period: Period;
  /** Custom background picture version (pick time), null = colour blobs. */
  bgVersion: number | null;
  /** Blur of the background picture, px. */
  bgBlur: number;
  /** Darkening (dark theme) or lightening (light theme) over the picture, 0..1. */
  bgDim: number;
  setBackground: (v: Partial<Pick<UiState, "bgVersion" | "bgBlur" | "bgDim">>) => void;
  setPeriod: (p: Period) => void;
  setTheme: (t: ThemeMode) => void;
  setLang: (l: Lang) => void;
  setReduceTransparency: (v: boolean) => void;
}

/**
 * UI-only preferences (theme, language, transparency), kept in the webview's localStorage.
 */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: "auto",
      lang: "ru",
      reduceTransparency: false,
      period: "week",
      bgVersion: null,
      bgBlur: 24,
      bgDim: 0.35,
      setBackground: (v) => set(v),
      setPeriod: (period) => set({ period }),
      setTheme: (theme) => set({ theme }),
      setLang: (lang) => set({ lang }),
      setReduceTransparency: (reduceTransparency) => set({ reduceTransparency }),
    }),
    { name: "pcstats-ui" },
  ),
);
