import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { EmptyNote, EmptyState, WiderPeriod } from "../components/EmptyState";
import { GameCompleted } from "../components/GameCompleted";
import { BackLink, Banner, Section } from "../components/Page";
import { PeriodPicker } from "../components/PeriodPicker";
import { Dur, Facts, Reading } from "../components/Reading";
import { Toggle } from "../components/Toggle";
import { DayChart, HourChart } from "../components/Chart";
import { useAppDetail, useCategories, useSetAppBackground, useSetGame, useUpdateApp } from "../hooks/useData";
import { useUi } from "../store/ui";
import { rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";
import type { AppDetail as Detail } from "../lib/api";

function Switch({ label, hint, checked, onChange }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-6">
      <div>
        <div className="font-semibold">{label}</div>
        <div className="t-note mt-0.5">{hint}</div>
      </div>
      <Toggle label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

function Edit({ d }: { d: Detail }) {
  const { t } = useTranslation();
  const cats = useCategories();
  const update = useUpdateApp(d.id);
  const setGame = useSetGame(d.id);
  const setBackground = useSetAppBackground(d.id);
  const [alias, setAlias] = useState(d.alias ?? "");
  useEffect(() => setAlias(d.alias ?? ""), [d.alias]);
  const save = (patch: Partial<{ alias: string | null; categoryId: number | null; ignored: boolean }>) =>
    update.mutate({ alias: d.alias, categoryId: d.categoryId, ignored: d.ignored, ...patch });

  return (
    <Section title={t("detail.settings")} className="fill-y">
      <div className="flex flex-1 flex-col justify-between gap-7">
        <div>
          <label className="mb-2 block text-[14px] text-ink-2" htmlFor="alias">
            {t("detail.rename")}
          </label>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              save({ alias: alias.trim() || null });
            }}
          >
            <input id="alias" value={alias} placeholder={d.displayName} onChange={(e) => setAlias(e.target.value)} className="field flex-1" />
            <button type="submit" aria-label={t("detail.save")} title={t("detail.save")} disabled={(alias.trim() || null) === (d.alias ?? null)} className="btn btn-liquid !w-11 !px-0">
              <Check size={17} strokeWidth={2.4} />
            </button>
          </form>
        </div>

        <div>
          <div className="mb-1.5 text-[14px] text-ink-2">{t("detail.category")}</div>
          <div className="-ml-3.5 flex flex-wrap gap-y-0.5">
            {cats.data?.map((c) => {
              const active = c.id === d.categoryId;
              return (
                <button
                  key={c.id}
                  aria-pressed={active}
                  onClick={() => save({ categoryId: c.id })}
                  className={`inline-flex h-9 items-center gap-2 rounded-[var(--r-control)] px-3.5 text-[14px] font-semibold transition-colors ${active ? "bg-ink text-ground" : "text-ink-2 hover:bg-etch-soft hover:text-ink"}`}
                >
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                  {c.name ?? t(`categories.${c.key}`, { defaultValue: c.key })}
                </button>
              );
            })}
          </div>
        </div>

        <Switch label={t("detail.isGame")} hint={t("detail.isGameHint")} checked={d.isGame} onChange={(v) => setGame.mutate(v)} />
        <Switch label={t("detail.background")} hint={t("detail.backgroundHint")} checked={d.trackBackground} onChange={(v) => setBackground.mutate(v)} />
        <Switch label={t("detail.ignore")} hint={t("detail.ignoreHint")} checked={d.ignored} onChange={(v) => save({ ignored: v })} />
      </div>
    </Section>
  );
}

