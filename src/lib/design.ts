import { savePrefs } from "./prefs";

/** Which interface to show: the current one or the one of version 1.0.6 (src/legacy), the default. */
export type Design = "current" | "legacy";

const KEY = "pcstats-design";

export const design = (): Design => (localStorage.getItem(KEY) === "current" ? "current" : "legacy");

/** The styles of the two never meet on one page, so the window is loaded anew, on the same screen. */
export async function switchDesign(to: Design) {
  localStorage.setItem(KEY, to);
  // A busy database must not hold the switch: the write is repeated after the reload.
  await Promise.race([savePrefs(), new Promise((r) => setTimeout(r, 700))]);
  location.reload();
}
