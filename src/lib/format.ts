import i18n from "../i18n";

/** "3 ч 25 мин", "45 мин", "20 с". */
export function formatDuration(ms: number): string {
  const t = i18n.t.bind(i18n);
  const totalMin = Math.floor(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  if (h > 0) return m > 0 ? `${h} ${t("units.h")} ${m} ${t("units.m")}` : `${h} ${t("units.h")}`;
  if (totalMin > 0) return `${totalMin} ${t("units.m")}`;
  return `${Math.max(0, Math.floor(ms / 1000))} ${t("units.s")}`;
}

/** Compact for chart axes/tooltips: "1:25" (h:mm) or "25m". */
export function formatShort(ms: number): string {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}` : `${m} ${i18n.t("units.m")}`;
}
