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
  isGame: boolean;
}

export interface CategoryUsage {
  key: string;
  color: string;
  ms: number;
}

export interface Overview {
  topGame: AppUsage | null;
  topSite: { name: string; ms: number } | null;
  topTrack: TrackRow | null;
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
  trackMusic: boolean;
  musicBrowsers: boolean;
  extensionToken: string;
}

export interface GameRow {
  id: number;
  name: string;
  source: string | null;
  color: string | null;
  hasIcon: boolean;
  ms: number;
  plays: number;
  longestMs: number;
  daysActive: number;
  lastPlayed: number;
}

export interface LongestPlay {
  gameId: number;
  name: string;
  startMs: number;
  ms: number;
}

export interface GamesSummary {
  totalMs: number;
  screenMs: number;
  plays: number;
  games: GameRow[];
  daily: DayPoint[];
  longest: LongestPlay | null;
  liveGameId: number | null;
}

export interface SiteRow {
  id: number;
  domain: string;
  name: string;
  category: string | null;
  color: string | null;
  ms: number;
  visits: number;
  daysActive: number;
}

export interface SitesSummary {
  totalMs: number;
  visits: number;
  sites: SiteRow[];
  daily: DayPoint[];
  categories: [string, number][];
  hours: number[];
}

export interface ExtensionStatus {
  token: string;
  port: number;
  lastSeen: number;
  browser: string;
  error: string | null;
  hasData: boolean;
}

export interface TrackRow {
  id: number;
  title: string;
  artist: string;
  album: string;
  hasCover: boolean;
  ms: number;
  plays: number;
}

export interface ArtistRow {
  name: string;
  ms: number;
  plays: number;
  tracks: number;
  coverTrackId: number | null;
}

export interface NowPlaying {
  title: string;
  artist: string;
  album: string;
  source: string;
  playing: boolean;
  listenedMs: number;
  trackId: number | null;
}

export interface MusicSummary {
  totalMs: number;
  plays: number;
  trackCount: number;
  artistCount: number;
  tracks: TrackRow[];
  artists: ArtistRow[];
  sources: [string, number][];
  daily: DayPoint[];
  nowPlaying: NowPlaying | null;
}

export const coverUrl = (id: number) => `http://cover.localhost/${id}`;

export const api = {
  music: (range: DayRange) => invoke<MusicSummary>("get_music", { range }),
  sites: (range: DayRange) => invoke<SitesSummary>("get_sites", { range }),
  setSiteIgnored: (id: number, ignored: boolean) => invoke<void>("set_site_ignored", { id, ignored }),
  extensionStatus: () => invoke<ExtensionStatus>("get_extension_status"),
  regenerateToken: () => invoke<string>("regenerate_extension_token"),
  openExtensionFolder: () => invoke<string>("open_extension_folder"),
  games: (range: DayRange) => invoke<GamesSummary>("get_games", { range }),
  setGame: (id: number, isGame: boolean) => invoke<void>("set_game", { id, isGame }),
  overview: () => invoke<Overview>("get_overview"),
  apps: (range: DayRange) => invoke<AppsSummary>("get_apps", { range }),
  appDetail: (id: number, range: DayRange) => invoke<AppDetail | null>("get_app_detail", { id, range }),
  categories: () => invoke<Category[]>("get_categories"),
  updateApp: (id: number, patch: AppPatch) => invoke<void>("update_app", { id, patch }),
  settings: () => invoke<Settings>("get_settings"),
  updateSettings: (settings: Settings) => invoke<Settings>("update_settings", { settings }),
  regenerateDemo: () => invoke<void>("regenerate_demo"),
};
