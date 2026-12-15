import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion, AnimatePresence } from "framer-motion";
import { Globe, MousePointerClick, Layers, Crown, EyeOff, Search, Puzzle } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { PeriodPicker } from "../components/PeriodPicker";
import { UsageChart } from "../components/UsageChart";
import { HourDistribution } from "../components/HourDistribution";
import { AppIcon } from "../components/AppIcon";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { useSettings, useSetSiteIgnored, useSites } from "../../hooks/useData";
import { useUi } from "../../store/ui";
import { rangeFor } from "../../lib/period";
import { formatDuration } from "../../lib/format";
import { isTauri } from "../../lib/tauri";
import type { SiteRow } from "../../lib/api";

const SITE_COLOR = "#14a97c";
const HERO = "linear-gradient(135deg,#00977f 0%,#1fbf7a 100%)";
const CAT_COLOR: Record<string, string> = {
  work: "#5b6cff",
  study: "#22b8cf",
  games: "#ff7a45",
  social: "#ff4d94",
  media: "#a855f7",
  other: "#8a93a6",
};

function Metric({ icon: Icon, label, value, hint }: { icon: typeof Globe; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <GlassPanel className="p-4">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-2)]">
        <Icon size={15} /> {label}
      </div>
      <div className="mt-2 truncate text-[24px] leading-tight font-bold tracking-[-0.02em]">{value}</div>
      {hint && <div className="mt-1 truncate text-[12px] text-[var(--text-3)]">{hint}</div>}
    </GlassPanel>
  );
}

function SiteItem({ s, i, max, onIgnore }: { s: SiteRow; i: number; max: number; onIgnore: () => void }) {
  const { t } = useTranslation();
  const color = s.color ?? CAT_COLOR[s.category ?? "other"];
  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12 }}
      transition={{ type: "spring", stiffness: 300, damping: 30, delay: Math.min(i, 15) * 0.02 }}
      className="group flex items-center gap-3 border-t border-[var(--hairline)] py-3 first:border-t-0"
    >
      <span className="w-6 text-right text-[13px] text-[var(--text-3)] tabular-nums">{i + 1}</span>
      <AppIcon id={-1} name={s.domain} color={color} hasIcon={false} size={36} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-[15px] font-semibold">{s.name}</span>
          <span className="shrink-0 rounded-full px-2 py-px text-[11px] font-semibold" style={{ background: `${color}22`, color }}>
            {t(`categories.${s.category ?? "other"}`)}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--control-bg)]">
          <motion.div
            className="h-full rounded-full"
            style={{ background: color }}
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(2, (s.ms / (max || 1)) * 100)}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 22 }}
          />
        </div>
      </div>
      <div className="w-24 text-right text-[12px] text-[var(--text-2)] tabular-nums">{t("sites.visitsN", { n: s.visits })}</div>
      <div className="w-24 text-right text-[15px] font-semibold tabular-nums">{formatDuration(s.ms)}</div>
      <button
        onClick={onIgnore}
        title={t("sites.ignore")}
        aria-label={`${t("sites.ignore")}: ${s.domain}`}
        className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-3)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--control-bg)] hover:text-[var(--text)] focus-visible:opacity-100"
      >
        <EyeOff size={15} />
      </button>
    </motion.li>
  );
}

