import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listen } from "@tauri-apps/api/event";
import { api, type Settings } from "../lib/api";
import { isTauri } from "../lib/tauri";

const enabled = isTauri();

export function useOverview() {
  return useQuery({ queryKey: ["overview"], queryFn: api.overview, enabled, refetchInterval: 5_000 });
}

export function useSettings() {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const un = listen("settings-changed", () => qc.invalidateQueries({ queryKey: ["settings"] }));
    return () => void un.then((f) => f());
  }, [qc]);
  return useQuery({ queryKey: ["settings"], queryFn: api.settings, enabled });
}

export function useUpdateSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Settings) => api.updateSettings(s),
    onMutate: (s) => qc.setQueryData(["settings"], s),
    onSuccess: (s) => {
      qc.setQueryData(["settings"], s);
      void qc.invalidateQueries({ queryKey: ["overview"] });
    },
  });
}
