import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { ChevronLeft, ChevronRight, Coffee, Flame } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { DayTimeline } from "../components/DayTimeline";
import { AppIcon } from "../components/AppIcon";
import { useCalendar, useReport, useTimeline, useYears } from "../../hooks/useData";
import { dayKey, parseDay } from "../../lib/period";
import { formatDuration } from "../../lib/format";
import { isTauri } from "../../lib/tauri";

const GAP = 3;
const LABEL_W = 30;
const MIN_CELL = 10;
const MAX_CELL = 22;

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

const SHADE = ["var(--control-bg)", "color-mix(in oklab, var(--accent) 25%, transparent)", "color-mix(in oklab, var(--accent) 45%, transparent)", "color-mix(in oklab, var(--accent) 70%, transparent)", "var(--accent)", "color-mix(in oklab, var(--accent) 80%, #ff4d94)"];

function Heatmap({ year, values, selected, onSelect }: { year: number; values: Map<string, number>; selected: string; onSelect: (d: string) => void }) {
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
  // Cells grow to fill the card (scrolls horizontally only on very narrow windows).
  const [box, boxW] = useWidth<HTMLDivElement>();
  const CELL = Math.max(MIN_CELL, Math.min(MAX_CELL, Math.floor((boxW - LABEL_W) / weeks - GAP)));
  const X0 = LABEL_W;
  const Y0 = 20;
  const w = weeks * (CELL + GAP);

  return (
    <div ref={box} className="scroll-area overflow-x-auto pb-1">
      <svg width={w + X0} height={7 * (CELL + GAP) + Y0} role="grid" aria-label={String(year)} className="block">
        {months.map((m) => (
          <text key={m.m} x={X0 + m.col * (CELL + GAP)} y={11} fontSize={11} fill="var(--text-3)">
            {m.name}
          </text>
        ))}
        {[0, 2, 4].map((r) => (
          <text key={r} x={0} y={Y0 + r * (CELL + GAP) + CELL / 2 + 4} fontSize={11} fill="var(--text-3)">
            {wd(r)}
          </text>
        ))}
        {cells.map((c) => {
          const ms = values.get(c.key) ?? 0;
          const future = c.key > today;
          const sel = c.key === selected;
          return (
            <rect
              key={c.key}
              x={X0 + c.col * (CELL + GAP)}
              y={Y0 + c.row * (CELL + GAP)}
              width={CELL}
              height={CELL}
              rx={Math.round(CELL / 4)}
              fill={future ? "transparent" : SHADE[level(ms)]}
              stroke={sel ? "var(--text-1)" : future ? "var(--hairline)" : "transparent"}
              strokeWidth={sel ? 2 : 1}
              className={future ? "" : "cursor-pointer transition-opacity hover:opacity-75"}
              onClick={() => !future && onSelect(c.key)}
            >
              <title>{`${fmt.format(c.date)} — ${ms ? formatDuration(ms) : "0"}`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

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

  return (
    <>
      <PageHeader title={t("nav.calendar")} subtitle={t("pages.calendar")} />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}

      <GlassPanel className="p-5">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <button
            onClick={() => setYear(year - 1)}
            disabled={year <= minYear}
            aria-label={t("reports.prev")}
            className="grid h-8 w-8 place-items-center rounded-full bg-[var(--control-bg)] ring-1 ring-[var(--hairline)] disabled:opacity-35"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="text-[20px] font-bold tracking-[-0.02em] tabular-nums">{year}</div>
          <button
            onClick={() => setYear(year + 1)}
            disabled={year >= now.getFullYear()}
            aria-label={t("reports.next")}
            className="grid h-8 w-8 place-items-center rounded-full bg-[var(--control-bg)] ring-1 ring-[var(--hairline)] disabled:opacity-35"
          >
            <ChevronRight size={16} />
          </button>
          <div className="ml-2 text-[14px] text-[var(--text-2)]">
            {formatDuration(total)} · {t("calendar.activeDays", { n: active })}
          </div>
          {year === now.getFullYear() && streak > 0 && (
            <div className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-[#ff7a45]/15 px-3 py-1 text-[13px] font-semibold text-[#c2410c] dark:text-[#ffb08a]">
              <Flame size={14} /> {t("calendar.streak", { count: streak })}
            </div>
          )}
        </div>
        <Heatmap year={year} values={values} selected={day} onSelect={setDay} />
        <div className="mt-2 flex items-center justify-end gap-1.5 text-[12px] text-[var(--text-3)]">
          {t("calendar.less")}
          {SHADE.map((c, i) => (
            <span key={i} className="h-3 w-3 rounded-[3px]" style={{ background: c }} />
          ))}
          {t("calendar.more")}
        </div>
      </GlassPanel>

      <motion.div key={day} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 28 }}>
        <GlassPanel className="mt-4 p-5">
          <div className="mb-4 flex flex-wrap items-baseline gap-x-4 gap-y-1">
            <div className="text-[18px] font-semibold tracking-[-0.01em] capitalize">
              {new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" }).format(parseDay(day))}
            </div>
            <div className="text-[15px] text-[var(--text-2)]">{rep ? formatDuration(rep.totalMs) : ""}</div>
            {tl && tl.afkMs > 0 && (
              <div className="flex items-center gap-1.5 text-[14px] text-[var(--text-3)]" title={t("overview.afkHint")}>
                <Coffee size={14} /> {t("calendar.afkTotal", { time: formatDuration(tl.afkMs) })}
              </div>
            )}
            <div className="ml-auto flex items-center gap-3">
              {rep?.topApps.slice(0, 4).map((a) => (
                <span key={a.id} className="flex items-center gap-1.5 text-[13px] text-[var(--text-2)]">
                  <AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={20} /> {formatDuration(a.ms)}
                </span>
              ))}
            </div>
          </div>
          {tl && <DayTimeline data={tl} />}
        </GlassPanel>
      </motion.div>
    </>
  );
}
