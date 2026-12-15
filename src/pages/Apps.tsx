import { useDeferredValue, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Gamepad2 } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { AppsEmpty } from "../components/EmptyScreens";
import { EmptyNote } from "../components/EmptyState";
import { CategoryCell, DataTable, MainCell, NameCell, NumCell, RankCell, ShareCell } from "../components/DataTable";
import { Hero, LiveMark, Section } from "../components/Page";
import { PeriodPicker } from "../components/PeriodPicker";
import { Reading } from "../components/Reading";
import { SearchField } from "../components/SearchField";
import { ChartHead, DayChart, HourChart } from "../components/Chart";
import { useApps } from "../hooks/useData";
import { useUi } from "../store/ui";
import { rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";
import type { AppRow } from "../lib/api";

/** Category filter: the dot is the colour of the bars below. */
function CategoryFilter({ apps, value, onChange }: { apps: AppRow[]; value: string | null; onChange: (v: string | null) => void }) {
  const { t } = useTranslation();
  const cats = useMemo(() => {
    const m = new Map<string, { color: string; ms: number }>();
    for (const a of apps) {
      const k = a.category ?? "other";
      const e = m.get(k) ?? { color: a.color ?? "#8a93a6", ms: 0 };
      e.ms += a.ms;
      m.set(k, e);
    }
    return [...m.entries()].sort((a, b) => b[1].ms - a[1].ms);
  }, [apps]);
  const chip = (active: boolean) =>
    `inline-flex h-9 items-center gap-2 rounded-[var(--r-control)] px-3.5 text-[14px] font-semibold transition-colors ${active ? "bg-ink text-ground" : "text-ink-2 hover:bg-etch-soft hover:text-ink"}`;
  return (
    <div className="-ml-3.5 flex flex-wrap" role="group" aria-label={t("apps.categoryFilter")}>
      <button className={chip(value === null)} aria-pressed={value === null} onClick={() => onChange(null)}>
        {t("apps.all")}
      </button>
      {cats.map(([k, c]) => (
        <button key={k} className={chip(value === k)} aria-pressed={value === k} onClick={() => onChange(value === k ? null : k)}>
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
          {t(`categories.${k}`, { defaultValue: k })}
        </button>
      ))}
    </div>
  );
}

function AppTable({ apps, total, liveId }: { apps: AppRow[]; total: number; liveId: number | null }) {
  const { t } = useTranslation();
  const max = apps[0]?.ms ?? 0;
  return (
    <DataTable
      label={t("nav.apps")}
      columns={[
        { label: "№", width: "24px" },
        { label: t("table.app"), width: "minmax(0,1.2fr)" },
        { label: t("table.category"), width: "130px", wide: true },
        { label: t("table.share"), width: "minmax(0,1fr)" },
        { label: t("table.sessions"), width: "76px", right: true, wide: true },
        { label: t("table.longest"), width: "112px", right: true, wide: true },
        { label: t("table.time"), width: "108px", right: true },
      ]}
      rows={apps.map((a, i) => ({
        key: a.id,
        cells: [
          <RankCell n={i + 1} />,
          <NameCell
            to={`/apps/${a.id}`}
            icon={<AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={32} />}
            name={a.name}
            marks={
              <>
                {a.isGame && <Gamepad2 size={15} className="shrink-0 text-ink-3" aria-label={t("apps.game")} />}
                {a.id === liveId && <LiveMark />}
              </>
            }
          />,
          <CategoryCell color={a.color}>{t(`categories.${a.category ?? "other"}`, { defaultValue: a.category ?? "" })}</CategoryCell>,
          <ShareCell ms={a.ms} max={max} total={total} color={a.color} index={i} />,
          <NumCell>{a.sessions}</NumCell>,
          <NumCell>{formatDuration(a.longestMs)}</NumCell>,
          <MainCell>{formatDuration(a.ms)}</MainCell>,
        ],
      }))}
    />
  );
}

export default function Apps() {
  const { t } = useTranslation();
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data } = useApps(range);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const q = useDeferredValue(query.trim().toLowerCase());

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.apps.filter(
      (a) => (cat === null || (a.category ?? "other") === cat) && (q === "" || a.name.toLowerCase().includes(q) || a.exeName.toLowerCase().includes(q)),
    );
  }, [data, cat, q]);

  const activeDays = data ? data.daily.filter((d) => d.ms > 0).length : 0;
  if (data && data.apps.length === 0) {
    return (
      <div className="stack">
        <PeriodPicker />
        <Hero title={t("nav.apps")} subtitle={t("pages.apps")} />
        <AppsEmpty />
      </div>
    );
  }
  const chart = period === "today" ? t("overview.byHour") : t("apps.byDay");

  return (
    <div className="stack">
      <PeriodPicker />
      <Hero
        title={t("nav.apps")}
        subtitle={t("pages.apps")}
        art="apps"
        reading={data ? <Reading value={data.totalMs} format={formatDuration} /> : "—"}
        label={t("apps.total")}
        facts={[
              { label: t("apps.perDay"), value: data ? <Reading value={activeDays ? data.totalMs / activeDays : 0} format={formatDuration} /> : "—" },
              { label: t("apps.count"), value: data ? <Reading value={data.apps.length} /> : "—" },
              { label: t("apps.sessions"), value: data ? <Reading value={data.apps.reduce((s, a) => s + a.sessions, 0)} /> : "—" },
            ]}
      >
        <div>
          {data?.hourly ? (
            <>
              <ChartHead title={chart} hint={t("chart.perHour")} />
              <HourChart label={chart} hours={data.hourly} />
            </>
          ) : (
            <DayChart label={chart} data={data?.daily ?? []} />
          )}
        </div>
      </Hero>

      <Section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <CategoryFilter apps={data?.apps ?? []} value={cat} onChange={setCat} />
          <SearchField label={t("apps.search")} value={query} onChange={setQuery} />
        </div>
        {data && filtered.length === 0 && (
          <EmptyNote title={t("apps.nothing")} text={q ? t("empty.apps.query", { q: query.trim() }) : t("empty.apps.filter")}>
            <button
              onClick={() => {
                setQuery("");
                setCat(null);
              }}
              className="btn"
            >
              {t("empty.apps.reset")}
            </button>
          </EmptyNote>
        )}
        {filtered.length > 0 && <AppTable apps={filtered} total={data?.totalMs ?? 0} liveId={data?.liveAppId ?? null} />}
      </Section>
    </div>
  );
}
