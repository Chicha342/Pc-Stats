import { useEffect } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { api, type AppPatch, type DayRange, type GoalInput, type Settings } from "../lib/api";
import { isTauri } from "../lib/tauri";

const enabled = isTauri();
const LIVE = 5_000;

/** Refetch everything when the backend says data changed (demo toggle, pause, edits). */
export function useDataEvents() {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const subs = [
      listen("data-changed", () => qc.invalidateQueries()),
      listen("settings-changed", () => qc.invalidateQueries({ queryKey: ["settings"] })),
    ];
    return () => subs.forEach((p) => void p.then((f) => f()));
  }, [qc]);
}

export function useOverview() {
  return useQuery({ queryKey: ["overview"], queryFn: api.overview, enabled, refetchInterval: LIVE });
}

export function useApps(range: DayRange) {
  return useQuery({
    queryKey: ["apps", range],
    queryFn: () => api.apps(range),
    enabled,
    refetchInterval: LIVE,
    placeholderData: keepPreviousData,
  });
}

export function useAppDetail(id: number, range: DayRange) {
  return useQuery({
    queryKey: ["app", id, range],
    queryFn: () => api.appDetail(id, range),
    enabled,
    refetchInterval: LIVE,
    placeholderData: keepPreviousData,
  });
}

export function useCategories() {
  return useQuery({ queryKey: ["categories"], queryFn: api.categories, enabled, staleTime: 60_000 });
}

export function useUpdateApp(id: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: AppPatch) => api.updateApp(id, p),
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useSettings() {
  return useQuery({ queryKey: ["settings"], queryFn: api.settings, enabled });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Settings) => api.updateSettings(s),
    onMutate: (s) => qc.setQueryData(["settings"], s),
    onSuccess: (s) => {
      qc.setQueryData(["settings"], s);
      void qc.invalidateQueries();
    },
  });
}

export function useRegenerateDemo() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.regenerateDemo, onSuccess: () => qc.invalidateQueries() });
}

export function useGames(range: DayRange) {
  return useQuery({
    queryKey: ["games", range],
    queryFn: () => api.games(range),
    enabled,
    refetchInterval: LIVE,
    placeholderData: keepPreviousData,
  });
}

export function useSetGame(id: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: boolean) => api.setGame(id, v), onSuccess: () => qc.invalidateQueries() });
}

export function useSetCompleted(id: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: boolean) => api.setGameCompleted(id, v), onSuccess: () => qc.invalidateQueries() });
}

export function useSetAppBackground(id: number) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (v: boolean) => api.setAppBackground(id, v), onSuccess: () => qc.invalidateQueries() });
}

export function useSites(range: DayRange) {
  return useQuery({
    queryKey: ["sites", range],
    queryFn: () => api.sites(range),
    enabled,
    refetchInterval: LIVE,
    placeholderData: keepPreviousData,
  });
}

export function useSetSiteIgnored() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ignored }: { id: number; ignored: boolean }) => api.setSiteIgnored(id, ignored),
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useExtensionStatus() {
  return useQuery({ queryKey: ["extension"], queryFn: api.extensionStatus, enabled, refetchInterval: LIVE });
}

export function useRegenerateToken() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.regenerateToken, onSuccess: () => qc.invalidateQueries({ queryKey: ["extension"] }) });
}

export function useMusicArtist(range: DayRange, name: string) {
  return useQuery({
    queryKey: ["music-artist", range, name],
    queryFn: () => api.musicArtist(range, name),
    enabled: enabled && name !== "",
    refetchInterval: LIVE,
    placeholderData: keepPreviousData,
  });
}

export function useMusic(range: DayRange) {
  return useQuery({
    queryKey: ["music", range],
    queryFn: () => api.music(range),
    enabled,
    refetchInterval: 2_000,
    placeholderData: keepPreviousData,
  });
}

export function useReport(range: DayRange) {
  return useQuery({ queryKey: ["report", range], queryFn: () => api.report(range), enabled, refetchInterval: 15_000, placeholderData: keepPreviousData });
}

export function useCalendar(year: number) {
  return useQuery({ queryKey: ["calendar", year], queryFn: () => api.calendar(year), enabled, refetchInterval: 60_000, placeholderData: keepPreviousData });
}

export function useYears() {
  return useQuery({ queryKey: ["years"], queryFn: api.years, enabled });
}

export function useTimeline(day: string) {
  return useQuery({ queryKey: ["timeline", day], queryFn: () => api.timeline(day), enabled, refetchInterval: LIVE, placeholderData: keepPreviousData });
}

export function useGoals() {
  return useQuery({ queryKey: ["goals"], queryFn: api.goals, enabled, refetchInterval: LIVE });
}

export function useGoalTargets(on: boolean) {
  return useQuery({ queryKey: ["goal-targets"], queryFn: api.goalTargets, enabled: enabled && on, staleTime: 30_000 });
}

export function useSaveGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, goal }: { id?: number; goal: GoalInput }) => (id ? api.updateGoal(id, goal) : api.createGoal(goal).then(() => {})),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({ mutationFn: api.deleteGoal, onSuccess: () => qc.invalidateQueries({ queryKey: ["goals"] }) });
}

export function useProductivity(range: DayRange) {
  return useQuery({ queryKey: ["productivity", range], queryFn: () => api.productivity(range), enabled, refetchInterval: 30_000, placeholderData: keepPreviousData });
}
