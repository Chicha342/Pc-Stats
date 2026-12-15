import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { durationTicks, formatDuration, formatShort } from "../lib/format";
import { dayKey, parseDay } from "../lib/period";
import type { DayPoint } from "../lib/api";

export interface Column {
  key: string | number;
  ms: number;
  /** The same hour or day of the previous period, drawn pale next to it. */
  prev?: number;
  /** Text under the column, empty when the tick is skipped. */
  tick: string;
  /** Heading of the hover tip. */
  title: string;
}

/** Room for the scale on the left. */
export const SCALE = 58;
const LABEL = 46;
/** More columns than this stand close together, without gaps and rounding. */
const DENSE = 60;

/** True only while a block first appears, so live updates do not replay the entrance. */
export function useRise(): string {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOn(false), 900);
    return () => clearTimeout(id);
  }, []);
  return on ? "rise" : "";
}

/** The peak and the values far above the usual get a number right on the chart. */
function notable(data: Column[], colWidth: number): number[] {
  const order = data.map((d, i) => ({ ms: d.ms, i })).filter((d) => d.ms > 0).sort((a, b) => b.ms - a.ms);
  if (!order.length || !colWidth) return [];
  const mean = order.reduce((s, d) => s + d.ms, 0) / order.length;
  const sd = Math.sqrt(order.reduce((s, d) => s + (d.ms - mean) ** 2, 0) / order.length);
  const picked: number[] = [];
  for (const d of order) {
    if (picked.length === 3) break;
    if (picked.length && (order.length < 7 || d.ms < Math.max(mean + 1.6 * sd, mean * 1.25))) break;
    if (picked.every((p) => Math.abs(p - d.i) * colWidth >= LABEL)) picked.push(d.i);
  }
  return picked;
}

/** Column standing on the baseline, its top corners slightly rounded. */
function column(x: number, w: number, h: number, H: number, radius: number) {
  const r = Math.min(radius, w / 2, h);
  const f = (n: number) => Math.round(n * 100) / 100;
  return `M${f(x)} ${H}V${f(H - h + r)}q0 ${f(-r)} ${f(r)} ${f(-r)}h${f(w - 2 * r)}q${f(r)} 0 ${f(r)} ${f(r)}V${H}z`;
}

interface Geometry {
  data: Column[];
  width: number;
  height: number;
  top: number;
  ticks: number[];
  color?: string;
  current?: number;
  anchor?: "start";
  /** Dashed line across the columns. */
  average?: number;
}

const geometry = (n: number, width: number, pairs: boolean) => {
  const col = width / n;
  const dense = n > DENSE;
  const gap = dense ? (col > 3 ? 1 : 0) : Math.min(16, Math.max(2, col * 0.26));
  const w = dense ? col - gap : Math.min(56, col - gap);
  return { col, dense, w, bar: pairs ? (w - 2) / 2 : w };
};

/**
 * Everything that does not depend on the pointer. All columns are one shape, so a year
 * costs the browser the same as a week, and the entrance is one transform.
 */
