import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ScreenControls } from "../components/Shell";
import { Hero } from "../components/Page";
import { Dur, Reading } from "../components/Reading";
import { TrackingGuide } from "../components/EmptyScreens";
import { EmptyNote, PausedBanner } from "../components/EmptyState";
import { DayTimeline } from "../components/DayTimeline";
import { AppIcon } from "../components/AppIcon";
import { useCalendar, useReport, useTimeline, useYears } from "../hooks/useData";
import { dayKey, parseDay } from "../lib/period";
import { formatDuration } from "../lib/format";

const GAP = 4;
const LABEL_W = 30;
const MIN_CELL = 10;
const MAX_CELL = 24;

/** Width of an element, kept up to date on resize. */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
/** Thresholds (hours) for the 5 heat levels. */
const LEVELS = [0, 1, 3, 5, 8];

function level(ms: number) {
  const h = ms / 3_600_000;
  if (ms <= 0) return 0;
  return LEVELS.filter((l) => h >= l).length; // 1..5
}

/** Share of the colour per level: the more hours, the deeper. */
const DEPTH = [0, 0.24, 0.42, 0.6, 0.8, 1];

const Heatmap = memo(function Heatmap({ year, values, selected, onSelect }: { year: number; values: Map<string, number>; selected: string; onSelect: (d: string) => void }) {
  const { i18n } = useTranslation();
  const jan1 = new Date(year, 0, 1);
  const lead = (jan1.getDay() + 6) % 7; // Monday-first
  const days = Math.round((new Date(year + 1, 0, 1).getTime() - jan1.getTime()) / 86_400_000);
  const weeks = Math.ceil((lead + days) / 7);
  const today = dayKey(new Date());
  const cells = Array.from({ length: days }, (_, i) => {
    const d = new Date(year, 0, 1 + i);
    const idx = lead + i;
    return { key: dayKey(d), col: Math.floor(idx / 7), row: idx % 7, date: d };
  });
  const months = Array.from({ length: 12 }, (_, m) => {
    const first = new Date(year, m, 1);
    const idx = lead + Math.round((first.getTime() - jan1.getTime()) / 86_400_000);
    return { m, col: Math.floor(idx / 7), name: new Intl.DateTimeFormat(i18n.language, { month: "short" }).format(first) };
  });
  const wd = (i: number) => new Intl.DateTimeFormat(i18n.language, { weekday: "short" }).format(new Date(2024, 0, 1 + i));
  const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "long" });
  // Cells grow to fill the screen (scrolls horizontally only on very narrow windows).
  const [box, boxW] = useWidth<HTMLDivElement>();
  const CELL = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor((boxW - LABEL_W) / weeks - GAP)));
  const X0 = LABEL_W;
  const Y0 = 20;
  const w = weeks * (CELL + GAP);

  return (
    <div ref={box} className="scroll-area -m-1 overflow-x-auto p-1">
      <svg width={w + X0} height={7 * (CELL + GAP) + Y0} role="grid" aria-label={String(year)} className="block">
        {months.map((m) => (
          <text key={m.m} x={X0 + m.col * (CELL + GAP)} y={11} className="t-scale" fill="var(--ink-3)">
            {m.name}
          </text>
        ))}
        {[0, 2, 4].map((r) => (
          <text key={r} x={0} y={Y0 + r * (CELL + GAP) + CELL / 2 + 4} className="t-scale" fill="var(--ink-3)">
            {wd(r)}
          </text>
        ))}
        {cells.map((c) => {
          const ms = values.get(c.key) ?? 0;
          const future = c.key > today;
          const sel = c.key === selected;
          const l = future ? 0 : level(ms);
          const x = X0 + c.col * (CELL + GAP);
          const y = Y0 + c.row * (CELL + GAP);
          return (
            <rect
              key={c.key}
              data-day={future ? undefined : c.key}
              role="gridcell"
              aria-selected={sel}
              x={x}
              y={y}
              width={CELL}
              height={CELL}
              rx={CELL / 4}
              className={future ? "fill-none stroke-etch-soft" : `cursor-pointer hover:stroke-ink ${sel ? "stroke-ink" : ""} ${l ? "fill-liquid" : "fill-wall"}`}
              fillOpacity={l ? DEPTH[l] : undefined}
              strokeWidth={sel ? 2.5 : 1.5}
              onClick={() => !future && onSelect(c.key)}
            >
              <title>{`${fmt.format(c.date)} — ${ms ? formatDuration(ms) : "0"}`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
});

export default function Calendar() {
  const { t, i18n } = useTranslation();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [day, setDay] = useState(dayKey(now));
  const { data: years } = useYears();
  const { data: cal } = useCalendar(year);
  const { data: tl } = useTimeline(day);
  const dayRange = useMemo(() => ({ from: day, to: day }), [day]);
  const { data: rep } = useReport(dayRange);

  const values = useMemo(() => new Map((cal ?? []).map((p) => [p.day, p.ms])), [cal]);
  const total = (cal ?? []).reduce((a, p) => a + p.ms, 0);
  const active = (cal ?? []).filter((p) => p.ms > 0).length;
  const minYear = Math.min(...(years?.length ? years : [now.getFullYear()]));
  // current streak (days ≥ 30 min up to today)
  let streak = 0;
  for (let d = new Date(now); streak < 3660; d.setDate(d.getDate() - 1)) {
    if ((values.get(dayKey(d)) ?? 0) >= 30 * 60_000) streak++;
    else if (dayKey(d) !== dayKey(now)) break;
    if (d.getFullYear() !== year) break;
  }

  // the nearest day with records, to go to from an empty one
  const recorded = (cal ?? []).filter((p) => p.ms > 0);
  const nearest = recorded.filter((p) => p.day < day).at(-1) ?? recorded.find((p) => p.day > day);
  const before = !!recorded[0] && day < recorded[0].day && year === minYear;
  const long = (d: string) => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long" }).format(parseDay(d));
  const none = (
    <EmptyNote
      title={t(day === dayKey(now) ? "empty.period.today" : "empty.calendar.title")}
      text={day === dayKey(now) ? t("empty.calendar.today") : before ? t("empty.calendar.before", { date: long(recorded[0].day) }) : t("empty.calendar.none")}
    >
      {nearest && (
        <button onClick={() => setDay(nearest.day)} className="btn">
          {t("empty.calendar.go", { date: long(nearest.day) })}
        </button>
      )}
    </EmptyNote>
  );

  return (
    <div className="stack">
      <ScreenControls>
        <button onClick={() => setYear(year - 1)} disabled={year <= minYear} aria-label={t("reports.prev")} title={t("reports.prev")} className="icon-btn">
          <ChevronLeft size={19} />
        </button>
        <span className="t-num px-1 text-[19px]">{year}</span>
        <button onClick={() => setYear(year + 1)} disabled={year >= now.getFullYear()} aria-label={t("reports.next")} title={t("reports.next")} className="icon-btn">
          <ChevronRight size={19} />
        </button>
      </ScreenControls>

      <Hero
        title={t("nav.calendar")}
        subtitle={t("pages.calendar")}
        art="calendar"
        reading={cal ? <Reading value={total} format={formatDuration} /> : "—"}
        label={String(year)}
        note={
          <>
            <span className="font-semibold text-ink">{t("calendar.activeDays", { n: active })}</span>
            {year === now.getFullYear() && streak > 0 && <span>{t("calendar.streak", { count: streak })}</span>}
          </>
        }
      >
        <div>
          <Heatmap year={year} values={values} selected={day} onSelect={setDay} />
          <div className="t-note mt-3 flex items-center justify-end gap-2">
            {t("calendar.less")}
{DEPTH.map((d, i) => (
              <span key={i} aria-hidden className={`h-4 w-4 rounded-[4px] ${i ? "bg-liquid" : "bg-wall"}`} style={i ? { opacity: d } : undefined} />
            ))}
            {t("calendar.more")}
          </div>
        </div>
      </Hero>

      {cal && !recorded.length && (
        <>
          <PausedBanner />
          <section className="plate min-w-0 !p-0">
            <TrackingGuide see={[t("empty.calendar.see1"), t("empty.calendar.see2"), t("empty.calendar.see3")]} />
          </section>
        </>
      )}

      <section key={day} className="plate">
        <div className="mb-7 flex flex-wrap items-end gap-x-10 gap-y-4">
          <div>
            <h2 className="t-section first-letter:uppercase">{new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" }).format(parseDay(day))}</h2>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-5 text-ink-2">
              <span className="t-value text-ink">{rep && <Dur ms={rep.totalMs} />}</span>
              {tl && tl.afkMs > 0 && <span title={t("overview.afkHint")}>{t("calendar.afkTotal", { time: formatDuration(tl.afkMs) })}</span>}
            </div>
          </div>
          <ul className="ml-auto flex flex-wrap gap-x-6 gap-y-2">
            {rep?.topApps.slice(0, 4).map((a) => (
              <li key={a.id} title={a.name} className="t-num flex items-center gap-2.5 text-[17px]">
                <AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={24} /> 
                <span>
                  <Dur ms={a.ms} />
                </span>
              </li>
            ))}
          </ul>
        </div>
        {tl && <DayTimeline data={tl} none={none} />}
      </section>
    </div>
  );
}
