import type { DayRange } from "./api";

export type Period = "today" | "week" | "month" | "year";
export const PERIODS: Period[] = ["today", "week", "month", "year"];

/** Local 'YYYY-MM-DD' (matches the `day` columns, which are local dates). */
export function dayKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseDay(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Rolling windows ending today: 1, 7, 30 and 365 days. */
export function rangeFor(p: Period, now = new Date()): DayRange {
  const days = { today: 1, week: 7, month: 30, year: 365 }[p];
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return { from: dayKey(from), to: dayKey(now) };
}