const Plot = memo(function Plot({ data, width, height, top, ticks, color, current, anchor, average }: Geometry) {
  const n = data.length;
  const pairs = data.some((d) => d.prev !== undefined);
  const { col, dense, w, bar } = geometry(n, width, pairs);
  const y = (ms: number) => (ms / top) * height;
  const r = dense ? 0 : 5;
  const left = (i: number) => i * col + (col - w) / 2;
  const now = data.map((d, i) => (d.ms > 0 ? column(left(i) + (pairs ? bar + 2 : 0), bar, Math.max(dense ? 1 : 3, y(d.ms)), height, r) : "")).join("");
  const before = pairs ? data.map((d, i) => (d.prev ? column(left(i), bar, Math.max(2, y(d.prev)), height, r) : "")).join("") : "";
  return (
    <>
      {ticks.map((v) => (
        <span key={v} aria-hidden className={`absolute inset-x-0 h-px ${v === 0 ? "bg-etch" : "bg-etch-soft"}`} style={{ bottom: y(v) }}>
          <span className="t-scale absolute right-full mr-3 -translate-y-1/2 whitespace-nowrap">{v === 0 ? "0" : formatShort(v)}</span>
        </span>
      ))}
      {/* a new range grows again, a live update only changes the shape */}
      <svg key={`${n}-${data[0]?.key}`} aria-hidden width={width} height={height} className="grow absolute inset-0">
        {before && <path d={before} className="fill-ink-3" fillOpacity={0.3} />}
        <path d={now} className="chart-now" style={{ fill: color ?? "var(--liquid)" }} />
      </svg>
      {!!average && <span aria-hidden className="absolute inset-x-0 border-t-2 border-dashed border-ink-2/70" style={{ bottom: y(average) - 1 }} />}
      {/* few columns: every one carries its value, nothing has to be looked up */}
      {(n <= 8 && !pairs ? data.flatMap((d, i) => (d.ms > 0 ? [i] : [])) : notable(data, col)).map((i) => (
        <span
          key={i}
          aria-hidden
          className="t-num absolute -translate-x-1/2 rounded-[5px] bg-plate/85 px-1 py-0.5 text-[13px] leading-none font-semibold whitespace-nowrap text-ink"
          style={{ left: (i + 0.5) * col, bottom: Math.max(y(data[i].ms), y(data[i].prev ?? 0)) + 5 }}
        >
          {formatShort(data[i].ms)}
        </span>
      ))}
      <div aria-hidden className="absolute inset-x-0 top-full mt-2.5 h-3.5">
        {data.map(
          (d, i) =>
            d.tick && (
              <span
                key={d.key}
                className={`t-scale absolute whitespace-nowrap ${anchor ? "" : "-translate-x-1/2"} ${i === current ? "font-semibold !text-ink" : ""}`}
                style={{ left: anchor ? i * col : (i + 0.5) * col }}
              >
                {d.tick}
              </span>
            ),
        )}
      </div>
    </>
  );
});

/** Time per hour or day. Reading a value needs no aiming: the whole column reacts. */
export function BarChart({
  data,
  label,
  color,
  height: fixed = 230,
  fill = false,
  minTop,
  current,
  names,
  anchor,
  average,
}: {
  data: Column[];
  /** What the chart shows, for screen readers. */
  label: string;
  color?: string;
  height?: number;
  /** Takes the rest of a `fill-y` block; `height` is then the least it may be. */
  fill?: boolean;
  minTop?: number;
  /** Index of the running hour or day. */
  current?: number;
  /** Names of the value and of the previous one in the tip. */
  names?: [string, string];
  /** Tick text starts at its column (months) instead of being centred under it. */
  anchor?: "start";
  average?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(fixed);
  const [at, setAt] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      setWidth(el.clientWidth);
      setHeight(fill ? el.clientHeight : fixed);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [fill, fixed]);

  const n = data.length;
  const ticks = useMemo(() => durationTicks(Math.max(0, ...data.map((d) => Math.max(d.ms, d.prev ?? 0))), minTop), [data, minTop]);
  const top = ticks[ticks.length - 1];
  const hover = at !== null && at < n ? data[at] : null;
  const col = n ? width / n : 0;
  const x = at === null ? 0 : (at + 0.5) * col;

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setAt(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * n))));
  };
  const key = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (step) {
      e.preventDefault();
      setAt((a) => Math.min(n - 1, Math.max(0, a === null ? (step > 0 ? 0 : n - 1) : a + step)));
    } else if (e.key === "Escape") setAt(null);
  };

  return (
    <div className={`relative pt-6 pb-7 ${fill ? "flex-1" : ""}`} style={{ paddingLeft: SCALE, minHeight: fill ? fixed + 52 : undefined }}>
      <div
        ref={ref}
        role="application"
        aria-label={label}
        tabIndex={0}
        onKeyDown={key}
        onBlur={() => setAt(null)}
        onPointerMove={move}
        onPointerLeave={() => setAt(null)}
        className={`rounded-[4px] ${fill ? "absolute inset-y-0 right-0 mt-6 mb-7" : "relative"}`}
        style={fill ? { left: SCALE } : { height }}
      >
        {hover && <span className="absolute rounded-[6px] bg-etch-soft" style={{ left: x - Math.max(col, 6) / 2, width: Math.max(col, 6), top: -6, bottom: 0 }} />}
        {width > 0 && n > 0 && <Plot {...{ data, width, height, top, ticks, color, current, anchor, average }} />}
        {hover && (
          <div className="tip !absolute -translate-x-1/2" style={{ left: Math.min(Math.max(x, 60), Math.max(60, width - 90)), bottom: height + 10 }}>
            <div className="whitespace-nowrap text-ink-2">{hover.title}</div>
            <div className="whitespace-nowrap">
              {names && `${names[0]}: `}
              <b className="t-num text-[15px] font-semibold">{formatDuration(hover.ms)}</b>
            </div>
            {names && hover.prev !== undefined && (
              <div className="whitespace-nowrap text-ink-2">
                {names[1]}: <span className="t-num">{formatDuration(hover.prev)}</span>
              </div>
            )}
          </div>
        )}
      </div>
      <output className="sr-only">{hover && `${hover.title}: ${formatDuration(hover.ms)}`}</output>
    </div>
  );
}

