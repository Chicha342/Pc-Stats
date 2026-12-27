import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { api, type UpdateInfo } from "../lib/api";
import { isTauri } from "../lib/tauri";
import { isMac } from "../lib/platform";

export type UpdatePhase = "idle" | "checking" | "installing" | "restarting" | "error";

interface UpdateState {
  /** Last check result (background check or the button). */
  info: UpdateInfo | null;
  phase: UpdatePhase;
  error: string | null;
  /** Version being installed / just installed. */
  installing: string | null;
  check: () => Promise<void>;
  install: () => Promise<void>;
}

/** Update state shared by the sidebar button and Settings → About. */
export const useUpdate = create<UpdateState>()((set, get) => ({
  info: null,
  phase: "idle",
  error: null,
  installing: null,
  check: async () => {
    set({ phase: "checking", error: null });
    try {
      set({ info: await api.checkUpdate(), phase: "idle" });
    } catch (e) {
      set({ phase: "error", error: String(e) });
    }
  },
  install: async () => {
    if (get().phase === "installing" || get().phase === "restarting") return;
    if (isMac) return void api.openReleasePage(get().info?.url).catch((e) => set({ phase: "error", error: String(e) }));
    set({ phase: "installing", error: null, installing: get().info?.latest ?? null });
    try {
      const v = await api.installUpdate();
      set({ phase: "restarting", installing: v });
    } catch (e) {
      set({ phase: "error", error: String(e) });
    }
  },
}));

let started = false;

/** Picks up the background check: its last result now, and later ones as they come. */
export function startUpdateWatch() {
  if (started || !isTauri()) return;
  started = true;
  void api.updateStatus().then((info) => info && useUpdate.setState({ info }));
  void listen<UpdateInfo>("update-status", (e) => useUpdate.setState({ info: e.payload }));
}
