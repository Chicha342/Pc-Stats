import { invoke } from "@tauri-apps/api/core";

export interface AppUsage {
  id: number;
  name: string;
  exeName: string;
  category: string | null;
  color: string | null;
  ms: number;
  sessions: number;
}

export interface CategoryUsage {
  key: string;
  color: string;
  ms: number;
}

export interface Overview {
  day: string;
  totalMs: number;
  yesterdayMs: number;
  byHour: number[];
  yesterdayByHour: number[];
  topApps: AppUsage[];
  categories: CategoryUsage[];
  unlocks: number;
  liveAppId: number | null;
}

export interface Settings {
  afkThresholdSecs: number;
  paused: boolean;
  trackTitles: boolean;
  keepActiveFullscreen: boolean;
  extraStats: boolean;
}

export const api = {
  overview: () => invoke<Overview>("get_overview"),
  settings: () => invoke<Settings>("get_settings"),
  updateSettings: (settings: Settings) => invoke<Settings>("update_settings", { settings }),
  setPaused: (paused: boolean) => invoke<Settings>("set_paused", { paused }),
};
