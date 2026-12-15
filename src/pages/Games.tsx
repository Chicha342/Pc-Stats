import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Trophy } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { DataTable, MainCell, NameCell, NumCell, RankCell, ShareCell } from "../components/DataTable";
import { GamesEmpty } from "../components/EmptyScreens";
import { Hero, LiveMark, Section } from "../components/Page";
import { PeriodPicker } from "../components/PeriodPicker";
import { Dur, Facts, Reading } from "../components/Reading";
import { DayChart } from "../components/Chart";
import { useGames } from "../hooks/useData";
import { useUi } from "../store/ui";
import { rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";
import type { GameRow, GamesSummary } from "../lib/api";

const icon = (g: { id: number; name: string; hasIcon: boolean }, size: number) => <AppIcon id={g.id} name={g.name} color="var(--liquid)" hasIcon={g.hasIcon} size={size} />;

/** The favourite game of the period, set large. */
function Favourite({ g, data }: { g: GameRow; data: GamesSummary }) {
  const { t } = useTranslation();
  const share = data.totalMs ? g.ms / data.totalMs : 0;
  return (
    <Section title={t("games.favourite")}>
      <div className="flex flex-wrap items-center justify-between gap-x-14 gap-y-7">
      <Link to={`/apps/${g.id}`} className="group flex min-w-0 items-center gap-5">
        {icon(g, 72)}
        <span className="min-w-0">
          <span className="t-name block truncate group-hover:text-liquid-ink">{g.name}</span>
          <span className="mt-1 flex flex-wrap items-baseline gap-x-3 text-[15px] text-ink-2">
            <span className="t-num text-[17px] text-ink">
              <Reading value={g.ms} format={formatDuration} />
            </span>
            {t("games.ofGaming", { p: Math.round(share * 100) })}
          </span>
        </span>
      </Link>
      <Facts
        className="gap-x-14"
        items={[
          { label: t("games.plays"), value: g.plays },
          { label: t("detail.longest"), value: <Dur ms={g.longestMs} /> },
          { label: t("detail.daysActive"), value: g.daysActive },
        ]}
      />
      </div>
    </Section>
  );
}

/** Games marked "Прошёл": how many, when, and in how many hours. */
function Completed({ data }: { data: GamesSummary }) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" });
  const avg = data.completed.reduce((s, g) => s + g.playMs, 0) / data.completed.length;
  return (
    <Section
      title={t("games.completedTitle")}
      hint={[t("games.completedTotal", { count: data.completed.length }), t("games.completedInPeriod", { n: data.completedInRange }), avg > 0 && `${t("games.completedAvg").toLowerCase()} ${formatDuration(avg)}`].filter(Boolean).join(", ")}
    >
      <DataTable
        label={t("games.completedTitle")}
        columns={[
          { label: t("table.game"), width: "minmax(0,1fr)" },
          { label: t("table.completed"), width: "170px", right: true },
          { label: t("table.toBeat"), width: "150px", right: true },
        ]}
        rows={data.completed.map((g) => ({
          key: g.id,
          cells: [
            <NameCell to={`/apps/${g.id}`} icon={icon(g, 32)} name={g.name} />,
            <NumCell>{fmt.format(g.completedAt)}</NumCell>,
            <MainCell>{g.playMs > 0 ? formatDuration(g.playMs) : "—"}</MainCell>,
          ],
        }))}
      />
    </Section>
  );
}

function GameTable({ data }: { data: GamesSummary }) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" });
  const max = data.games[0].ms;
  return (
    <Section title={t("games.all")}>
      <DataTable
        label={t("games.all")}
        columns={[
          { label: "№", width: "24px" },
          { label: t("table.game"), width: "minmax(0,1.3fr)" },
          { label: t("table.share"), width: "minmax(0,1fr)" },
          { label: t("table.sessions"), width: "76px", right: true, wide: true },
          { label: t("table.longest"), width: "112px", right: true, wide: true },
          { label: t("table.last"), width: "116px", right: true, wide: true },
          { label: t("table.time"), width: "108px", right: true },
        ]}
        rows={data.games.map((g, i) => ({
          key: g.id,
          cells: [
            <RankCell n={i + 1} />,
            <NameCell
              to={`/apps/${g.id}`}
              icon={icon(g, 36)}
              name={g.name}
              note={g.source && t(`games.source.${g.source}`, { defaultValue: g.source })}
              marks={
                <>
                  {g.completedAt !== null && (
                    <span title={t("games.completedBadge")} className="inline-flex shrink-0 items-center gap-1 text-[12px] font-semibold text-liquid-ink">
                      <Trophy size={13} strokeWidth={2.2} /> {t("games.completedBadge")}
                    </span>
                  )}
                  {g.id === data.liveGameId && <LiveMark />}
                </>
              }
            />,
            <ShareCell ms={g.ms} max={max} total={data.totalMs} index={i} />,
            <NumCell>{g.plays}</NumCell>,
            <NumCell>{formatDuration(g.longestMs)}</NumCell>,
            <NumCell>{fmt.format(g.lastPlayed)}</NumCell>,
            <MainCell>{formatDuration(g.ms)}</MainCell>,
          ],
        }))}
      />
    </Section>
  );
}

export default function Games() {
  const { t, i18n } = useTranslation();
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data } = useGames(range);
  const fav = data?.games[0];
  const share = data && data.screenMs ? data.totalMs / data.screenMs : 0;
  const longest = data?.longest;
  const longestDate = longest ? new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long" }).format(longest.startMs) : "";
  const empty = data && data.games.length === 0;

  return (
    <div className="stack">
      <PeriodPicker />
      {empty ? (
        <>
          <Hero title={t("nav.games")} subtitle={t("pages.games")} />
          <GamesEmpty />
          {data.completed.length > 0 && <Completed data={data} />}
        </>
      ) : (
        <>
          <Hero
            title={t("nav.games")}
            subtitle={t("pages.games")}
            art="games"
            reading={data ? <Reading value={data.totalMs} format={formatDuration} /> : "—"}
            label={t("games.total")}
            note={data && <span className="font-semibold text-ink">{t("games.shareOfScreen", { p: Math.round(share * 100) })}</span>}
            facts={[
                  { label: t("games.count"), value: data ? <Reading value={data.games.length} /> : "—" },
                  { label: t("games.plays"), value: data ? <Reading value={data.plays} /> : "—", hint: t("games.playsHint") },
                  { label: t("games.longest"), value: longest ? <Dur ms={longest.ms} /> : "—", hint: longest ? `${longest.name}, ${longestDate}` : undefined },
                ]}
          >
            <div>
              <DayChart label={t("games.byDay")} data={data?.daily ?? []} />
            </div>
          </Hero>

          {fav && data && <Favourite g={fav} data={data} />}
          {fav && data && <GameTable data={data} />}
          {data && data.completed.length > 0 && <Completed data={data} />}
        </>
      )}
    </div>
  );
}