function Sessions({ d }: { d: Detail }) {
  const { t, i18n } = useTranslation();
  const fmt = useMemo(() => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }), [i18n.language]);
  const time = useMemo(() => new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit" }), [i18n.language]);
  return (
    <Section title={t("detail.recent")} className={d.recent.length ? "" : "fill-y"}>
      {d.recent.length === 0 && (
        <EmptyNote className="flex-1" title={t("empty.app.none")} text={t(d.ignored ? "empty.app.ignored" : "empty.app.noneText")}>
          <WiderPeriod />
        </EmptyNote>
      )}
      <ul className="scroll-area -mr-4 max-h-[460px] pr-3">
        {d.recent.map((s) => (
          <li key={s.id} className="flex items-baseline justify-between gap-4 py-2">
            <div className="min-w-0">
              <div className="t-num text-[15px]">
                {fmt.format(s.startMs)} – {time.format(s.endMs)}
              </div>
              {s.title && <div className="t-note truncate">{s.title}</div>}
            </div>
            <span className="t-num shrink-0 text-[17px]">
              <Dur ms={s.endMs - s.startMs} />
            </span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export default function AppDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const appId = Number(id);
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data: d, isLoading } = useAppDetail(appId, range);

  if (!d) {
    return (
      <div className="stack">
        <BackLink to="/apps">{t("nav.apps")}</BackLink>
        {!isLoading && (
          <EmptyState
            art="apps"
            title={t("detail.notFound")}
            text={t("empty.app.missing")}
            actions={
              <Link to="/apps" className="btn btn-liquid">
                {t("empty.app.all")}
              </Link>
            }
          />
        )}
      </div>
    );
  }

  const color = d.color ?? undefined;
  const since = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(d.firstSeen);
  const avg = d.sessions ? d.ms / d.sessions : 0;
  const showBg = d.trackBackground || d.backgroundMs > 0;

  return (
    <div className="stack">
      <PeriodPicker />
      <BackLink to="/apps">{t("nav.apps")}</BackLink>
      <header className="plate !p-0">
        <Banner
          art={d.isGame ? "games" : "apps"}
          lead={
            <div className="mb-7 flex items-center gap-4">
              <AppIcon id={d.id} name={d.name} color={d.color} hasIcon={d.hasIcon} size={56} />
              <div className="min-w-0">
                <h1 className="t-name truncate">{d.name}</h1>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-5 text-[14px] text-ink-2">
                  <span className="flex items-center gap-2 font-semibold text-ink">
                    <span className="h-3 w-3 rounded-[4px]" style={{ background: color ?? "var(--ink-3)" }} />
                    {t(`categories.${d.category ?? "other"}`, { defaultValue: d.category ?? "" })}
                  </span>
                  <span>{d.exeName}</span>
                  <span>{t("detail.since", { date: since })}</span>
                </p>
              </div>
            </div>
          }
          label={t("apps.total")}
          reading={<Reading value={d.ms} format={formatDuration} />}
        />
        <Facts
          strip
          items={[
            { label: t("apps.sessions"), value: <Reading value={d.sessions} /> },
            { label: t("detail.avgSession"), value: <Dur ms={avg} /> },
            { label: t("detail.longest"), value: <Dur ms={d.longestMs} /> },
            { label: t("detail.daysActive"), value: `${d.daysActive} / ${d.daily.length}` },
            { label: t("detail.share"), value: `${Math.round(d.share * 1000) / 10}%` },
            showBg && { label: t("detail.backgroundTime"), value: <Reading value={d.backgroundMs} format={formatDuration} /> },
          ]}
        />
        <div className="px-6 pt-5 pb-4">
          <p className="t-chart">{t("apps.byDay")}</p>
          <DayChart label={t("apps.byDay")} data={d.daily} color={color} />
        </div>
      </header>

      {d.isGame && <GameCompleted id={d.id} completedAt={d.completedAt} playMs={d.completedPlayMs} allTimeMs={d.allTimeMs} />}

      <Section title={t("detail.byHour")}>
        <HourChart label={t("detail.byHour")} hours={d.hourly} color={color} height={170} />
      </Section>

      <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-2">
        <Sessions d={d} />
        <Edit d={d} />
      </div>
    </div>
  );
}
