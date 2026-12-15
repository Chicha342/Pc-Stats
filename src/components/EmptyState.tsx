import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Check, Pause, Play } from "lucide-react";
import { useSettings, useUpdateSettings } from "../hooks/useData";
import { PERIODS, parseDay, rangeFor, type Period } from "../lib/period";
import { useUi } from "../store/ui";
import type { DayPoint } from "../lib/api";
import { DayChart } from "./Chart";
import { Figure, FIGURE_PLACE } from "./Figure";
import type { Art } from "./Page";
import { Dur, Facts, type FactList } from "./Reading";

/** Nothing is counted on pause, so this stands first wherever data is missing. */
export function PausedBanner() {
  const { t } = useTranslation();
  const settings = useSettings();
  const update = useUpdateSettings();
  if (!settings.data?.paused) return null;
  return (
    <div role="status" className="plate flex flex-wrap items-center gap-4">
      <Pause size={22} strokeWidth={2} className="text-near" />
      <span className="text-[17px] font-semibold">{t("overview.paused")}</span>
      <button onClick={() => update.mutate({ ...settings.data!, paused: false })} className="btn btn-liquid">
        <Play size={15} strokeWidth={2.2} /> {t("overview.resume")}
      </button>
    </div>
  );
}

export interface Step {
  title: string;
  text: string;
  /** Already satisfied: a tick instead of the number. */
  done?: boolean;
  action?: React.ReactNode;
}

type GhostKind = "list" | "covers" | "goals";

const BARS = [34, 52, 28, 64, 46, 80, 58, 38, 70, 92, 60, 44, 74, 50];

