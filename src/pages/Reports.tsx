import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Gamepad2, Globe, Music2 } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { Cover } from "../components/Cover";
import { ScreenControls } from "../components/Shell";
import { Split } from "../components/Split";
import { Leader, NoFigure } from "../components/Leader";
import { TrackingGuide } from "../components/EmptyScreens";
import { EmptyState } from "../components/EmptyState";
import { CategoryCell, DataTable, MainCell, NameCell, RankCell, ShareCell } from "../components/DataTable";
import { Hero, Section } from "../components/Page";
import { Dur, Reading } from "../components/Reading";
import { Segmented } from "../components/Segmented";
import { BarChart, ChartHead, DayChart, HourChart } from "../components/Chart";
import { useReport } from "../hooks/useData";
import { reportLabel, reportRange, type ReportKind } from "../lib/reportPeriod";
import { formatDuration } from "../lib/format";
import { parseDay, rangeFor } from "../lib/period";
import type { Report } from "../lib/api";

const EMPTY = new Array<number>(24).fill(0);
const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

function WeekdayChart({ values, label }: { values: number[]; label: string }) {
  const { i18n } = useTranslation();
  const data = useMemo(() => {
    const name = (i: number, weekday: "short" | "long") => new Intl.DateTimeFormat(i18n.language, { weekday }).format(new Date(2024, 0, 1 + i));
    return values.map((ms, i) => ({ key: i, ms, tick: name(i, "short"), title: name(i, "long") }));
  }, [values, i18n.language]);
  return <BarChart data={data} label={label} height={200} fill />;
}

/** One line of the highlights: what on the left, how much and the detail on the right. */
function Highlight({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="flex flex-1 items-center justify-between gap-x-6 border-b border-etch-soft py-3 last:border-0">
      <dt className="max-w-[45%] text-[14px] text-ink-2">{label}</dt>
      <dd className="min-w-0 text-right">
        <div className="t-value truncate">{value}</div>
        {hint && <div className="t-note truncate">{hint}</div>}
      </dd>
    </div>
  );
}

/** Where the rest of the time went: the first game, site and track with the totals of their kind. */
function Leaders({ r }: { r: Report | undefined }) {
  const { t } = useTranslation();
  const { topGame: game, topSite: site, topTrack: track } = r ?? {};
  return (
    <dl className="plate flex flex-col justify-between gap-5 *:flex-1 *:not-last:border-b *:not-last:border-etch-soft *:not-last:pb-5">
      <Leader
        figure={game ? <AppIcon id={game.id} name={game.name} color="var(--liquid)" hasIcon={game.hasIcon} size={56} /> : <NoFigure icon={Gamepad2} />}
        label={t("reports.games")}
        name={game?.name}
        note={r && r.gamesMs > 0 ? t("games.sessionsN", { count: r.gamePlays }) : t("empty.reports.noGames")}
        value={r && r.gamesMs > 0 && <Dur ms={r.gamesMs} />}
      />
      <Leader
        figure={site ? <AppIcon id={site.id} name={site.name} color={site.color} size={56} /> : <NoFigure icon={Globe} />}
        label={t("reports.sites")}
        name={site?.name}
        note={r && r.sitesMs > 0 ? undefined : t("empty.reports.noSites")}
        value={r && r.sitesMs > 0 && <Dur ms={r.sitesMs} />}
      />
      <Leader
        figure={track ? <Cover id={track.id} seed={track.title} hasCover={track.hasCover} size={56} radius={9} /> : <NoFigure icon={Music2} />}
        label={t("reports.music")}
        name={track ? `${track.title}${track.artist ? ` — ${track.artist}` : ""}` : undefined}
        note={r && r.musicMs > 0 ? t("music.playsN", { count: r.musicPlays }) : t("empty.reports.noMusic")}
        value={r && r.musicMs > 0 && <Dur ms={r.musicMs} />}
      />
    </dl>
  );
}

