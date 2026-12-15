import { useDeferredValue, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Search, Clock3, CalendarRange, LayoutGrid, Layers, ChevronRight, Gamepad2 } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { PeriodPicker } from "../components/PeriodPicker";
import { UsageChart } from "../components/UsageChart";
import { HourlyChart } from "../components/HourlyChart";
import { AppIcon } from "../components/AppIcon";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { useApps } from "../../hooks/useData";
import { useUi } from "../../store/ui";
import { rangeFor } from "../../lib/period";
import { formatDuration } from "../../lib/format";
import { isTauri } from "../../lib/tauri";
import type { AppRow } from "../../lib/api";

function Metric({ icon: Icon, label, children }: { icon: typeof Clock3; label: string; children: React.ReactNode }) {
  return (
    <GlassPanel className="p-4">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-2)]">
        <Icon size={15} /> {label}
      </div>
      <div className="mt-2 truncate text-[24px] leading-tight font-bold tracking-[-0.02em]">{children}</div>
    </GlassPanel>
  );
}

function CategoryChips({
  apps,
  value,
  onChange,
}: {
  apps: AppRow[];
  value: string | null;
  onChange: (v: string | null) => void;
}) {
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
    `inline-flex h-8 items-center gap-2 rounded-full px-3 text-[13px] font-medium transition-colors ${
      active ? "bg-[var(--text-1)] text-[var(--page-bg)]" : "bg-[var(--control-bg)] text-[var(--text-2)] hover:text-[var(--text-1)]"
    }`;
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={t("apps.categoryFilter")}>
      <button className={chip(value === null)} aria-pressed={value === null} onClick={() => onChange(null)}>
        {t("apps.all")}
      </button>
      {cats.map(([k, c]) => (
        <button key={k} className={chip(value === k)} aria-pressed={value === k} onClick={() => onChange(value === k ? null : k)}>
          <span className="h-2 w-2 rounded-full" style={{ background: c.color }} />
          {t(`categories.${k}`, { defaultValue: k })}
        </button>
      ))}
    </div>
  );
}

function AppList({ apps, total, liveId }: { apps: AppRow[]; total: number; liveId: number | null }) {
  const { t } = useTranslation();
  const max = apps[0]?.ms ?? 1;
  if (apps.length === 0) {
    return <p className="px-2 py-10 text-center text-[15px] text-[var(--text-2)]">{t("apps.nothing")}</p>;
  }
  return (
    <ul className="flex flex-col">
      {apps.map((a, i) => (
        <motion.li
          key={a.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 30, delay: Math.min(i, 12) * 0.02 }}
        >
          <Link
            to={`/apps/${a.id}`}
            className="group flex items-center gap-4 rounded-[16px] px-3 py-2.5 transition-colors hover:bg-[var(--control-bg)] focus-visible:bg-[var(--control-bg)]"
          >
            <span className="w-6 shrink-0 text-right text-[13px] text-[var(--text-3)] tabular-nums">{i + 1}</span>
            <AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={36} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[15px] font-semibold">{a.name}</span>
                {a.isGame && <Gamepad2 size={14} className="shrink-0 text-[var(--text-3)]" aria-label={t("apps.game")} />}
                {a.id === liveId && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#34c759]/15 px-1.5 py-px text-[11px] font-semibold text-[#1f8a3b] dark:text-[#4cd964]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> {t("overview.nowActive")}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--control-bg)]">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ background: a.color ?? "var(--accent)" }}
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(1.5, (a.ms / max) * 100)}%` }}
                    transition={{ type: "spring", stiffness: 120, damping: 22 }}
                  />
                </div>
                <span className="w-24 shrink-0 text-[12px] text-[var(--text-3)]">
                  {t(`categories.${a.category ?? "other"}`, { defaultValue: a.category ?? "" })}
                </span>
              </div>
            </div>
            <div className="w-28 shrink-0 text-right">
              <div className="text-[15px] font-semibold tabular-nums">{formatDuration(a.ms)}</div>
              <div className="text-[12px] text-[var(--text-3)] tabular-nums">
                {Math.round((a.ms / (total || 1)) * 1000) / 10}% · {t("apps.sessionsShort", { n: a.sessions })}
              </div>
            </div>
            <ChevronRight size={16} className="shrink-0 text-[var(--text-3)] opacity-0 transition-opacity group-hover:opacity-100" />
          </Link>
        </motion.li>
      ))}
    </ul>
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
      (a) =>
        (cat === null || (a.category ?? "other") === cat) &&
        (q === "" || a.name.toLowerCase().includes(q) || a.exeName.toLowerCase().includes(q)),
    );
  }, [data, cat, q]);

  const activeDays = data ? data.daily.filter((d) => d.ms > 0).length : 0;

  return (
    <>
      <PageHeader title={t("nav.apps")} subtitle={t("pages.apps")} right={<PeriodPicker />} />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Metric icon={Clock3} label={t("apps.total")}>
          {data ? <AnimatedNumber value={data.totalMs} format={formatDuration} /> : "—"}
        </Metric>
        <Metric icon={CalendarRange} label={t("apps.perDay")}>
          {data ? <AnimatedNumber value={activeDays ? data.totalMs / activeDays : 0} format={formatDuration} /> : "—"}
        </Metric>
        <Metric icon={LayoutGrid} label={t("apps.count")}>
          {data ? <AnimatedNumber value={data.apps.length} /> : "—"}
        </Metric>
        <Metric icon={Layers} label={t("apps.sessions")}>
          {data ? <AnimatedNumber value={data.apps.reduce((s, a) => s + a.sessions, 0)} /> : "—"}
        </Metric>
      </div>

      <GlassPanel className="mt-4 p-5">
        <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">
          {period === "today" ? t("overview.byHour") : t("apps.byDay")}
        </div>
        {data?.hourly ? (
          <HourlyChart today={data.hourly} yesterday={Array(24).fill(0)} />
        ) : (
          <UsageChart data={data?.daily ?? []} />
        )}
      </GlassPanel>

      <GlassPanel noGlare className="mt-4 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pt-2 pb-3">
          <CategoryChips apps={data?.apps ?? []} value={cat} onChange={setCat} />
          <label className="relative flex h-9 w-64 items-center">
            <Search size={16} className="pointer-events-none absolute left-3 text-[var(--text-3)]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("apps.search")}
              aria-label={t("apps.search")}
              className="h-full w-full rounded-[12px] bg-[var(--control-bg)] pr-3 pl-9 text-[14px] text-[var(--text-1)] ring-1 ring-transparent outline-none placeholder:text-[var(--text-3)] focus:ring-[var(--accent)]"
            />
          </label>
        </div>
        <AppList apps={filtered} total={data?.totalMs ?? 0} liveId={data?.liveAppId ?? null} />
      </GlassPanel>
    </>
  );
}
