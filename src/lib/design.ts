/** Which interface to show: the current one or the one of version 1.0.6 (src/legacy). */
export type Design = "current" | "legacy";

const KEY = "pcstats-design";

export const design = (): Design => (localStorage.getItem(KEY) === "legacy" ? "legacy" : "current");

/** The styles of the two never meet on one page, so the window is loaded anew, on the same screen. */
export function switchDesign(to: Design) {
  if (to === "legacy") localStorage.setItem(KEY, to);
  else localStorage.removeItem(KEY);
  location.reload();
}
