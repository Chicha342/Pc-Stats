import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  TrendingDown,
  CalendarDays,
  Timer,
  Clock3,
  Flame,
  Unlock,
  Gamepad2,
  Globe,
  Music2,
  Sparkles,
} from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { Segmented } from "../components/Segmented";
import { UsageChart } from "../components/UsageChart";
import { HourDistribution } from "../components/HourDistribution";
import { AppIcon } from "../components/AppIcon";
import { Cover } from "../components/Cover";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { useReport } from "../../hooks/useData";
import { reportLabel, reportRange, type ReportKind } from "../../lib/reportPeriod";
import { formatDuration } from "../../lib/format";
import { parseDay } from "../../lib/period";
import { isTauri } from "../../lib/tauri";

const HERO = "linear-gradient(135deg,#4f46e5 0%,#7c5cff 45%,#c04cf0 100%)";

function Highlight({ icon: Icon, label, value, hint }: { icon: typeof Timer; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <GlassPanel className="p-4">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-2)]">
        <Icon size={15} /> {label}
      </div>
      <div className="mt-2 truncate text-[20px] leading-tight font-bold tracking-[-0.02em]">{value}</div>
      {hint && <div className="mt-1 truncate text-[12px] text-[var(--text-3)]">{hint}</div>}
    </GlassPanel>
  );
}

function WeekdayBars({ values }: { values: number[] }) {
  const { i18n } = useTranslation();
  const max = Math.max(1, ...values);
  const names = Array.from({ length: 7 }, (_, i) =>
    new Intl.DateTimeFormat(i18n.language, { weekday: "short" }).format(new Date(2024, 0, 1 + i)),
  );
  return (
    <div className="flex min-h-[150px] flex-1 items-stretch gap-3">
      {values.map((v, i) => (
        <div key={i} className="flex flex-1 flex-col items-center gap-2">
          <div className="relative w-full flex-1">
            <motion.div
              title={formatDuration(v)}
              className="absolute inset-x-0 bottom-0 rounded-[8px] bg-gradient-to-t from-[#5b6cff] to-[#a855f7]"
              initial={{ height: 0 }}
              animate={{ height: `${(v / max) * 100}%` }}
              transition={{ type: "spring", stiffness: 140, damping: 22, delay: i * 0.03 }}
            />
          </div>
          <span className="text-[12px] text-[var(--text-3)] capitalize">{names[i]}</span>
        </div>
      ))}
    </div>
  );
}

function Extra({ icon: Icon, label, gradient, children }: { icon: typeof Timer; label: string; gradient: string; children: React.ReactNode }) {
  return (
    <GlassPanel className="flex grow items-center gap-4 p-4">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-white shadow-md" style={{ background: gradient }}>
        <Icon size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-[13px] font-medium text-[var(--text-2)]">{label}</div>
        {children}
      </div>
    </GlassPanel>
  );
}

