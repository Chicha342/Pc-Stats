import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { EyeOff } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { Split } from "../components/Split";
import { Ledger, LedgerCells } from "../components/Ledger";
import { EmptyNote } from "../components/EmptyState";
import { SitesEmpty } from "../components/EmptyScreens";
import { Hero, Section } from "../components/Page";
import { PeriodPicker } from "../components/PeriodPicker";
import { Dur, Reading } from "../components/Reading";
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
          <p className="t-chart">{t("sites.byDay")}</p>
          <DayChart label={t("sites.byDay")} data={data?.daily ?? []} />
        </div>
      </Hero>

      <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <Section title={t("overview.categories")} className="fill-y">
          <Split
            items={(data?.categories ?? []).map(([k, ms]) => ({ key: k, color: CAT_COLOR[k] ?? CAT_COLOR.other, ms, label: t(`categories.${k}`), value: `${Math.round((ms / (catTotal || 1)) * 100)}%` }))}
          />
        </Section>
        <Section title={t("sites.byHour")} className="fill-y">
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
        <Ledger icon={36} action>
            {list.map((s, i) => {
              const color = s.color ?? CAT_COLOR[s.category ?? "other"];
              return (
                <li key={s.id} className="ledger-row hoverable group">
                  <LedgerCells
                    rank={i + 1}
                    icon={<AppIcon id={-1} name={s.domain} color={color} hasIcon={false} size={36} />}
                    name={s.name}
                    note={t(`categories.${s.category ?? "other"}`)}
                    ms={s.ms}
                    max={max}
                    color={color}
                    index={i}
                    value={<Dur ms={s.ms} />}
                    valueNote={t("sites.visitsN", { n: s.visits })}
                    action={
                      <button
                        onClick={() => ignore.mutate({ id: s.id, ignored: true })}
                        title={t("sites.ignore")}
                        aria-label={`${t("sites.ignore")}: ${s.domain}`}
                        className="icon-btn opacity-45 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <EyeOff size={17} strokeWidth={1.8} />
                      </button>
                    }
                  />
                </li>
              );
            })}
        </Ledger>
        <p className="t-note mt-5">{t("sites.privacy")}</p>
      </Section>
    </div>
  );
}
