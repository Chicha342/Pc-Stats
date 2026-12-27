import { assetUrl } from "./platform";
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
  afkMs: number;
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
  trackBackground: boolean;
  backgroundMs: number;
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
  completedAt: number | null;
  completedPlayMs: number | null;
  allTimeMs: number;
}

export interface Category {
  id: number;
  key: string;
  name: string | null;
  color: string;
  productivity: number;
  items: number;
}

export interface CategoryPatch {
  name: string | null;
  color: string;
  productivity: number;
}

export interface ImportStats {
  apps: number;
  sessions: number;
  siteSessions: number;
  plays: number;
  goals: number;
  skipped: number;
}

export interface DeleteStats {
  sessions: number;
  siteSessions: number;
  plays: number;
}

export interface BackupInfo {
  path: string;
  name: string;
  size: number;
  modifiedMs: number;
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
  notifications: boolean;
  language: string;
  autoBackup: boolean;
  autostartInitialized: boolean;
  /** Check GitHub for a newer version at start and once a day. */
  checkUpdates: boolean;
  /** Idle time stays in the app time; AFK is still shown separately. */
  afkKeepsTime: boolean;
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
  completedAt: number | null;
}

export interface CompletedGame {
  id: number;
  name: string;
  hasIcon: boolean;
  completedAt: number;
  playMs: number;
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
  completed: CompletedGame[];
  completedInRange: number;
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

export interface AlbumRow {
  name: string;
  ms: number;
  plays: number;
  tracks: number;
  coverTrackId: number | null;
}

export interface ArtistDetail {
  name: string;
  totalMs: number;
  plays: number;
  trackCount: number;
  share: number;
  rank: number | null;
  coverTrackId: number | null;
  tracks: TrackRow[];
  albums: AlbumRow[];
  daily: DayPoint[];
  hourly: number[];
  firstPlayed: number | null;
  lastPlayed: number | null;
  allTimeMs: number;
  allTimePlays: number;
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

export interface UpdateInfo {
  current: string;
  latest: string;
  available: boolean;
  url: string;
  publishedAt: string | null;
  size: number | null;
}

export const coverUrl = (id: number) => assetUrl("cover", id);
/** Custom background picture; `v` busts the cache after a new pick. */
export const backgroundUrl = (v: number) => assetUrl("bg", v);

export interface RankedApp {
  id: number;
  name: string;
  category: string | null;
  color: string | null;
  hasIcon: boolean;
  ms: number;
}

export interface Report {
  from: string;
  to: string;
  days: number;
  totalMs: number;
  prevTotalMs: number;
  activeDays: number;
  daily: DayPoint[];
  byHour: number[];
  byWeekday: number[];
  categories: { key: string; color: string; ms: number }[];
  topApps: RankedApp[];
  distinctApps: number;
  busiestDay: DayPoint | null;
  longestSession: { app: RankedApp; startMs: number; ms: number } | null;
  peakHour: number | null;
  nightMs: number;
  unlocks: number;
  longestStreak: number;
  topMonth: [string, number] | null;
  gamesMs: number;
  gamePlays: number;
  topGame: GameRow | null;
  sitesMs: number;
  topSite: SiteRow | null;
  musicMs: number;
  musicPlays: number;
  topTrack: TrackRow | null;
  topArtist: ArtistRow | null;
}

export interface Segment {
  id: number;
  name: string;
  detail: string | null;
  color: string;
  start: number;
  end: number;
}

export interface Timeline {
  day: string;
  startMs: number;
  endMs: number;
  apps: Segment[];
  games: Segment[];
  sites: Segment[];
  music: Segment[];
  background: Segment[];
  afk: Segment[];
  afkMs: number;
  events: [number, string][];
}

export type GoalKind = "limit" | "goal";
export type GoalScope = "total" | "category" | "app" | "site";

export interface GoalInput {
  kind: GoalKind;
  scope: GoalScope;
  targetId: number | null;
  minutes: number;
  weekdays: number;
  notify: boolean;
  enabled: boolean;
}

export interface GoalStatus extends GoalInput {
  id: number;
  createdMs: number;
  targetName: string | null;
  targetKey: string | null;
  targetColor: string | null;
  targetHasIcon: boolean;
  todayMs: number;
  activeToday: boolean;
  reachedToday: boolean;
  streak: number;
  bestStreak: number;
  keptDays: number;
  trackedDays: number;
  history: { day: string; ms: number; state: "met" | "missed" | "off" | "before" | "today" }[];
}

export interface GoalTarget {
  id: number;
  name: string;
  key: string | null;
  color: string | null;
  hasIcon: boolean;
}

export interface Productivity {
  score: number | null;
  prevScore: number | null;
  productiveMs: number;
  neutralMs: number;
  distractingMs: number;
  daily: { day: string; score: number | null }[];
}

export interface AutostartStatus {
  enabled: boolean;
  otherPath: boolean;
  devBuild: boolean;
}

export const api = {
  autostart: () => invoke<AutostartStatus>("get_autostart"),
  setAutostart: (enabled: boolean) => invoke<AutostartStatus>("set_autostart", { enabled }),
  exportJson: () => invoke<string | null>("export_json"),
  exportCsv: () => invoke<string | null>("export_csv"),
  importJson: () => invoke<ImportStats | null>("import_json"),
  deleteData: (range: DayRange | null) => invoke<DeleteStats>("delete_data", { range }),
  backups: () => invoke<{ dir: string; items: BackupInfo[] }>("list_backups"),
  backupNow: (choose: boolean) => invoke<string | null>("backup_now", { choose }),
  openBackupsFolder: () => invoke<void>("open_backups_folder"),
  restoreBackup: (path: string | null) => invoke<boolean>("restore_backup", { path }),
  updateCategory: (id: number, patch: CategoryPatch) => invoke<void>("update_category", { id, patch }),
  createCategory: (patch: CategoryPatch) => invoke<number>("create_category", { patch }),
  deleteCategory: (id: number) => invoke<void>("delete_category", { id }),
  goals: () => invoke<GoalStatus[]>("get_goals"),
  createGoal: (goal: GoalInput) => invoke<number>("create_goal", { goal }),
  updateGoal: (id: number, goal: GoalInput) => invoke<void>("update_goal", { id, goal }),
  deleteGoal: (id: number) => invoke<void>("delete_goal", { id }),
  goalTargets: () => invoke<{ categories: GoalTarget[]; apps: GoalTarget[]; sites: GoalTarget[] }>("get_goal_targets"),
  productivity: (range: DayRange) => invoke<Productivity>("get_productivity", { range }),
  setLanguage: (language: string) => invoke<void>("set_language", { language }),
  testNotification: () => invoke<void>("test_notification"),
  report: (range: DayRange) => invoke<Report>("get_report", { range }),
  calendar: (year: number) => invoke<DayPoint[]>("get_calendar", { year }),
  years: () => invoke<number[]>("get_years"),
  timeline: (day: string) => invoke<Timeline>("get_timeline", { day }),
  savePng: (name: string, data: string) => invoke<string>("save_png", { name, data }),
  music: (range: DayRange) => invoke<MusicSummary>("get_music", { range }),
  musicArtist: (range: DayRange, name: string) => invoke<ArtistDetail>("get_music_artist", { range, name }),
  sites: (range: DayRange) => invoke<SitesSummary>("get_sites", { range }),
  setSiteIgnored: (id: number, ignored: boolean) => invoke<void>("set_site_ignored", { id, ignored }),
  extensionStatus: () => invoke<ExtensionStatus>("get_extension_status"),
  regenerateToken: () => invoke<string>("regenerate_extension_token"),
  openExtensionFolder: () => invoke<string>("open_extension_folder"),
  /** Opens a file dialog; false when cancelled. */
  pickBackground: () => invoke<boolean>("pick_background"),
  /** Asks GitHub for the latest release (network, only on request). */
  checkUpdate: () => invoke<UpdateInfo>("check_update"),
  /** Result of the background check, null until it has run. */
  updateStatus: () => invoke<UpdateInfo | null>("get_update_status"),
  /** Downloads the latest exe, swaps it in and restarts the app. */
  installUpdate: () => invoke<string>("install_update"),
  openReleasePage: (url?: string) => invoke<void>("open_release_page", { url: url ?? null }),
  clearBackground: () => invoke<void>("clear_background"),
  hasBackground: () => invoke<boolean>("has_background"),
  games: (range: DayRange) => invoke<GamesSummary>("get_games", { range }),
  setGame: (id: number, isGame: boolean) => invoke<void>("set_game", { id, isGame }),
  setGameCompleted: (id: number, completed: boolean) => invoke<void>("set_game_completed", { id, completed }),
  setAppBackground: (id: number, on: boolean) => invoke<void>("set_app_background", { id, on }),
  overview: () => invoke<Overview>("get_overview"),
  apps: (range: DayRange) => invoke<AppsSummary>("get_apps", { range }),
  appDetail: (id: number, range: DayRange) => invoke<AppDetail | null>("get_app_detail", { id, range }),
  categories: () => invoke<Category[]>("get_categories"),
  updateApp: (id: number, patch: AppPatch) => invoke<void>("update_app", { id, patch }),
  settings: () => invoke<Settings>("get_settings"),
  updateSettings: (settings: Settings) => invoke<Settings>("update_settings", { settings }),
  regenerateDemo: () => invoke<void>("regenerate_demo"),
};
