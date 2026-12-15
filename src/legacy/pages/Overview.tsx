import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Monitor, AppWindow, Gamepad2, Globe, Music2, Clock3, LayoutGrid, Unlock, Coffee, Target, Pause, Play, TrendingUp, TrendingDown } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { StatCard } from "../components/StatCard";
import { GlassPanel } from "../components/GlassPanel";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { HourlyChart } from "../components/HourlyChart";
import { useOverview, useProductivity, useSettings, useUpdateSettings, useGoals } from "../../hooks/useData";
import { ProductivityCard } from "../components/ProductivityCard";
import { dayKey, rangeFor } from "../../lib/period";
import { useMemo } from "react";
import { formatDuration } from "../../lib/format";
import { isTauri } from "../../lib/tauri";
import type { Overview as OverviewData } from "../../lib/api";
import { AppIcon } from "../components/AppIcon";
import { Link } from "react-router-dom";

const G = {
  screen: "linear-gradient(135deg,#6a5cff 0%,#8f5bff 45%,#d35bf5 100%)",
  app: "linear-gradient(135deg,#1e78ff 0%,#2fb5f5 100%)",
  game: "linear-gradient(135deg,#f0532a 0%,#ff8c2b 100%)",
  site: "linear-gradient(135deg,#00977f 0%,#1fbf7a 100%)",
  track: "linear-gradient(135deg,#e8286f 0%,#ff5f8f 100%)",
};

function Delta({ data }: { data: OverviewData }) {
  const { t } = useTranslation();
  const diff = data.totalMs - data.yesterdayMs;
  if (Math.abs(diff) < 60_000) return <>{t("overview.same")}</>;
  const Icon = diff > 0 ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon size={15} strokeWidth={2.4} />
      {t(diff > 0 ? "overview.more" : "overview.less", { v: formatDuration(Math.abs(diff)) })}
    </span>
  );
}

