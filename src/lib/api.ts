import { invoke } from "@tauri-apps/api/core";

export interface AppUsage {
  id: number;
  name: string;
  exeName: string;
  category: string | null;
  color: string | null;
  ms: number;
  sessions: number;
  hasIcon: boolean;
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

export interface DayRange {
  from: string;
  to: string;
}

export interface DayPoint {
  day: string;
  ms: number;
}

export interface AppRow {
  id: number;
  name: string;
  exeName: string;
  category: string | null;
  color: string | null;
  isGame: boolean;
  hasIcon: boolean;
  ms: number;
  sessions: number;
  longestMs: number;
  daysActive: number;
}

export interface AppsSummary {
  totalMs: number;
  days: number;
  apps: AppRow[];
  daily: DayPoint[];
  hourly: number[] | null;
  liveAppId: number | null;
}

export interface SessionRow {
  id: number;
  startMs: number;
  endMs: number;
  title: string | null;
}

export interface AppDetail {
  id: number;
  name: string;
  displayName: string;
  alias: string | null;
  exeName: string;
  exePath: string;
  categoryId: number | null;
  category: string | null;
  color: string | null;
  isGame: boolean;
  ignored: boolean;
  hasIcon: boolean;
  firstSeen: number;
  ms: number;
  sessions: number;
  longestMs: number;
  daysActive: number;
  share: number;
  daily: DayPoint[];
  hourly: number[];
  recent: SessionRow[];
  live: boolean;
}

export interface Category {
  id: number;
  key: string;
  name: string | null;
  color: string;
  productivity: number;
}

export interface AppPatch {
  alias: string | null;
  categoryId: number | null;
  ignored: boolean;
}

export interface Settings {
  afkThresholdSecs: number;
  paused: boolean;
  trackTitles: boolean;
  keepActiveFullscreen: boolean;
  extraStats: boolean;
  demoMode: boolean;
}

export const api = {
  overview: () => invoke<Overview>("get_overview"),
  apps: (range: DayRange) => invoke<AppsSummary>("get_apps", { range }),
  appDetail: (id: number, range: DayRange) => invoke<AppDetail | null>("get_app_detail", { id, range }),
  categories: () => invoke<Category[]>("get_categories"),
  updateApp: (id: number, patch: AppPatch) => invoke<void>("update_app", { id, patch }),
  settings: () => invoke<Settings>("get_settings"),
  updateSettings: (settings: Settings) => invoke<Settings>("update_settings", { settings }),
  regenerateDemo: () => invoke<void>("regenerate_demo"),
};