const hh = (h: number) => String(h).padStart(2, "0");

/** 24 hours of a day, optionally next to yesterday's. */
export function HourChart({ hours, yesterday, current, label, ...rest }: { hours: number[]; yesterday?: number[]; current?: number; label: string; color?: string; height?: number; fill?: boolean }) {
  const { t } = useTranslation();
  const data = useMemo(
    () => hours.map((ms, h) => ({ key: h, ms, prev: yesterday ? (yesterday[h] ?? 0) : undefined, tick: h % 3 === 0 ? `${hh(h)}:00` : "", title: `${hh(h)}:00–${hh(h)}:59` })),
    [hours, yesterday],
  );
  return <BarChart data={data} label={label} current={current} names={yesterday && [t("overview.today"), t("overview.yesterday")]} {...rest} />;
}

/** Name of a chart, what its columns mean, and the legend at the right. */
export function ChartHead({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
      <div>
        <p className="t-chart">{title}</p>
        {hint && <p className="t-note">{hint}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[14px] text-ink-2">{children}</div>}
    </div>
  );
}

/** Time per day with its name, the average day and the running one marked. */
export function DayChart({ data, label, ...rest }: { data: DayPoint[]; label: string; color?: string; height?: number }) {
  const { t, i18n } = useTranslation();
  const used = data.filter((p) => p.ms > 0);
  const average = used.length > 1 ? used.reduce((s, p) => s + p.ms, 0) / used.length : undefined;
  const last = data.length - 1;
  const today = data[last]?.day === dayKey(new Date()) ? last : undefined;
  const long = data.length > 35;
  const points = useMemo(() => {
    const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(i18n.language, o);
    const tip = fmt({ weekday: "short", day: "numeric", month: "long" });
    const tick = long ? fmt({ month: "short" }) : data.length > 8 ? fmt({ day: "numeric" }) : fmt({ weekday: "short", day: "numeric" });
    const every = !long && data.length > 16 ? 2 : 1;
    return data.map((p, i) => {
      const d = parseDay(p.day);
      // For a year only the first day of each month is labelled.
      const shown = long ? p.day.endsWith("-01") : (data.length - 1 - i) % every === 0;
      return { key: p.day, ms: p.ms, tick: shown ? tick.format(d) : "", title: tip.format(d) };
    });
  }, [data, long, i18n.language]);
  return (
    <>
      <ChartHead title={label} hint={t("chart.perDay")}>
        {average && (
          <span className="flex items-center gap-2">
            <span aria-hidden className="w-5 border-t-2 border-dashed border-ink-2/70" /> {t("chart.average")} <b className="t-num font-semibold text-ink">{formatDuration(average)}</b>
          </span>
        )}
      </ChartHead>
      <BarChart data={points} label={label} minTop={30 * 60_000} anchor={long ? "start" : undefined} average={average} current={today} {...rest} />
    </>
  );
}