/** Outline of the screen to come: shapes only, no invented numbers. */
function Ghost({ kind }: { kind: GhostKind }) {
  const line = "rounded-[4px] bg-etch-soft";
  if (kind === "goals")
    return (
      <div aria-hidden className="flex flex-1 flex-col justify-end gap-6">
        {[72, 44, 88].map((w, i) => (
          <div key={w}>
            <div className="flex items-center justify-between">
              <span className={`h-3 ${line}`} style={{ width: 70 + i * 22 }} />
              <span className={`h-3 w-12 ${line}`} />
            </div>
            <div className="mt-3 h-2.5 rounded-[4px] bg-wall">
              <div className="h-full rounded-[4px] bg-liquid/30" style={{ width: `${w}%` }} />
            </div>
          </div>
        ))}
      </div>
    );
  return (
    <div aria-hidden className="flex flex-1 flex-col justify-end gap-6">
      <div className="flex min-h-24 flex-1 items-end gap-1.5 border-b border-etch">
        {BARS.map((h, i) => (
          <span key={i} className="flex-1 rounded-t-[4px] bg-liquid/25" style={{ height: `${h}%` }} />
        ))}
      </div>
      <div className="flex flex-col gap-3.5">
        {[92, 61, 37].map((w, i) => (
          <div key={w} className="flex items-center gap-3">
            <span className={`h-8 w-8 shrink-0 bg-etch-soft ${kind === "covers" ? "rounded-full" : "rounded-[9px]"}`} />
            <span className={`h-3 shrink-0 ${line}`} style={{ width: 92 - i * 16 }} />
            <span className="ml-auto h-2.5 w-1/2 rounded-[4px] bg-wall">
              <span className="block h-full rounded-[4px] bg-liquid/30" style={{ width: `${w}%` }} />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** How data gets here, step by step, and what it will look like. */
export function Guide({ steps, see, ghost = "list", foot, title }: { title?: string; steps: Step[]; see: string[]; ghost?: GhostKind; foot?: string }) {
  const { t } = useTranslation();
  const { data: settings } = useSettings();
  const demo = settings?.demoMode === false;
  return (
    <div className="grid grid-cols-1 min-[1000px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="p-[26px]">
        <h3 className="t-section">{title ?? t("empty.how")}</h3>
        <ol className="mt-5 flex flex-col gap-6">
          {steps.map((s, i) => (
            <li key={s.title} className="flex gap-4">
              <span className={`t-num grid h-9 w-9 shrink-0 place-items-center rounded-[11px] text-[17px] ${s.done ? "bg-liquid text-on-liquid" : "bg-wall text-ink"}`}>
                {s.done ? <Check size={18} strokeWidth={2.6} aria-label={t("empty.done")} /> : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-[16px] font-semibold">{s.title}</div>
                <p className="mt-1 max-w-[60ch] text-[14px] text-ink-2">{s.text}</p>
                {s.action && <div className="mt-3 flex flex-wrap gap-2">{s.action}</div>}
              </div>
            </li>
          ))}
        </ol>
        {(foot || demo) && (
          <div className="mt-7 flex flex-col gap-1.5 border-t border-etch-soft pt-4">
            {foot && <p className="t-note max-w-[70ch]">{foot}</p>}
            {demo && (
              <p className="t-note">
                {t("empty.demo")}{" "}
                <Link to="/settings#demo" className="link">
                  {t("empty.demoLink")}
                </Link>
              </p>
            )}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-7 border-etch-soft p-[26px] max-[999px]:border-t min-[1000px]:border-l">
        <div>
          <h3 className="t-section">{t("empty.see")}</h3>
          <ul className="mt-4 flex flex-col gap-2 text-[14px] text-ink-2">
            {see.map((s) => (
              <li key={s} className="flex gap-3">
                <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-[2px] bg-liquid" />
                {s}
              </li>
            ))}
          </ul>
        </div>
        <Ghost kind={ghost} />
      </div>
    </div>
  );
}

/** A whole screen without data: what is missing on the relief of the section, below it the body. */
export function EmptyState({ art, title, text, actions, children }: { art: Art; title: string; text: React.ReactNode; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <>
      <PausedBanner />
      <section className="plate min-w-0 !p-0">
        <div className="banner dark" style={{ backgroundImage: `var(--art-${art})` }}>
          {art !== "overview" && <Figure name={art} className={FIGURE_PLACE} />}
          <div className="relative mt-auto max-w-[min(560px,56%)]">
            <h2 className="t-name">{title}</h2>
            <p className="mt-2.5 text-[15px] text-ink-2">{text}</p>
            {actions && <div className="mt-5 flex flex-wrap gap-2.5">{actions}</div>}
          </div>
        </div>
        {children}
      </section>
    </>
  );
}

/** A small empty block inside a screen: what is missing, why, and the way out. */
export function EmptyNote({ title, text, className = "", children }: { title: string; className?: string; text?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className={`rounded-[16px] bg-wall px-5 py-5 ${className}`}>
      <p className="text-[16px] font-semibold">{title}</p>
      {text && <p className="mt-1 max-w-[68ch] text-[14px] text-ink-2">{text}</p>}
      {children && <div className="mt-4 flex flex-wrap items-center gap-2.5 empty:hidden">{children}</div>}
    </div>
  );
}

/** The shortest period that reaches the day. */
const reaching = (day: string): Period => PERIODS.find((p) => rangeFor(p).from <= day) ?? "year";

/** Widens the shared period, if there is anything wider. */
export function WiderPeriod({ to = "year", primary }: { to?: Period; primary?: boolean }) {
  const { t } = useTranslation();
  const period = useUi((s) => s.period);
  const setPeriod = useUi((s) => s.setPeriod);
  if (PERIODS.indexOf(to) <= PERIODS.indexOf(period)) return null;
  return (
    <button onClick={() => setPeriod(to)} className={`btn ${primary ? "btn-liquid" : ""}`}>
      {t(`empty.show.${to}`)}
    </button>
  );
}

/**
 * A screen of the shared period. When the year has data, only the period is empty: show where the
 * data is. Otherwise explain how to get the first of it (`guide`).
 */
export function PeriodEmpty({
  art,
  title,
  text,
  actions,
  year,
  facts,
  guide,
}: {
  art: Art;
  title: string;
  text: React.ReactNode;
  actions?: React.ReactNode;
  /** The same summary for the last 365 days. */
  year: { totalMs: number; daily: DayPoint[] } | undefined;
  facts?: FactList;
  guide: React.ReactNode;
}) {
  const { t, i18n } = useTranslation();
  const period = useUi((s) => s.period);
  if (!year) return null;
  const last = year.daily.filter((d) => d.ms > 0).at(-1);
  if (!last || period === "year")
    return (
      <EmptyState art={art} title={title} text={text} actions={actions}>
        {guide}
      </EmptyState>
    );
  const near = reaching(last.day);
  const date = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(parseDay(last.day));
  return (
    <EmptyState
      art={art}
      title={t(`empty.period.${period}`)}
      text={t("empty.elsewhere", { date })}
      actions={
        <>
          <WiderPeriod to={near} primary />
          {near !== "year" && <WiderPeriod />}
        </>
      }
    >
      <Facts strip items={[{ label: t("empty.yearTotal"), value: <Dur ms={year.totalMs} /> }, ...(facts ?? [])]} />
      <div className="px-6 pt-5 pb-4">
        <p className="t-chart">{t("empty.yearChart")}</p>
        <DayChart label={t("empty.yearChart")} data={year.daily} />
      </div>
    </EmptyState>
  );
}
