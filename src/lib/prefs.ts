import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "./tauri";

/**
 * Look of the app (theme, colour, language, chosen design). The webview's localStorage is the
 * working copy, the app's database is the lasting one: after a crash of Windows WebView2 may stop
 * reading its storage halfway and return to an old state at every start.
 */
const KEYS = ["pcstats-ui", "pcstats-design"] as const;
/** Set while localStorage is ahead of the database. Lives through a reload, not through a restart. */
const UNSAVED = "pcstats-unsaved";

/** Before anything reads localStorage. */
export async function restorePrefs() {
  if (!isTauri()) return;
  if (sessionStorage.getItem(UNSAVED)) return void savePrefs();
  try {
    const raw = await invoke<string | null>("get_ui_prefs");
    if (raw === null) return await savePrefs(); // first start of a version that keeps them
    const saved = JSON.parse(raw) as Record<string, string | null>;
    for (const k of KEYS) {
      const v = saved[k];
      if (typeof v === "string") localStorage.setItem(k, v);
      else localStorage.removeItem(k);
    }
  } catch (e) {
    console.error("ui prefs not restored", e);
  }
}

let running: Promise<void> | null = null;
let again = false;

/** Writes the current state; calls made meanwhile (a dragged slider) end in one more write. */
export function savePrefs(): Promise<void> {
  if (!isTauri()) return Promise.resolve();
  again = true;
  sessionStorage.setItem(UNSAVED, "1");
  running ??= (async () => {
    try {
      while (again) {
        again = false;
        await invoke("set_ui_prefs", { prefs: JSON.stringify(Object.fromEntries(KEYS.map((k) => [k, localStorage.getItem(k)]))) });
      }
      sessionStorage.removeItem(UNSAVED);
    } catch (e) {
      console.error("ui prefs not saved", e);
      setTimeout(() => void savePrefs(), 3000); // the database was busy
    } finally {
      running = null;
    }
  })();
  return running;
}
