import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Gamepad2, Crown, Rocket, Trophy, Library, Timer, CalendarDays } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { PeriodPicker } from "../components/PeriodPicker";
import { UsageChart } from "../components/UsageChart";
import { AppIcon } from "../components/AppIcon";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { useGlare } from "../hooks/useGlare";
import { useGames } from "../hooks/useData";
import { useUi } from "../store/ui";
import { rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";
import { isTauri } from "../lib/tauri";
import type { GameRow, GamesSummary } from "../lib/api";

const GAME_COLOR = "#ff7a45";
const HERO = "linear-gradient(135deg,#f0532a 0%,#ff8c2b 55%,#ffb347 100%)";

function Metric({ icon: Icon, label, value, hint }: { icon: typeof Gamepad2; label: string; value: React.ReactNode; hint?: string }) {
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

/** The favourite game as a big gradient hero card. */
function Favourite({ g, data }: { g: GameRow; data: GamesSummary }) {
  const { t } = useTranslation();
  const glare = useGlare<HTMLAnchorElement>();
  const share = data.totalMs ? g.ms / data.totalMs : 0;
  return (
    <Link
      to={`/apps/${g.id}`}
      ref={glare.ref}
      onPointerMove={glare.onPointerMove}
      onPointerEnter={glare.onPointerEnter}
      onPointerLeave={glare.onPointerLeave}
      className="glass col-span-2 row-span-2 flex flex-col justify-between overflow-hidden p-6 text-white"
      style={{ background: HERO, ["--glass-glare" as string]: "rgba(255,255,255,0.35)", ["--glass-edge-hi" as string]: "rgba(255,255,255,0.7)" }}
    >
      <div className="flex items-center gap-2 text-[13px] font-semibold tracking-wide text-white/90 uppercase">
        <Crown size={16} strokeWidth={2.4} /> {t("games.favourite")}
      </div>
      <div className="mt-6 flex items-center gap-5">
        <div className="rounded-[22px] bg-white/20 p-2.5 shadow-lg backdrop-blur">
          <AppIcon id={g.id} name={g.name} color="#ff7a45" hasIcon={g.hasIcon} size={72} />
        </div>
        <div className="min-w-0">
          <div className="truncate text-[32px] leading-tight font-bold tracking-[-0.02em] [text-shadow:0_1px_12px_rgba(0,0,0,0.15)]">
            {g.name}
          </div>
          <div className="mt-1 text-[16px] font-medium text-white/90">
            <AnimatedNumber value={g.ms} format={formatDuration} /> · {t("games.ofGaming", { p: Math.round(share * 100) })}
          </div>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-3 gap-3 text-[13px]">
        <div>
          <div className="text-white/75">{t("games.plays")}</div>
          <div className="text-[18px] font-semibold tabular-nums">{g.plays}</div>
        </div>
        <div>
          <div className="text-white/75">{t("detail.longest")}</div>
          <div className="text-[18px] font-semibold tabular-nums">{formatDuration(g.longestMs)}</div>
        </div>
        <div>
          <div className="text-white/75">{t("detail.daysActive")}</div>
          <div className="text-[18px] font-semibold tabular-nums">{g.daysActive}</div>
        </div>
      </div>
    </Link>
  );
}

function GameTile({ g, i, max, live }: { g: GameRow; i: number; max: number; live: boolean }) {
  const { t, i18n } = useTranslation();
  const last = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" }).format(g.lastPlayed);
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 260, damping: 26, delay: Math.min(i, 12) * 0.03 }}
      whileHover={{ y: -3 }}
    >
      <Link to={`/apps/${g.id}`} className="block h-full">
        <GlassPanel className="h-full p-4">
          <div className="flex items-start gap-3">
            <AppIcon id={g.id} name={g.name} color={GAME_COLOR} hasIcon={g.hasIcon} size={48} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="truncate text-[15px] font-semibold">{g.name}</span>
                {live && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#34c759]/15 px-1.5 py-px text-[11px] font-semibold text-[#1f8a3b] dark:text-[#4cd964]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> {t("overview.nowActive")}
                  </span>
                )}
              </div>
              <div className="mt-0.5 text-[12px] text-[var(--text-3)]">
                {g.source ? t(`games.source.${g.source}`, { defaultValue: g.source }) : ""} · {t("games.last", { date: last })}
              </div>
            </div>
            <div className="text-right text-[18px] font-bold tracking-[-0.01em] tabular-nums">{formatDuration(g.ms)}</div>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[var(--control-bg)]">
            <motion.div
              className="h-full rounded-full bg-gradient-to-r from-[#f0532a] to-[#ffb347]"
              initial={{ width: 0 }}
              animate={{ width: `${Math.max(2, (g.ms / (max || 1)) * 100)}%` }}
              transition={{ type: "spring", stiffness: 120, damping: 22 }}
            />
          </div>
          <div className="mt-3 flex justify-between text-[12px] text-[var(--text-2)]">
            <span className="flex items-center gap-1">
              <Rocket size={13} /> {t("games.playsN", { n: g.plays })}
            </span>
            <span className="flex items-center gap-1">
              <Trophy size={13} /> {formatDuration(g.longestMs)}
            </span>
            <span className="flex items-center gap-1">
              <CalendarDays size={13} /> {t("games.daysN", { n: g.daysActive })}
            </span>
          </div>
        </GlassPanel>
      </Link>
    </motion.div>
  );
}

