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
  if (h > 0 && m === 0) return `${h} ${i18n.t("units.h")}`;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}` : `${m} ${i18n.t("units.m")}`;
}

const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360, 720].map((m) => m * 60_000);

/** Round axis ticks for durations: 0, 30 мин, 1 ч, 1:30 … (at most ~4 intervals). */
export function durationTicks(max: number, minMax = 15 * 60_000): number[] {
  const top = Math.max(max, minMax);
  const step = STEPS.find((s) => top / s <= 4) ?? STEPS[STEPS.length - 1];
  const n = Math.max(1, Math.ceil(top / step));
  return Array.from({ length: n + 1 }, (_, i) => i * step);
}
