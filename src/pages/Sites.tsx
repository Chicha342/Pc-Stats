import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { EyeOff } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { Split } from "../components/Split";
import { CategoryCell, DataTable, MainCell, NameCell, NumCell, RankCell, ShareCell } from "../components/DataTable";
import { EmptyNote } from "../components/EmptyState";
import { SitesEmpty } from "../components/EmptyScreens";
import { Hero, Section } from "../components/Page";
import { PeriodPicker } from "../components/PeriodPicker";
import { Reading } from "../components/Reading";
import { SearchField } from "../components/SearchField";
import { DayChart, HourChart } from "../components/Chart";
import { useSetSiteIgnored, useSites } from "../hooks/useData";
import { useUi } from "../store/ui";
import { rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";

/** Built-in category colours; the site rows bring their own from the database. */
const CAT_COLOR: Record<string, string> = {
  work: "#5b6cff",
  study: "#22b8cf",
  games: "#ff7a45",
  social: "#ff4d94",
  media: "#a855f7",
  other: "#8a93a6",
};

export default function Sites() {
  const { t } = useTranslation();
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data } = useSites(range);
  const ignore = useSetSiteIgnored();
  const [q, setQ] = useState("");

  const list = (data?.sites ?? []).filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()));
  const top = data?.sites[0];
  const max = top?.ms ?? 0;
  const catTotal = data?.categories.reduce((a, [, ms]) => a + ms, 0) ?? 0;

  if (data && data.sites.length === 0) {
    return (
      <div className="stack">
        <PeriodPicker />
        <Hero title={t("nav.sites")} subtitle={t("pages.sites")} />
        <SitesEmpty />
      </div>
    );
  }

  return (
    <div className="stack">
      <PeriodPicker />
      <Hero
        title={t("nav.sites")}
        subtitle={t("pages.sites")}
        art="sites"
        reading={data ? <Reading value={data.totalMs} format={formatDuration} /> : "—"}
        label={t("sites.total")}
        facts={[
              { label: t("sites.count"), value: data ? <Reading value={data.sites.length} /> : "—" },
              { label: t("sites.visits"), value: data ? <Reading value={data.visits} /> : "—", hint: t("sites.visitsHint") },
              { label: t("sites.top"), value: top?.name ?? "—", hint: top ? formatDuration(top.ms) : undefined },
            ]}
      >
        <div>
          <DayChart label={t("sites.byDay")} data={data?.daily ?? []} />
        </div>
      </Hero>

      <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Section title={t("overview.categories")} className="fill-y">
          <Split
            items={(data?.categories ?? []).map(([k, ms]) => ({ key: k, color: CAT_COLOR[k] ?? CAT_COLOR.other, ms, label: t(`categories.${k}`), value: `${Math.round((ms / (catTotal || 1)) * 100)}%` }))}
          />
        </Section>
        <Section title={t("sites.byHour")} hint={t("chart.hourSum")} className="fill-y">
          <HourChart label={t("sites.byHour")} hours={data?.hours ?? new Array(24).fill(0)} height={190} fill />
        </Section>
      </div>

      <Section title={t("sites.all")} aside={<SearchField label={t("sites.search")} value={q} onChange={setQ} />}>
        {data && list.length === 0 && (
          <EmptyNote title={t("apps.nothing")} text={t("empty.sites.query", { q })}>
            <button onClick={() => setQ("")} className="btn">
              {t("empty.sites.reset")}
            </button>
          </EmptyNote>
        )}
        {list.length > 0 && (
          <DataTable
            label={t("sites.all")}
            columns={[
              { label: "№", width: "24px" },
              { label: t("table.site"), width: "minmax(0,1.2fr)" },
              { label: t("table.category"), width: "130px", wide: true },
              { label: t("table.share"), width: "minmax(0,1fr)" },
              { label: t("table.visits"), width: "96px", right: true, wide: true },
              { label: t("table.time"), width: "108px", right: true },
              { label: "", width: "36px" },
            ]}
            rows={list.map((s, i) => {
              const color = s.color ?? CAT_COLOR[s.category ?? "other"];
              return {
                key: s.id,
                cells: [
                  <RankCell n={i + 1} />,
                  <NameCell icon={<AppIcon id={-1} name={s.domain} color={color} hasIcon={false} size={32} />} name={s.name} />,
                  <CategoryCell color={color}>{t(`categories.${s.category ?? "other"}`)}</CategoryCell>,
                  <ShareCell ms={s.ms} max={max} total={data?.totalMs ?? 0} color={color} index={i} />,
                  <NumCell>{s.visits}</NumCell>,
                  <MainCell>{formatDuration(s.ms)}</MainCell>,
                  <button
                    onClick={() => ignore.mutate({ id: s.id, ignored: true })}
                    title={t("sites.ignore")}
                    aria-label={`${t("sites.ignore")}: ${s.domain}`}
                    className="icon-btn opacity-45 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <EyeOff size={17} strokeWidth={1.8} />
                  </button>,
                ],
              };
            })}
          />
        )}
        <p className="t-note mt-5">{t("sites.privacy")}</p>
      </Section>
    </div>
  );
}
