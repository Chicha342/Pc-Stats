import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Trophy } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { Ledger, LedgerCells } from "../components/Ledger";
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
  const fmt = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", year: "numeric" });
  const avg = data.completed.reduce((s, g) => s + g.playMs, 0) / data.completed.length;
  return (
    <Section title={t("games.completedTitle")}>
      <Facts
        items={[
          { label: t("games.completedInPeriod", { n: data.completedInRange }), value: t("games.completedTotal", { count: data.completed.length }) },
          avg > 0 && { label: t("games.completedAvg"), value: <Dur ms={avg} /> },
        ]}
      />
      <ul className="scroll-area -mr-4 mt-6 max-h-[320px] pr-3">
        {data.completed.map((g) => (
          <li key={g.id}>
            <Link to={`/apps/${g.id}`} className="-mx-2.5 flex items-center gap-3.5 rounded-[14px] px-2.5 py-2 transition-colors hover:bg-wall">
              {icon(g, 32)}
              <span className="min-w-0 flex-1 truncate font-semibold">{g.name}</span>
              <span className="t-note shrink-0">{fmt.format(g.completedAt)}</span>
              <span className="t-num w-24 shrink-0 text-right text-[17px]">{g.playMs > 0 && <Dur ms={g.playMs} />}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function GameLedger({ data }: { data: GamesSummary }) {
  const { t, i18n } = useTranslation();
  const fmt = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" });
  const max = data.games[0].ms;
  return (
    <Section>
      <Ledger icon={40}>
        {data.games.map((g, i) => (
          <li key={g.id}>
            <Link to={`/apps/${g.id}`} className="ledger-row">
              <LedgerCells
                rank={i + 1}
                icon={icon(g, 40)}
                name={g.name}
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
                note={
                  <>
                    {[g.source && t(`games.source.${g.source}`, { defaultValue: g.source }), t("games.last", { date: fmt.format(g.lastPlayed) })].filter(Boolean).join(", ")}
                    <br />
                    {t("detail.longest")}: {formatDuration(g.longestMs)}
                  </>
                }
                ms={g.ms}
                max={max}
                index={i}
                value={<Dur ms={g.ms} />}
                valueNote={`${t("games.playsN", { n: g.plays })}, ${t("games.daysN", { n: g.daysActive })}`}
              />
            </Link>
          </li>
        ))}
      </Ledger>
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
              <p className="t-chart">{t("games.byDay")}</p>
              <DayChart label={t("games.byDay")} data={data?.daily ?? []} />
            </div>
          </Hero>

          <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:auto-cols-fr min-[1000px]:grid-flow-col">
            {fav && data && <Favourite g={fav} data={data} />}
            {data && data.completed.length > 0 && <Completed data={data} />}
          </div>
          {fav && data && <GameLedger data={data} />}
        </>
      )}
    </div>
  );
}