/** Nothing in the whole period: for the running one how it fills, for a past one where the data is. */
function ReportEmpty({ kind, past, from, label, onNow, onYear }: { kind: ReportKind; past: boolean; from: Date; label: string; onNow: () => void; onYear: () => void }) {
  const { t } = useTranslation();
  const y = from.getFullYear();
  const { data: year } = useReport(useMemo(() => ({ from: `${y}-01-01`, to: `${y}-12-31` }), [y]));
  const { data: recent } = useReport(useMemo(() => rangeFor("year"), []));
  if (!year || !recent) return null;
  const inYear = year.totalMs > 0;
  // a past year without records: show the last 365 days instead
  const shown = inYear ? year : recent;
  const chart = inYear ? t("empty.reports.yearIn", { year: y }) : t("empty.yearChart");
  return (
    <EmptyState
      art="reports"
      title={t("empty.reports.title")}
      text={
        <>
          <span className="block font-semibold text-ink first-letter:uppercase">{label}</span>
          {t(past ? "empty.reports.before" : "empty.reports.now")}
        </>
      }
      actions={
        (past || (inYear && kind !== "year")) && (
          <>
            {past && (
              <button onClick={onNow} className="btn btn-liquid">
                {t("reports.current")}
              </button>
            )}
            {inYear && kind !== "year" && y === new Date().getFullYear() && (
              <button onClick={onYear} className="btn">
                {t("empty.reports.year")}
              </button>
            )}
          </>
        )
      }
    >
      {shown.totalMs > 0 ? (
        <div className="px-6 pt-5 pb-4">
          <DayChart label={chart} data={shown.daily} />
        </div>
      ) : (
        <TrackingGuide see={[t("empty.reports.see1"), t("empty.reports.see2"), t("empty.reports.see3")]} />
      )}
    </EmptyState>
  );
}

