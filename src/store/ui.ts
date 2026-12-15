import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { savePrefs } from "../lib/prefs";
import type { Period } from "../lib/period";

export type ThemeMode = "light" | "dark" | "auto";
/** Colour profile: src/styles/accents.css. */
export const ACCENTS = ["green", "ocean", "amethyst", "garnet", "gold"] as const;
export type Accent = (typeof ACCENTS)[number];
export type Lang = "ru" | "uk" | "en";

interface UiState {
  theme: ThemeMode;
  accent: Accent;
  lang: Lang;
  reduceTransparency: boolean;
  period: Period;
  /** Custom background picture version (pick time), null = colour blobs. */
  bgVersion: number | null;
  /** Blur of the background picture, px: in the legacy design, and in the current one, where sheets are opaque and the picture stays sharp. */
  bgBlur: number;
  bgSoft: number;
  /** Darkening (dark theme) or lightening (light theme) over the picture, 0..1. */
  bgDim: number;
  setBackground: (v: Partial<Pick<UiState, "bgVersion" | "bgBlur" | "bgSoft" | "bgDim">>) => void;
  setPeriod: (p: Period) => void;
  setTheme: (t: ThemeMode) => void;
  setAccent: (a: Accent) => void;
  setLang: (l: Lang) => void;
  setReduceTransparency: (v: boolean) => void;
}

/**
 * UI-only preferences (theme, colour, language, transparency), kept in localStorage and the app's database (lib/prefs.ts).
 */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: "auto",
      accent: "green",
      lang: "ru",
      reduceTransparency: false,
      period: "week",
      bgVersion: null,
      bgBlur: 24,
      bgSoft: 0,
      bgDim: 0.35,
      setBackground: (v) => set(v),
      setPeriod: (period) => set({ period }),
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setLang: (lang) => set({ lang }),
      setReduceTransparency: (reduceTransparency) => set({ reduceTransparency }),
    }),
    {
      name: "pcstats-ui",
      storage: createJSONStorage(() => ({
        getItem: (k) => localStorage.getItem(k),
        setItem: (k, v) => {
          localStorage.setItem(k, v);
          void savePrefs();
        },
        removeItem: (k) => localStorage.removeItem(k),
      })),
    },
  ),
);
