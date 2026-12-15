import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowLeft, Clock3, Layers, Trophy, Timer, CalendarCheck, PieChart, EyeOff, Pencil, Check, Gamepad2, MonitorDot } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { PeriodPicker } from "../components/PeriodPicker";
import { UsageChart } from "../components/UsageChart";
import { HourDistribution } from "../components/HourDistribution";
import { AppIcon } from "../components/AppIcon";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { Toggle } from "../components/Toggle";
import { GameCompleted } from "../components/GameCompleted";
import { useAppDetail, useCategories, useSetAppBackground, useSetGame, useUpdateApp } from "../../hooks/useData";
import { useUi } from "../../store/ui";
import { rangeFor } from "../../lib/period";
import { formatDuration } from "../../lib/format";
import type { AppDetail as Detail } from "../../lib/api";

function Stat({ icon: Icon, label, value }: { icon: typeof Clock3; label: string; value: React.ReactNode }) {
  return (
    <GlassPanel className="p-4">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-2)]">
        <Icon size={15} /> {label}
      </div>
      <div className="mt-2 truncate text-[22px] leading-tight font-bold tracking-[-0.02em]">{value}</div>
    </GlassPanel>
  );
}

/**
 * Right-column card: on wide screens it takes the height of its row (set by the chart
 * on the left) and scrolls inside, instead of stretching the chart.
 */
function SidePanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="relative flex">
      <div className="flex w-full xl:absolute xl:inset-0">
        <GlassPanel className="flex min-h-0 w-full flex-col p-5">
          <div className="mb-3 shrink-0 text-[17px] font-semibold tracking-[-0.01em]">{title}</div>
          <div className="scroll-area -mr-3 min-h-0 flex-1 pr-2 max-xl:max-h-[420px]">{children}</div>
        </GlassPanel>
      </div>
    </div>
  );
}

function EditPanel({ d }: { d: Detail }) {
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
    <SidePanel title={t("detail.settings")}>
      <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-2)]" htmlFor="alias">
        {t("detail.rename")}
      </label>
      <form
        className="mb-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          save({ alias: alias.trim() || null });
        }}
      >
        <div className="relative flex-1">
          <Pencil size={14} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-3)]" />
          <input
            id="alias"
            value={alias}
            placeholder={d.displayName}
            onChange={(e) => setAlias(e.target.value)}
            className="h-9 w-full rounded-[12px] bg-[var(--control-bg)] pr-3 pl-8 text-[14px] outline-none placeholder:text-[var(--text-3)] focus:ring-1 focus:ring-[var(--accent)]"
          />
        </div>
        <button
          type="submit"
          aria-label={t("detail.save")}
          disabled={(alias.trim() || null) === (d.alias ?? null)}
          className="grid h-9 w-9 place-items-center rounded-[12px] bg-[var(--accent)] text-white transition-opacity disabled:opacity-30"
        >
          <Check size={16} strokeWidth={2.6} />
        </button>
      </form>

      <div className="mb-1.5 text-[13px] font-medium text-[var(--text-2)]">{t("detail.category")}</div>
      <div className="mb-4 flex flex-wrap gap-2">
        {cats.data?.map((c) => {
          const active = c.id === d.categoryId;
          return (
            <button
              key={c.id}
              aria-pressed={active}
              onClick={() => save({ categoryId: c.id })}
              className={`inline-flex h-8 items-center gap-2 rounded-full px-3 text-[13px] font-medium transition-all ${
                active ? "text-white shadow-md" : "bg-[var(--control-bg)] text-[var(--text-2)] hover:text-[var(--text-1)]"
              }`}
              style={active ? { background: c.color } : undefined}
            >
              {!active && <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />}
              {c.name ?? t(`categories.${c.key}`, { defaultValue: c.key })}
            </button>
          );
        })}
      </div>

      <div className="mb-4 flex items-center justify-between gap-4 border-t border-[var(--hairline)] pt-4">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-medium">
            <Gamepad2 size={15} /> {t("detail.isGame")}
          </div>
          <div className="mt-0.5 text-[13px] text-[var(--text-2)]">{t("detail.isGameHint")}</div>
        </div>
        <Toggle label={t("detail.isGame")} checked={d.isGame} onChange={(v) => setGame.mutate(v)} />
      </div>

      <div className="mb-4 flex items-center justify-between gap-4 border-t border-[var(--hairline)] pt-4">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-medium">
            <MonitorDot size={15} /> {t("detail.background")}
          </div>
          <div className="mt-0.5 text-[13px] text-[var(--text-2)]">{t("detail.backgroundHint")}</div>
        </div>
        <Toggle label={t("detail.background")} checked={d.trackBackground} onChange={(v) => setBackground.mutate(v)} />
      </div>

      <div className="flex items-center justify-between gap-4 border-t border-[var(--hairline)] pt-4">
        <div>
          <div className="flex items-center gap-2 text-[15px] font-medium">
            <EyeOff size={15} /> {t("detail.ignore")}
          </div>
          <div className="mt-0.5 text-[13px] text-[var(--text-2)]">{t("detail.ignoreHint")}</div>
        </div>
        <Toggle label={t("detail.ignore")} checked={d.ignored} onChange={(v) => save({ ignored: v })} />
      </div>
    </SidePanel>
  );
}