export default function Reports() {
  const { t, i18n } = useTranslation();
  const [kind, setKind] = useState<ReportKind>("week");
  const [offset, setOffset] = useState(0);
  const { range, from, to } = useMemo(() => reportRange(kind, offset), [kind, offset]);
  const { data: r } = useReport(range);
  const fmtDay = (k: string) => new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "long" }).format(parseDay(k));

  const diff = r && r.prevTotalMs > 0 ? (r.totalMs - r.prevTotalMs) / r.prevTotalMs : null;
  const avg = r && r.activeDays > 0 ? r.totalMs / r.activeDays : 0;
  const monthName = (k: string) => {
    const [y, m] = k.split("-").map(Number);
    return new Intl.DateTimeFormat(i18n.language, { month: "long" }).format(new Date(y, m - 1, 1));
  };
  const days = !!r && r.days > 1;
  const weekdays = !!r && r.days >= 14;
  const chart = days ? t("reports.byDay") : t("reports.byHour");
  const max = r?.topApps[0]?.ms ?? 0;

  const controls = (
      <ScreenControls>
        <Segmented<ReportKind>
          label={t("reports.kind")}
          value={kind}
          onChange={(k) => {
            setKind(k);
            setOffset(0);
          }}
          options={(["day", "week", "month", "year"] as const).map((k) => ({ value: k, label: t(`reports.${k}`) }))}
        />
        <button onClick={() => setOffset(offset - 1)} aria-label={t("reports.prev")} title={t("reports.prev")} className="icon-btn">
          <ChevronLeft size={19} />
        </button>
        <button onClick={() => setOffset(offset + 1)} disabled={offset >= 0} aria-label={t("reports.next")} title={t("reports.next")} className="icon-btn">
          <ChevronRight size={19} />
        </button>
      </ScreenControls>
  );
  if (r && r.totalMs === 0 && r.gamesMs === 0 && r.sitesMs === 0 && r.musicMs === 0) {
    return (
      <div className="stack">
        {controls}
        <Hero title={t("nav.reports")} subtitle={t("pages.reports")} />
        <ReportEmpty kind={kind} past={offset !== 0} from={from} label={reportLabel(kind, from, to, i18n.language)} onNow={() => setOffset(0)} onYear={() => {
            setKind("year");
            setOffset(0);
          }} />
      </div>
    );
  }

  return (
    <div className="stack">
      {controls}

      <Hero
        title={t("nav.reports")}
        subtitle={t("pages.reports")}
        art="reports"
        lead={
          <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2">
            <p className="t-section first-letter:uppercase">{reportLabel(kind, from, to, i18n.language)}</p>
            {offset !== 0 && (
              <button onClick={() => setOffset(0)} className="link text-[15px]">
                {t("reports.current")}
              </button>
            )}
            {kind === "year" && r && r.totalMs > 0 && (
              <Link to={`/wrapped/${from.getFullYear()}`} className="btn btn-liquid ml-auto">
                {t("reports.wrapped", { year: from.getFullYear() })}
              </Link>
            )}
          </div>
        }
        reading={r ? <Reading value={r.totalMs} format={formatDuration} /> : "—"}
        label={t("reports.screenTime")}
        note={diff !== null && <span className="font-semibold text-ink">{t(diff >= 0 ? "reports.more" : "reports.less", { p: Math.abs(Math.round(diff * 100)) })}</span>}
        facts={[
              { label: t("reports.avg"), value: r ? <Dur ms={avg} /> : "—", hint: r ? t("reports.activeDays", { a: r.activeDays, d: r.days }) : "" },
              { label: t("reports.apps"), value: r?.distinctApps ?? "—", hint: r?.topApps[0] ? t("reports.mostlyIn", { name: r.topApps[0].name }) : "" },
            ]}
      >
        <div>
          {days ? <DayChart label={chart} data={r.daily} /> : (
            <>
              <ChartHead title={chart} hint={t("chart.perHour")} />
              <HourChart label={chart} hours={r?.byHour ?? EMPTY} />
            </>
          )}
        </div>
      </Hero>

      <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-2">
        <dl className="plate flex flex-col !py-3">
          <Highlight label={t("reports.busiestDay")} value={r?.busiestDay ? fmtDay(r.busiestDay.day) : "—"} hint={r?.busiestDay ? formatDuration(r.busiestDay.ms) : undefined} />
          <Highlight label={t("reports.longestSession")} value={r?.longestSession ? <Dur ms={r.longestSession.ms} /> : "—"} hint={r?.longestSession?.app.name} />
          <Highlight
            label={t("reports.peakHour")}
            value={r?.peakHour != null ? `${hh(r.peakHour)}–${hh((r.peakHour + 1) % 24)}` : "—"}
            hint={r && r.nightMs > 0 ? t("reports.night", { v: formatDuration(r.nightMs) }) : undefined}
          />
          <Highlight label={t("reports.streak")} value={r ? t("reports.daysN", { count: r.longestStreak }) : "—"} hint={t("reports.streakHint")} />
          <Highlight label={t("overview.unlocks")} value={r?.unlocks ?? "—"} hint={r?.topMonth ? t("reports.topMonth", { m: monthName(r.topMonth[0]) }) : undefined} />
        </dl>
        {days && (
          <Section title={weekdays ? t("reports.byWeekday") : t("reports.byHour")} hint={t(weekdays ? "chart.weekday" : "chart.hourSum")} className="fill-y">
            {weekdays ? <WeekdayChart label={t("reports.byWeekday")} values={r.byWeekday} /> : <HourChart label={t("reports.byHour")} hours={r.byHour} height={200} fill />}
          </Section>
        )}
        {!days && r && <Categories report={r} />}
      </div>

      <Section title={t("reports.topApps")}>
        <DataTable
          label={t("reports.topApps")}
          columns={[
            { label: "№", width: "24px" },
            { label: t("table.app"), width: "minmax(0,1.2fr)" },
            { label: t("table.category"), width: "130px", wide: true },
            { label: t("table.share"), width: "minmax(0,1fr)" },
            { label: t("table.time"), width: "108px", right: true },
          ]}
          rows={(r?.topApps ?? []).map((a, i) => ({
            key: a.id,
            cells: [
              <RankCell n={i + 1} />,
              <NameCell to={`/apps/${a.id}`} icon={<AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={32} />} name={a.name} />,
              <CategoryCell color={a.color}>{t(`categories.${a.category ?? "other"}`, { defaultValue: a.category ?? "" })}</CategoryCell>,
              <ShareCell ms={a.ms} max={max} total={r?.totalMs ?? 0} color={a.color} index={i} />,
              <MainCell>{formatDuration(a.ms)}</MainCell>,
            ],
          }))}
        />
      </Section>

      <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-2">
        {days && <Categories report={r} />}
        <Leaders r={r} />
      </div>
    </div>
  );
}

function Categories({ report }: { report: { categories: { key: string; color: string; ms: number }[] } }) {
  const { t } = useTranslation();
  return (
    <Section title={t("overview.categories")} className="fill-y">
      <Split items={report.categories.map((c) => ({ key: c.key, color: c.color, ms: c.ms, label: t(`categories.${c.key}`), value: <Dur ms={c.ms} /> }))} />
    </Section>
  );
}