export default function Sites() {
  const { t } = useTranslation();
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data } = useSites(range);
  const { data: settings } = useSettings();
  const ignore = useSetSiteIgnored();
  const [q, setQ] = useState("");

  const list = (data?.sites ?? []).filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()));
  const top = data?.sites[0];
  const catTotal = data?.categories.reduce((a, [, ms]) => a + ms, 0) ?? 0;
  const empty = data && data.sites.length === 0;

  return (
    <>
      <PageHeader title={t("nav.sites")} subtitle={t("pages.sites")} right={<PeriodPicker />} />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}

      {empty ? (
        <GlassPanel className="flex flex-col items-center gap-3 px-8 py-16 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-[18px] text-white shadow-lg" style={{ background: HERO }}>
            <Puzzle size={26} />
          </div>
          <div className="text-[20px] font-semibold tracking-[-0.015em]">{t("sites.emptyTitle")}</div>
          <p className="max-w-md text-[15px] text-[var(--text-2)]">
            {settings?.demoMode ? t("sites.emptyPeriod") : t("sites.emptyHint")}
          </p>
          {!settings?.demoMode && (
            <Link
              to="/settings#extension"
              className="mt-2 inline-flex h-10 items-center gap-2 rounded-full px-5 text-[15px] font-semibold text-white shadow-lg"
              style={{ background: HERO }}
            >
              <Puzzle size={16} /> {t("sites.connect")}
            </Link>
          )}
        </GlassPanel>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Metric icon={Globe} label={t("sites.total")} value={data ? <AnimatedNumber value={data.totalMs} format={formatDuration} /> : "—"} />
            <Metric icon={MousePointerClick} label={t("sites.visits")} value={data ? <AnimatedNumber value={data.visits} /> : "—"} hint={t("sites.visitsHint")} />
            <Metric icon={Layers} label={t("sites.count")} value={data ? <AnimatedNumber value={data.sites.length} /> : "—"} />
            <Metric icon={Crown} label={t("sites.top")} value={top?.name ?? "—"} hint={top ? formatDuration(top.ms) : undefined} />
          </div>

          <GlassPanel className="mt-4 p-5">
            <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("sites.byDay")}</div>
            <UsageChart data={data?.daily ?? []} color={SITE_COLOR} />
          </GlassPanel>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
            <GlassPanel className="p-5">
              <div className="mb-4 text-[17px] font-semibold tracking-[-0.01em]">{t("overview.categories")}</div>
              <div className="flex h-3 overflow-hidden rounded-full bg-[var(--control-bg)]">
                {data?.categories.map(([k, ms]) => (
                  <motion.div
                    key={k}
                    initial={{ width: 0 }}
                    animate={{ width: `${(ms / (catTotal || 1)) * 100}%` }}
                    transition={{ type: "spring", stiffness: 120, damping: 22 }}
                    style={{ background: CAT_COLOR[k] ?? CAT_COLOR.other }}
                  />
                ))}
              </div>
              <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5">
                {data?.categories.map(([k, ms]) => (
                  <li key={k} className="flex items-center gap-2 text-[14px]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: CAT_COLOR[k] ?? CAT_COLOR.other }} />
                    <span className="flex-1 truncate">{t(`categories.${k}`)}</span>
                    <span className="text-[var(--text-2)] tabular-nums">{Math.round((ms / (catTotal || 1)) * 100)}%</span>
                  </li>
                ))}
              </ul>
            </GlassPanel>
            <GlassPanel className="p-5">
              <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("sites.byHour")}</div>
              <HourDistribution hours={data?.hours ?? new Array(24).fill(0)} color={SITE_COLOR} />
            </GlassPanel>
          </div>

          <GlassPanel className="mt-4 p-5">
            <div className="mb-2 flex items-center justify-between gap-4">
              <div className="text-[17px] font-semibold tracking-[-0.01em]">{t("sites.all")}</div>
              <label className="flex h-9 items-center gap-2 rounded-full bg-[var(--control-bg)] px-3 ring-1 ring-[var(--hairline)]">
                <Search size={15} className="text-[var(--text-3)]" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={t("sites.search")}
                  aria-label={t("sites.search")}
                  className="w-44 bg-transparent text-[14px] outline-none placeholder:text-[var(--text-3)]"
                />
              </label>
            </div>
            <ul>
              <AnimatePresence initial={false}>
                {list.map((s, i) => (
                  <SiteItem key={s.id} s={s} i={i} max={data?.sites[0]?.ms ?? 1} onIgnore={() => ignore.mutate({ id: s.id, ignored: true })} />
                ))}
              </AnimatePresence>
            </ul>
            <p className="mt-3 text-[12px] text-[var(--text-3)]">{t("sites.privacy")}</p>
          </GlassPanel>
        </>
      )}
    </>
  );
}
