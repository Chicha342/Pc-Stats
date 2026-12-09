import { create } from "zustand";
import { persist } from "zustand/middleware";

export type ThemeMode = "light" | "dark" | "auto";
export type Lang = "ru" | "uk" | "en";

interface UiState {
  theme: ThemeMode;
  lang: Lang;
  reduceTransparency: boolean;
  setTheme: (t: ThemeMode) => void;
  setLang: (l: Lang) => void;
  setReduceTransparency: (v: boolean) => void;
}

/**
 * UI-only preferences. Persisted in localStorage for now;
 * moved into the SQLite `settings` table in stage 9.
 */
export const useUi = create<UiState>()(
  persist(
    (set) => ({
      theme: "auto",
      lang: "ru",
      reduceTransparency: false,
      setTheme: (theme) => set({ theme }),
      setLang: (lang) => set({ lang }),
      setReduceTransparency: (reduceTransparency) => set({ reduceTransparency }),
    }),
    { name: "pcstats-ui" },
  ),
);
