import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { AppWindow, Check, Gamepad2, Globe, Music2 } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { Cover } from "../components/Cover";
import { DayForm } from "../components/DayForm";
import { GoalBar } from "../components/GoalBar";
import { Split } from "../components/Split";
import { Leader, NoFigure } from "../components/Leader";
import { TrackingGuide } from "../components/EmptyScreens";
import { EmptyNote, PausedBanner } from "../components/EmptyState";
import { DataTable, MainCell, NameCell, RankCell, ShareCell } from "../components/DataTable";
import { Hero, LiveMark, Section } from "../components/Page";
import { ProductivityGauge } from "../components/ProductivityGauge";
import { Dur, Reading, type FactList } from "../components/Reading";
import { ChartHead, HourChart } from "../components/Chart";
import { useGoals, useOverview, useExtensionStatus, useProductivity, useSettings } from "../hooks/useData";
import { useUi } from "../store/ui";
import { dayKey, rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";
import type { Overview as OverviewData } from "../lib/api";

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
const EMPTY = Array<number>(24).fill(0);

function Delta({ data }: { data: OverviewData }) {
  const { t } = useTranslation();
  const diff = data.totalMs - data.yesterdayMs;
  if (Math.abs(diff) < 60_000) return <span>{t("overview.same")}</span>;
  return <span className="font-semibold text-ink">{t(diff > 0 ? "overview.more" : "overview.less", { v: formatDuration(Math.abs(diff)) })}</span>;
}

/** Facts of the day read off the chart: where it starts, where it peaks. */
function useDayFacts(data: OverviewData | undefined, extra: boolean): FactList {
  const { t } = useTranslation();
  if (!data) return [];
  const active = data.byHour.map((ms, h) => [ms, h] as const).filter(([ms]) => ms > 0);
  const shaped = data.totalMs > 0;
  const peak = data.byHour.indexOf(Math.max(...data.byHour));
  return [
    shaped && active.length > 0 && { label: t("facts.first"), value: hh(active[0][1]) },
    shaped && { label: t("facts.peak"), value: hh(peak) },
    shaped && { label: t("facts.active"), value: active.length },
    { label: t("overview.afk"), value: <Dur ms={data.afkMs} />, title: t("overview.afkHint") },
    extra && { label: t("overview.unlocks"), value: data.unlocks },
  ];
}

/** The first of its kind today, in one line across the screen. */
function Leaders({ data }: { data: OverviewData | undefined }) {
  const { t } = useTranslation();
  const app = data?.topApps[0];
  const { data: ext } = useExtensionStatus();
  const { data: settings } = useSettings();
  const { topGame: game, topSite: site, topTrack: track } = data ?? {};
  return (
    <dl className="plate grid gap-x-8 gap-y-6 min-[620px]:grid-cols-2 min-[1100px]:grid-cols-4">
      <Leader
        figure={app ? <AppIcon id={app.id} name={app.name} color={app.color} hasIcon={app.hasIcon} size={48} /> : <NoFigure icon={AppWindow} />}
        label={t("overview.topApp")}
        name={app?.name}
        note={app && formatDuration(app.ms)}
      />
      <Leader
        figure={game ? <AppIcon id={game.id} name={game.name} color="var(--liquid)" hasIcon={game.hasIcon} size={48} /> : <NoFigure icon={Gamepad2} />}
        label={t("overview.topGame")}
        name={game?.name}
        note={game ? formatDuration(game.ms) : t("empty.overview.game")}
      />
      <Leader
        figure={site ? <AppIcon id={0} name={site.name} color="var(--liquid)" size={48} /> : <NoFigure icon={Globe} />}
        label={t("overview.topSite")}
        name={site?.name}
        note={site ? formatDuration(site.ms) : ext && !ext.lastSeen && !ext.hasData ? (
            <Link to="/settings#extension" className="link">
              {t("empty.overview.connect")}
            </Link>
          ) : (
            t("empty.overview.site")
          )}
      />
      <Leader
        figure={track ? <Cover id={track.id} seed={track.title} hasCover={track.hasCover} size={48} radius={8} /> : <NoFigure icon={Music2} />}
        label={t("overview.trackOfDay")}
        name={track?.title}
        note={track ? `${track.artist || "—"}, ${t("music.playsN", { count: track.plays })}` : t(settings?.trackMusic === false ? "music.disabled" : "empty.overview.music")}
      />
    </dl>
  );
}

function TopApps({ data }: { data: OverviewData }) {
  const { t } = useTranslation();
  const max = data.topApps[0]?.ms ?? 0;
  return (
    <Section title={t("overview.topApps")} className="fill-y flex-1">
      {data.topApps.length === 0 ? (
        <EmptyNote className="flex-1" title={t("empty.overview.title")} text={t("empty.overview.text")} />
      ) : (
        <DataTable
          label={t("overview.topApps")}
          columns={[
            { label: "№", width: "20px" },
            { label: t("table.app"), width: "minmax(0,1.2fr)" },
            { label: t("table.share"), width: "minmax(0,1fr)" },
            { label: t("table.time"), width: "100px", right: true },
          ]}
          rows={data.topApps.map((a, i) => ({
            key: a.id,
            cells: [
              <RankCell n={i + 1} />,
              <NameCell
                to={`/apps/${a.id}`}
                icon={<AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={30} />}
                name={a.name}
                marks={a.id === data.liveAppId && <LiveMark />}
              />,
              <ShareCell ms={a.ms} max={max} total={data.totalMs} color={a.color} index={i} />,
              <MainCell>{formatDuration(a.ms)}</MainCell>,
            ],
          }))}
        />
      )}
    </Section>
  );
}

/** Today's goals and limits. */
function GoalsToday({ columns }: { columns: boolean }) {
  const { t } = useTranslation();
  const { data } = useGoals();
  const goals = (data ?? []).filter((g) => g.enabled && g.activeToday);
  if (!goals.length) return null;
  return (
    <Section
      title={t("goals.todayTitle")}
      aside={
        <Link to="/goals" className="link text-[14px]">
          {t("goals.all")}
        </Link>
      }
    >
      <ul className={`grid gap-x-12 gap-y-5 ${columns ? "min-[1000px]:grid-cols-2 min-[1000px]:[&>li:last-child:nth-child(odd)]:col-span-2" : ""}`}>
        {goals.map((g) => {
          const target = g.minutes * 60_000;
          const name = g.scope === "total" ? t("goals.scope.total") : g.scope === "category" ? t(`categories.${g.targetKey ?? "other"}`) : (g.targetName ?? "?");
          return (
            <li key={g.id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-4">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-semibold">{name}</span>
                  <span className="shrink-0 text-[13px] text-ink-3">{t(`goals.kind.${g.kind}`)}</span>
                  {g.kind === "goal" && g.todayMs >= target && <Check size={16} strokeWidth={2.4} className="shrink-0 text-liquid-ink" />}
                </span>
                <span className="t-num shrink-0 text-[15px] text-ink-2">
                  <span className={g.kind === "limit" && g.todayMs > target ? "text-over" : "text-ink"}>{formatDuration(g.todayMs)}</span> / {formatDuration(target)}
                </span>
              </div>
              <GoalBar g={g} />
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

export default function Overview() {
  const { t, i18n } = useTranslation();
  const { data } = useOverview();
  const settings = useSettings();
  const accent = useUi((s) => s.accent);
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const todayKey = dayKey(new Date());
  const today = useMemo(() => rangeFor("today"), [todayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: prod } = useProductivity(today);
  const catTotal = data?.categories.reduce((s, c) => s + c.ms, 0) || 1;

  // the list is a little shorter than its neighbour: the goals stand under it, not below the whole block
  const few = !!data && data.topApps.length > 4 && data.topApps.length < 7;
  // only some rows: the two lists stand side by side, the rest goes below them in full width
  const short = !!data && data.topApps.length > 0 && data.topApps.length <= 4 && data.categories.length > 0;
  // nothing yesterday either: the tracker has just been installed or was off
  const first = !!data && !data.topApps.length && data.yesterdayByHour.every((ms) => !ms);
  const facts = useDayFacts(data, !!settings.data?.extraStats);

  return (
    <div className="stack">
      <PausedBanner />
      <Hero
        title={t("overview.title")}
        subtitle={date}
        art="overview"
        figure={<DayForm key={accent} hours={data?.byHour ?? EMPTY} className="absolute inset-y-0 right-0 h-full w-[62%]" />}
        label={t("overview.screenTime")}
        reading={data ? <Reading value={data.totalMs} format={formatDuration} /> : "—"}
        note={data ? <Delta data={data} /> : <span>{t("overview.noData")}</span>}
        facts={data && facts}
      >
        {!first && (
          <>
            <ChartHead title={t("overview.byHour")} hint={t("chart.perHour")}>
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-[4px] bg-liquid" /> {t("overview.today")}
              </span>
              <span className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-[4px] border-t-2 border-ink-3 bg-ink-3/25" /> {t("overview.yesterday")}
              </span>
            </ChartHead>
            <HourChart label={t("overview.byHour")} hours={data?.byHour ?? EMPTY} yesterday={data?.yesterdayByHour ?? EMPTY} current={new Date().getHours()} />
          </>
        )}
      </Hero>

      {first && (
        <section className="plate min-w-0 !p-0">
          <TrackingGuide see={[t("empty.overview.see1"), t("empty.overview.see2"), t("empty.overview.see3")]} />
        </section>
      )}

      <Leaders data={data} />

      <div className={`grid grid-cols-1 gap-[var(--section-gap)] ${first ? "" : "min-[1000px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"}`}>
        <div className={`stack ${first ? "empty:hidden" : ""}`}>
          {first ? null : data ? <TopApps data={data} /> : <p className="plate text-ink-2">{t("overview.noData")}</p>}
          {few && <GoalsToday columns={false} />}
        </div>
        <div className="stack">
          {data && data.categories.length > 0 && (
            <Section title={t("overview.categories")} className="fill-y flex-1">
              <Split
                items={data.categories.map((c) => ({ key: c.key, color: c.color, ms: c.ms, label: t(`categories.${c.key}`, { defaultValue: c.key }), value: `${c.ms > 0 && c.ms / catTotal < 0.01 ? "<1" : Math.round((c.ms / catTotal) * 100)}%` }))}
              />
            </Section>
          )}
          {!short && <ProductivityGauge data={prod} />}
        </div>
      </div>
      {short && <ProductivityGauge data={prod} />}
      {!few && <GoalsToday columns />}
    </div>
  );
}