/** Compact list of today's goals and limits. */
function GoalsToday() {
  const { t } = useTranslation();
  const { data } = useGoals();
  const goals = (data ?? []).filter((g) => g.enabled && g.activeToday);
  if (!goals.length) return null;
  return (
    <GlassPanel className="p-5 xl:col-span-3">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
          <Target size={18} className="text-[var(--accent)]" /> {t("goals.todayTitle")}
        </div>
        <Link to="/goals" className="text-[14px] font-medium text-[var(--accent)]">
          {t("goals.all")}
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2 xl:grid-cols-3">
        {goals.map((g) => {
          const target = g.minutes * 60_000;
          const p = Math.min(1, g.todayMs / target);
          const over = g.kind === "limit" && g.todayMs > target;
          const color = g.kind === "goal" ? (p >= 1 ? "#1fbf7a" : "var(--accent)") : over ? "#ff4d6d" : p >= 0.8 ? "#ff9f0a" : "#1fbf7a";
          const name = g.scope === "total" ? t("goals.scope.total") : g.scope === "category" ? t(`categories.${g.targetKey ?? "other"}`) : (g.targetName ?? "?");
          return (
            <div key={g.id}>
              <div className="flex items-baseline justify-between gap-2 text-[14px]">
                <span className="truncate font-medium">
                  {t(`goals.kind.${g.kind}`)} · {name}
                </span>
                <span className="shrink-0 text-[var(--text-2)] tabular-nums">
                  {formatDuration(g.todayMs)} / {formatDuration(target)}
                </span>
              </div>
              <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--control-bg)]">
                <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${p * 100}%`, background: color }} />
              </div>
            </div>
          );
        })}
      </div>
    </GlassPanel>
  );
}

function PausedBanner() {
  const { t } = useTranslation();
  const settings = useSettings();
  const update = useUpdateSettings();
  if (!settings.data?.paused) return null;
  return (
    <GlassPanel className="mb-4 flex items-center justify-between gap-4 px-5 py-3.5">
      <div className="flex items-center gap-3 text-[15px] font-medium">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-[#ff9f0a]/20 text-[#c46a00] dark:text-[#ffb340]">
          <Pause size={16} strokeWidth={2.6} />
        </span>
        {t("overview.paused")}
      </div>
      <button
        onClick={() => update.mutate({ ...settings.data!, paused: false })}
        className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[14px] font-semibold text-white shadow-md transition-transform hover:scale-[1.03] active:scale-[0.98]"
      >
        <Play size={14} strokeWidth={2.6} /> {t("overview.resume")}
      </button>
    </GlassPanel>
  );
}

/** Fills the screen-time card: today's 24 hours as a mini bar chart plus a few facts. */
function DayShape({ data }: { data: OverviewData }) {
  const { t } = useTranslation();
  const max = Math.max(...data.byHour, 1);
  const nowHour = new Date().getHours();
  const active = data.byHour.map((ms, h) => [ms, h] as const).filter(([ms]) => ms > 0);
  const first = active[0]?.[1];
  const peak = data.byHour.indexOf(Math.max(...data.byHour));
  const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return (
    <div className="mt-auto pt-4">
      <div className="flex h-14 items-end gap-[3px]" aria-hidden>
        {data.byHour.map((ms, h) => (
          <div
            key={h}
            className={`flex-1 rounded-[3px] ${h === nowHour ? "bg-white" : ms > 0 ? "bg-white/70" : "bg-white/15"}`}
            style={{ height: `${Math.max(8, (ms / max) * 100)}%` }}
            title={`${hh(h)} — ${formatDuration(ms)}`}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-white/70 tabular-nums">
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-white/85">
        {first !== undefined && (
          <span>
            {t("overview.firstActivity")} <b className="text-white tabular-nums">{hh(first)}</b>
          </span>
        )}
        <span>
          {t("overview.peakHour")} <b className="text-white tabular-nums">{hh(peak)}</b>
        </span>
        <span>
          {t("overview.activeHours")} <b className="text-white tabular-nums">{active.length}</b>
        </span>
      </div>
    </div>
  );
}

function TopApps({ data }: { data: OverviewData }) {
  const { t } = useTranslation();
  const max = data.topApps[0]?.ms ?? 1;
  // On wide screens the card takes the height of its row (set by the hourly chart)
  // and the list scrolls inside, instead of stretching the chart.
  return (
    <div className="relative flex">
      <div className="flex w-full xl:absolute xl:inset-0">
    <GlassPanel className="flex min-h-0 w-full flex-col p-5">
      <div className="mb-4 flex shrink-0 items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
        <AppWindow size={18} className="text-[var(--accent)]" /> {t("overview.topApps")}
      </div>
      {data.topApps.length === 0 && <p className="text-[14px] text-[var(--text-2)]">{t("overview.empty")}</p>}
      <ul className="scroll-area -mr-3 flex min-h-0 flex-1 flex-col gap-3 pr-2 max-xl:max-h-[420px]">
        {data.topApps.map((a, i) => (
          <li key={a.id}>
            <Link to={`/apps/${a.id}`} className="-mx-2 block rounded-[12px] px-2 py-1 transition-colors hover:bg-[var(--control-bg)]">
            <div className="mb-1.5 flex items-center justify-between gap-3 text-[14px]">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={22} />
                <span className="truncate">{a.name}</span>
                {a.id === data.liveAppId && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#34c759]/15 px-1.5 py-px text-[11px] font-semibold text-[#1f8a3b] dark:text-[#4cd964]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> {t("overview.nowActive")}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-[var(--text-2)] tabular-nums">{formatDuration(a.ms)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--control-bg)]">
              <motion.div
                className="h-full rounded-full"
                style={{ background: a.color ?? "var(--accent)" }}
                initial={{ width: 0 }}
                animate={{ width: `${Math.max(2, (a.ms / max) * 100)}%` }}
                transition={{ type: "spring", stiffness: 120, damping: 22, delay: i * 0.04 }}
              />
            </div>
            </Link>
          </li>
        ))}
      </ul>
    </GlassPanel>
      </div>
    </div>
  );
}

function Categories({ data }: { data: OverviewData }) {
  const { t } = useTranslation();
  const total = data.categories.reduce((s, c) => s + c.ms, 0) || 1;
  return (
    <GlassPanel className="p-5">
      <div className="mb-4 flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
        <LayoutGrid size={18} className="text-[var(--accent)]" /> {t("overview.categories")}
      </div>
      <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-[var(--control-bg)]">
        {data.categories.map((c) => (
          <motion.div
            key={c.key}
            style={{ background: c.color }}
            initial={{ width: 0 }}
            animate={{ width: `${(c.ms / total) * 100}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 22 }}
          />
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
        {data.categories.map((c) => (
          <li key={c.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
              {t(`categories.${c.key}`, { defaultValue: c.key })}
            </span>
            <span className="text-[var(--text-2)] tabular-nums">{Math.round((c.ms / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </GlassPanel>
  );
}

export default function Overview() {
  const { t, i18n } = useTranslation();
  const { data } = useOverview();
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const top = data?.topApps[0];
  const settings = useSettings();
  const todayKey = dayKey(new Date());
  const today = useMemo(() => rangeFor("today"), [todayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: prod } = useProductivity(today);

  return (
    <>
      <PageHeader
        title={t("overview.title")}
        subtitle={date.charAt(0).toUpperCase() + date.slice(1)}
        right={
          data ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-[var(--text-2)]">
              <span className="flex items-center gap-2" title={t("overview.afkHint")}>
                <Coffee size={15} /> {t("overview.afk")}: <b className="text-[var(--text-1)] tabular-nums">{formatDuration(data.afkMs)}</b>
              </span>
              {settings.data?.extraStats && (
                <span className="flex items-center gap-2">
                  <Unlock size={15} /> {t("overview.unlocks")}: <b className="text-[var(--text-1)] tabular-nums">{data.unlocks}</b>
                </span>
              )}
            </div>
          ) : undefined
        }
      />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}
      <PausedBanner />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatCard
          className="col-span-2 row-span-2"
          icon={Monitor}
          label={t("overview.screenTime")}
          value={data ? <AnimatedNumber value={data.totalMs} format={formatDuration} /> : "—"}
          hint={data ? undefined : t("overview.noData")}
          gradient={G.screen}
        >
          {data && (
            <div className="mt-3 text-[14px] font-medium text-white/90">
              <Delta data={data} />
            </div>
          )}
          {data && data.totalMs > 0 && <DayShape data={data} />}
        </StatCard>
        <StatCard
          icon={AppWindow}
          label={t("overview.topApp")}
          value={top?.name ?? "—"}
          hint={top ? formatDuration(top.ms) : undefined}
          gradient={G.app}
        />
        <StatCard
          icon={Gamepad2}
          label={t("overview.topGame")}
          value={data?.topGame?.name ?? "—"}
          hint={data?.topGame ? formatDuration(data.topGame.ms) : t("overview.noGames")}
          gradient={G.game}
        />
        <StatCard
          icon={Globe}
          label={t("overview.topSite")}
          value={data?.topSite?.name ?? "—"}
          hint={data?.topSite ? formatDuration(data.topSite.ms) : t("overview.noSites")}
          gradient={G.site}
        />
        <StatCard
          icon={Music2}
          label={t("overview.trackOfDay")}
          value={data?.topTrack?.title ?? "—"}
          hint={data?.topTrack ? `${data.topTrack.artist || "—"} · ${t("music.playsN", { count: data.topTrack.plays })}` : t("overview.noMusic")}
          gradient={G.track}
        />
      </div>
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-3">
        <GlassPanel className="p-5 xl:col-span-2">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
              <Clock3 size={18} className="text-[var(--accent)]" /> {t("overview.byHour")}
            </div>
            <div className="flex items-center gap-3 text-[12px] text-[var(--text-2)]">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--accent)]" />{t("overview.today")}</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-[var(--text-3)] opacity-50" />{t("overview.yesterday")}</span>
            </div>
          </div>
          <HourlyChart today={data?.byHour ?? Array(24).fill(0)} yesterday={data?.yesterdayByHour ?? Array(24).fill(0)} />
        </GlassPanel>
        {data ? <TopApps data={data} /> : <GlassPanel className="p-5 text-[14px] text-[var(--text-2)]">{t("overview.noData")}</GlassPanel>}
        {data && data.categories.length > 0 && (
          <div className="xl:col-span-2">
            <Categories data={data} />
          </div>
        )}
        <ProductivityCard data={prod} className={data && data.categories.length > 0 ? "" : "xl:col-span-3"} />
        <GoalsToday />
      </div>
    </>
  );
}