export default function Reports() {
  const { t, i18n } = useTranslation();
  const [kind, setKind] = useState<ReportKind>("week");
  const [offset, setOffset] = useState(0);
  const { range, from, to } = useMemo(() => reportRange(kind, offset), [kind, offset]);
  const { data: r } = useReport(range);
  const fmtDay = (k: string) => new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "long" }).format(parseDay(k));

  const diff = r && r.prevTotalMs > 0 ? (r.totalMs - r.prevTotalMs) / r.prevTotalMs : null;
  const avg = r && r.activeDays > 0 ? r.totalMs / r.activeDays : 0;
  const catTotal = r?.categories.reduce((a, c) => a + c.ms, 0) ?? 0;
  const monthName = (k: string) => {
    const [y, m] = k.split("-").map(Number);
    return new Intl.DateTimeFormat(i18n.language, { month: "long" }).format(new Date(y, m - 1, 1));
  };

  return (
    <>
      <PageHeader
        title={t("nav.reports")}
        subtitle={t("pages.reports")}
        right={
          <Segmented<ReportKind>
            label={t("reports.kind")}
            value={kind}
            onChange={(k) => {
              setKind(k);
              setOffset(0);
            }}
            options={(["day", "week", "month", "year"] as const).map((k) => ({ value: k, label: t(`reports.${k}`) }))}
          />
        }
      />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}

      <div className="mb-4 flex items-center gap-2">
        <button
          onClick={() => setOffset(offset - 1)}
          aria-label={t("reports.prev")}
          className="grid h-9 w-9 place-items-center rounded-full bg-[var(--control-bg)] ring-1 ring-[var(--hairline)] hover:bg-[var(--glass-bg-strong)]"
        >
          <ChevronLeft size={18} />
        </button>
        <div className="min-w-56 text-center text-[17px] font-semibold tracking-[-0.01em]">{reportLabel(kind, from, to, i18n.language)}</div>
        <button
          onClick={() => setOffset(offset + 1)}
          disabled={offset >= 0}
          aria-label={t("reports.next")}
          className="grid h-9 w-9 place-items-center rounded-full bg-[var(--control-bg)] ring-1 ring-[var(--hairline)] hover:bg-[var(--glass-bg-strong)] disabled:opacity-35"
        >
          <ChevronRight size={18} />
        </button>
        {offset !== 0 && (
          <button onClick={() => setOffset(0)} className="ml-1 text-[14px] font-medium text-[var(--accent)]">
            {t("reports.current")}
          </button>
        )}
        {kind === "year" && r && r.totalMs > 0 && (
          <Link
            to={`/wrapped/${from.getFullYear()}`}
            className="ml-auto inline-flex h-9 items-center gap-2 rounded-full px-4 text-[14px] font-semibold text-white shadow-lg"
            style={{ background: HERO }}
          >
            <Sparkles size={15} /> {t("reports.wrapped", { year: from.getFullYear() })}
          </Link>
        )}
      </div>

      {/* Hero */}
      <div className="glass relative overflow-hidden p-6 text-white" style={{ background: HERO }}>
        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <div>
            <div className="text-[13px] font-semibold tracking-wide text-white/80 uppercase">{t("reports.screenTime")}</div>
            <div className="mt-1 text-[40px] leading-none font-bold tracking-[-0.03em]">
              {r ? <AnimatedNumber value={r.totalMs} format={formatDuration} /> : "—"}
            </div>
            {diff !== null && (
              <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-1 text-[13px] font-medium">
                {diff >= 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
                {t(diff >= 0 ? "reports.more" : "reports.less", { p: Math.abs(Math.round(diff * 100)) })}
              </div>
            )}
          </div>
          <div>
            <div className="text-[13px] font-semibold tracking-wide text-white/80 uppercase">{t("reports.avg")}</div>
            <div className="mt-1 text-[28px] font-bold tracking-[-0.02em]">{r ? formatDuration(avg) : "—"}</div>
            <div className="text-[13px] text-white/80">{r ? t("reports.activeDays", { a: r.activeDays, d: r.days }) : ""}</div>
          </div>
          <div>
            <div className="text-[13px] font-semibold tracking-wide text-white/80 uppercase">{t("reports.apps")}</div>
            <div className="mt-1 text-[28px] font-bold tracking-[-0.02em]">{r?.distinctApps ?? "—"}</div>
            <div className="text-[13px] text-white/80">{r?.topApps[0] ? t("reports.mostlyIn", { name: r.topApps[0].name }) : ""}</div>
          </div>
        </div>
      </div>

      {/* Highlights */}
      <div className="mt-4 grid grid-cols-2 gap-4 max-xl:[&>*:last-child]:col-span-2 xl:grid-cols-5">
        <Highlight
          icon={CalendarDays}
          label={t("reports.busiestDay")}
          value={r?.busiestDay ? fmtDay(r.busiestDay.day) : "—"}
          hint={r?.busiestDay ? formatDuration(r.busiestDay.ms) : undefined}
        />
        <Highlight
          icon={Timer}
          label={t("reports.longestSession")}
          value={r?.longestSession ? formatDuration(r.longestSession.ms) : "—"}
          hint={r?.longestSession?.app.name}
        />
        <Highlight
          icon={Clock3}
          label={t("reports.peakHour")}
          value={r?.peakHour != null ? `${String(r.peakHour).padStart(2, "0")}:00–${String((r.peakHour + 1) % 24).padStart(2, "0")}:00` : "—"}
          hint={r && r.nightMs > 0 ? t("reports.night", { v: formatDuration(r.nightMs) }) : undefined}
        />
        <Highlight
          icon={Flame}
          label={t("reports.streak")}
          value={r ? t("reports.daysN", { count: r.longestStreak }) : "—"}
          hint={t("reports.streakHint")}
        />
        <Highlight
          icon={Unlock}
          label={t("overview.unlocks")}
          value={r?.unlocks ?? "—"}
          hint={r?.topMonth ? t("reports.topMonth", { m: monthName(r.topMonth[0]) }) : undefined}
        />
      </div>

      {/* Charts */}
      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
        <GlassPanel className="flex flex-col p-5 xl:col-span-3">
          <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{r && r.days > 1 ? t("reports.byDay") : t("reports.byHour")}</div>
          {r && r.days > 1 ? <UsageChart data={r.daily} /> : <HourDistribution hours={r?.byHour ?? new Array(24).fill(0)} height={220} />}
        </GlassPanel>
        <GlassPanel className="flex flex-col p-5 xl:col-span-2">
          <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{r && r.days >= 14 ? t("reports.byWeekday") : t("reports.byHour")}</div>
          {r && r.days >= 14 ? <WeekdayBars values={r.byWeekday} /> : <HourDistribution hours={r?.byHour ?? new Array(24).fill(0)} />}
        </GlassPanel>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
        <GlassPanel className="flex flex-col p-5 xl:col-span-3">
          <div className="mb-2 text-[17px] font-semibold tracking-[-0.01em]">{t("reports.topApps")}</div>
          <ol className="flex flex-1 flex-col">
            {r?.topApps.map((a, i) => (
              <li key={a.id} className="flex grow items-center gap-3 border-t border-[var(--hairline)] py-2.5 first:border-t-0">
                <span className="w-5 text-right text-[13px] text-[var(--text-3)] tabular-nums">{i + 1}</span>
                <AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={32} />
                <Link to={`/apps/${a.id}`} className="min-w-0 flex-1 truncate text-[15px] font-medium hover:underline">
                  {a.name}
                </Link>
                <div className="hidden h-1.5 w-40 overflow-hidden rounded-full bg-[var(--control-bg)] md:block">
                  <div className="h-full rounded-full" style={{ width: `${(a.ms / (r.topApps[0]?.ms || 1)) * 100}%`, background: a.color ?? "var(--accent)" }} />
                </div>
                <span className="w-24 text-right text-[14px] font-semibold tabular-nums">{formatDuration(a.ms)}</span>
              </li>
            ))}
          </ol>
        </GlassPanel>
        <div className="flex flex-col gap-4 xl:col-span-2">
          <GlassPanel className="flex grow flex-col p-5">
            <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("overview.categories")}</div>
            <div className="flex h-3 overflow-hidden rounded-full bg-[var(--control-bg)]">
              {r?.categories.map((c) => (
                <div key={c.key} style={{ width: `${(c.ms / (catTotal || 1)) * 100}%`, background: c.color }} />
              ))}
            </div>
            <ul className="mt-3 flex grow flex-col justify-between gap-2">
              {r?.categories.map((c) => (
                <li key={c.key} className="flex items-center gap-2 text-[14px]">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} />
                  <span className="flex-1">{t(`categories.${c.key}`)}</span>
                  <span className="text-[var(--text-2)] tabular-nums">{formatDuration(c.ms)}</span>
                </li>
              ))}
            </ul>
          </GlassPanel>
          <Extra icon={Gamepad2} label={t("reports.games")} gradient="linear-gradient(135deg,#f0532a,#ff8c2b)">
            <div className="truncate text-[16px] font-semibold">{r?.topGame?.name ?? "—"}</div>
            <div className="text-[12px] text-[var(--text-3)]">
              {r && r.gamesMs > 0 ? `${formatDuration(r.gamesMs)} · ${t("games.playsN", { n: r.gamePlays })}` : t("reports.none")}
            </div>
          </Extra>
          <Extra icon={Globe} label={t("reports.sites")} gradient="linear-gradient(135deg,#00977f,#1fbf7a)">
            <div className="truncate text-[16px] font-semibold">{r?.topSite?.name ?? "—"}</div>
            <div className="text-[12px] text-[var(--text-3)]">{r && r.sitesMs > 0 ? formatDuration(r.sitesMs) : t("reports.none")}</div>
          </Extra>
          <Extra icon={Music2} label={t("reports.music")} gradient="linear-gradient(135deg,#7c3aed,#ff4d94)">
            <div className="flex items-center gap-2">
              {r?.topTrack && <Cover id={r.topTrack.id} seed={r.topTrack.title} hasCover={r.topTrack.hasCover} size={22} radius={5} />}
              <div className="truncate text-[16px] font-semibold">
                {r?.topTrack ? `${r.topTrack.title}${r.topTrack.artist ? ` — ${r.topTrack.artist}` : ""}` : "—"}
              </div>
            </div>
            <div className="text-[12px] text-[var(--text-3)]">
              {r && r.musicMs > 0 ? `${formatDuration(r.musicMs)} · ${t("music.playsN", { count: r.musicPlays })}` : t("reports.none")}
            </div>
          </Extra>
        </div>
      </div>
    </>
  );
}
