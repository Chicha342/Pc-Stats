import type { DayRange } from "./api";
import { dayKey } from "./period";

export type ReportKind = "day" | "week" | "month" | "year";

/** Calendar periods (not rolling): a day, Mon–Sun week, month, year; offset ≤ 0 goes back. */
export function reportRange(kind: ReportKind, offset: number, now = new Date()): { range: DayRange; from: Date; to: Date } {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  let from: Date;
  let to: Date;
  if (kind === "day") {
    from = new Date(y, m, d + offset);
    to = from;
  } else if (kind === "week") {
    const monday = d - ((now.getDay() + 6) % 7) + offset * 7;
    from = new Date(y, m, monday);
    to = new Date(y, m, monday + 6);
  } else if (kind === "month") {
    from = new Date(y, m + offset, 1);
    to = new Date(y, m + offset + 1, 0);
  } else {
    from = new Date(y + offset, 0, 1);
    to = new Date(y + offset, 11, 31);
  }
  return { range: { from: dayKey(from), to: dayKey(to) }, from, to };
}

export function reportLabel(kind: ReportKind, from: Date, to: Date, lang: string): string {
  const f = (o: Intl.DateTimeFormatOptions, x: Date) => new Intl.DateTimeFormat(lang, o).format(x);
  if (kind === "day") return f({ weekday: "short", day: "numeric", month: "long", year: "numeric" }, from);
  if (kind === "week") {
    const sameMonth = from.getMonth() === to.getMonth();
    return `${f(sameMonth ? { day: "numeric" } : { day: "numeric", month: "short" }, from)} – ${f({ day: "numeric", month: "short", year: "numeric" }, to)}`;
  }
  if (kind === "month") {
    const s = f({ month: "long", year: "numeric" }, from);
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  return String(from.getFullYear());
}
