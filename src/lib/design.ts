import { savePrefs } from "./prefs";

/** Which interface to show: the current one or the one of version 1.0.6 (src/legacy). */
export type Design = "current" | "legacy";

const KEY = "pcstats-design";

export const design = (): Design => (localStorage.getItem(KEY) === "legacy" ? "legacy" : "current");

/** The styles of the two never meet on one page, so the window is loaded anew, on the same screen. */
export async function switchDesign(to: Design) {
  if (to === "legacy") localStorage.setItem(KEY, to);
  else localStorage.removeItem(KEY);
  // A busy database must not hold the switch: the write is repeated after the reload.
  await Promise.race([savePrefs(), new Promise((r) => setTimeout(r, 700))]);
  location.reload();
}