export default function Games() {
  const { t, i18n } = useTranslation();
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data } = useGames(range);
  const fav = data?.games[0];
  const share = data && data.screenMs ? data.totalMs / data.screenMs : 0;
  const longestDate = data?.longest
    ? new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long" }).format(data.longest.startMs)
    : "";

  return (
    <>
      <PageHeader title={t("nav.games")} subtitle={t("pages.games")} right={<PeriodPicker />} />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}

      {data && data.games.length === 0 ? (
        <GlassPanel className="flex flex-col items-center gap-3 px-8 py-16 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-[18px] text-white shadow-lg" style={{ background: HERO }}>
            <Gamepad2 size={26} />
          </div>
          <div className="text-[20px] font-semibold tracking-[-0.015em]">{t("games.emptyTitle")}</div>
          <p className="max-w-md text-[15px] text-[var(--text-2)]">{t("games.emptyHint")}</p>
        </GlassPanel>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {fav && data ? <Favourite g={fav} data={data} /> : <GlassPanel className="col-span-2 row-span-2 min-h-[220px]" />}
            <Metric
              icon={Gamepad2}
              label={t("games.total")}
              value={data ? <AnimatedNumber value={data.totalMs} format={formatDuration} /> : "—"}
              hint={data ? t("games.shareOfScreen", { p: Math.round(share * 100) }) : undefined}
            />
            <Metric icon={Rocket} label={t("games.plays")} value={data ? <AnimatedNumber value={data.plays} /> : "—"} hint={t("games.playsHint")} />
            <Metric
              icon={Timer}
              label={t("games.longest")}
              value={data?.longest ? formatDuration(data.longest.ms) : "—"}
              hint={data?.longest ? `${data.longest.name} · ${longestDate}` : undefined}
            />
            <Metric icon={Library} label={t("games.count")} value={data ? <AnimatedNumber value={data.games.length} /> : "—"} />
          </div>

          <GlassPanel className="mt-4 p-5">
            <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("games.byDay")}</div>
            <UsageChart data={data?.daily ?? []} color={GAME_COLOR} />
          </GlassPanel>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
            {data?.games.map((g, i) => (
              <GameTile key={g.id} g={g} i={i} max={data.games[0].ms} live={g.id === data.liveGameId} />
            ))}
          </div>
        </>
      )}
    </>
  );
}