function Sessions({ d }: { d: Detail }) {
  const { t, i18n } = useTranslation();
  const fmt = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }),
    [i18n.language],
  );
  const time = useMemo(() => new Intl.DateTimeFormat(i18n.language, { hour: "2-digit", minute: "2-digit" }), [i18n.language]);
  return (
    <SidePanel title={t("detail.recent")}>
      {d.recent.length === 0 && <p className="text-[14px] text-[var(--text-2)]">{t("apps.nothing")}</p>}
      <ul className="flex flex-col divide-y divide-[var(--hairline)]">
        {d.recent.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-4 py-2.5 text-[14px]">
            <div className="min-w-0">
              <div className="tabular-nums">
                {fmt.format(s.startMs)} – {time.format(s.endMs)}
              </div>
              {s.title && <div className="truncate text-[12px] text-[var(--text-3)]">{s.title}</div>}
            </div>
            <span className="shrink-0 font-semibold tabular-nums">{formatDuration(s.endMs - s.startMs)}</span>
          </li>
        ))}
      </ul>
    </SidePanel>
  );
}

export default function AppDetail() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const appId = Number(id);
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data: d, isLoading } = useAppDetail(appId, range);
  const color = d?.color ?? "var(--accent)";

  const back = (
    <Link to="/apps" className="mb-3 inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--accent)] hover:underline">
      <ArrowLeft size={16} /> {t("nav.apps")}
    </Link>
  );

  if (!d) {
    return (
      <>
        {back}
        <PageHeader title={isLoading ? "…" : t("detail.notFound")} />
      </>
    );
  }

  const since = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(d.firstSeen);
  const avg = d.sessions ? d.ms / d.sessions : 0;
  const showBg = d.trackBackground || d.backgroundMs > 0;

  return (
    <>
      {back}
      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <AppIcon id={d.id} name={d.name} color={d.color} hasIcon={d.hasIcon} size={64} />
          <div className="min-w-0">
            <h1 className="truncate text-[34px] leading-[1.1] font-bold tracking-[-0.025em]">{d.name}</h1>
            <p className="mt-1 truncate text-[14px] text-[var(--text-2)]">
              <span
                className="mr-2 inline-flex items-center gap-1.5 rounded-full px-2 py-px text-[12px] font-semibold text-white"
                style={{ background: color }}
              >
                {t(`categories.${d.category ?? "other"}`, { defaultValue: d.category ?? "" })}
              </span>
              {d.exeName} · {t("detail.since", { date: since })}
            </p>
          </div>
        </div>
        <PeriodPicker />
      </div>

      {d.isGame && <GameCompleted id={d.id} completedAt={d.completedAt} playMs={d.completedPlayMs} allTimeMs={d.allTimeMs} />}

      <div className={`grid grid-cols-2 gap-4 lg:grid-cols-3 ${showBg ? "max-lg:[&>*:last-child]:col-span-2 lg:max-xl:[&>*:last-child]:col-span-3 xl:grid-cols-7" : "xl:grid-cols-6"}`}>
        <Stat icon={Clock3} label={t("apps.total")} value={<AnimatedNumber value={d.ms} format={formatDuration} />} />
        <Stat icon={Layers} label={t("apps.sessions")} value={<AnimatedNumber value={d.sessions} />} />
        <Stat icon={Timer} label={t("detail.avgSession")} value={formatDuration(avg)} />
        <Stat icon={Trophy} label={t("detail.longest")} value={formatDuration(d.longestMs)} />
        <Stat icon={CalendarCheck} label={t("detail.daysActive")} value={`${d.daysActive} / ${d.daily.length}`} />
        <Stat icon={PieChart} label={t("detail.share")} value={`${Math.round(d.share * 1000) / 10}%`} />
        {showBg && <Stat icon={MonitorDot} label={t("detail.backgroundTime")} value={<AnimatedNumber value={d.backgroundMs} format={formatDuration} />} />}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <GlassPanel className="p-5 xl:col-span-2">
          <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("apps.byDay")}</div>
          <UsageChart data={d.daily} color={color} />
        </GlassPanel>
        <EditPanel d={d} />
        <GlassPanel className="p-5 xl:col-span-2">
          <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("detail.byHour")}</div>
          <HourDistribution hours={d.hourly} color={color} />
        </GlassPanel>
        <Sessions d={d} />
      </div>
    </>
  );
}
