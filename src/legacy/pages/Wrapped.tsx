import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { toPng } from "html-to-image";
import { X, ChevronLeft, ChevronRight, Download, Pause, Play, Check } from "lucide-react";
import { useReport } from "../../hooks/useData";
import { api, type Report } from "../../lib/api";
import { AppIcon } from "../components/AppIcon";
import { Cover } from "../components/Cover";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { formatDuration } from "../../lib/format";
import { parseDay } from "../../lib/period";
import { isTauri } from "../../lib/tauri";

const AUTO_MS = 8000;

type Slide = { key: string; bg: string; render: () => React.ReactNode };

const hours = (ms: number) => Math.round(ms / 3_600_000);

const PERSONA: Record<string, string> = {
  work: "work",
  study: "study",
  games: "games",
  social: "social",
  media: "media",
  other: "other",
};

function Big({ children }: { children: React.ReactNode }) {
  return <div className="text-[clamp(56px,9vw,120px)] leading-[0.95] font-extrabold tracking-[-0.045em]">{children}</div>;
}
function Kicker({ children }: { children: React.ReactNode }) {
  return <div className="mb-4 text-[15px] font-semibold tracking-[0.14em] text-white/80 uppercase">{children}</div>;
}
function Sub({ children }: { children: React.ReactNode }) {
  return <div className="mt-5 max-w-xl text-[20px] leading-snug font-medium text-white/90">{children}</div>;
}

function useSlides(r: Report | undefined, year: number): Slide[] {
  const { t, i18n } = useTranslation();
  return useMemo(() => {
    if (!r) return [];
    const s: Slide[] = [];
    const fmtDay = (k: string) => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long" }).format(parseDay(k));
    const monthName = (k: string) => {
      const [y, m] = k.split("-").map(Number);
      return new Intl.DateTimeFormat(i18n.language, { month: "long" }).format(new Date(y, m - 1, 1));
    };
    const topCat = r.categories[0]?.key ?? "other";
    const catTotal = r.categories.reduce((a, c) => a + c.ms, 0) || 1;
    const nightShare = r.totalMs ? r.nightMs / r.totalMs : 0;
    const chronotype = nightShare > 0.06 || (r.peakHour ?? 12) >= 21 ? "owl" : (r.peakHour ?? 12) < 12 ? "lark" : "day";

    s.push({
      key: "intro",
      bg: "radial-gradient(120% 90% at 10% 10%, #7c5cff 0%, transparent 60%), radial-gradient(100% 80% at 90% 90%, #ff4d94 0%, transparent 55%), #1a1033",
      render: () => (
        <>
          <Kicker>PC Stats Wrapped</Kicker>
          <Big>{year}</Big>
          <Sub>{t("wrapped.intro")}</Sub>
        </>
      ),
    });
    s.push({
      key: "total",
      bg: "linear-gradient(140deg,#4f46e5 0%,#7c5cff 50%,#c04cf0 100%)",
      render: () => (
        <>
          <Kicker>{t("wrapped.totalKicker")}</Kicker>
          <Big>
            <AnimatedNumber value={hours(r.totalMs)} /> {t("wrapped.h")}
          </Big>
          <Sub>{t("wrapped.totalSub", { days: (r.totalMs / 86_400_000).toFixed(1), avg: formatDuration(r.activeDays ? r.totalMs / r.activeDays : 0), active: r.activeDays })}</Sub>
        </>
      ),
    });
    if (r.topApps[0]) {
      const top = r.topApps[0];
      s.push({
        key: "app",
        bg: "linear-gradient(150deg,#0a84ff 0%,#5e5ce6 60%,#7c3aed 100%)",
        render: () => (
          <div className="grid w-full grid-cols-1 items-center gap-10 md:grid-cols-2">
            <div>
              <Kicker>{t("wrapped.appKicker")}</Kicker>
              <div className="mb-5 inline-block rounded-[28px] bg-white/20 p-3 shadow-2xl">
                <AppIcon id={top.id} name={top.name} color={top.color} hasIcon={top.hasIcon} size={96} />
              </div>
              <div className="text-[clamp(36px,5vw,64px)] leading-none font-extrabold tracking-[-0.035em]">{top.name}</div>
              <Sub>{t("wrapped.appSub", { h: hours(top.ms), p: Math.round((top.ms / (r.totalMs || 1)) * 100) })}</Sub>
            </div>
            <ol className="space-y-3">
              {r.topApps.slice(0, 5).map((a, i) => (
                <motion.li
                  key={a.id}
                  initial={{ opacity: 0, x: 24 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.25 + i * 0.08 }}
                  className="flex items-center gap-4 rounded-[18px] bg-white/12 px-4 py-3"
                >
                  <span className="w-6 text-[22px] font-bold text-white/70">{i + 1}</span>
                  <AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={36} />
                  <span className="flex-1 truncate text-[18px] font-semibold">{a.name}</span>
                  <span className="text-[16px] font-medium text-white/85 tabular-nums">{hours(a.ms)} {t("wrapped.h")}</span>
                </motion.li>
              ))}
            </ol>
          </div>
        ),
      });
    }
    s.push({
      key: "persona",
      bg: "linear-gradient(150deg,#ff4d94 0%,#c04cf0 55%,#5b6cff 100%)",
      render: () => (
        <>
          <Kicker>{t("wrapped.personaKicker")}</Kicker>
          <Big>{t(`wrapped.persona.${PERSONA[topCat] ?? "other"}`)}</Big>
          <Sub>{t("wrapped.personaSub", { cat: t(`categories.${topCat}`).toLowerCase(), p: Math.round(((r.categories[0]?.ms ?? 0) / catTotal) * 100) })}</Sub>
          <div className="mt-8 flex h-4 w-full max-w-2xl overflow-hidden rounded-full bg-white/15">
            {r.categories.map((c, i) => (
              <motion.div
                key={c.key}
                initial={{ width: 0 }}
                animate={{ width: `${(c.ms / catTotal) * 100}%` }}
                transition={{ delay: 0.2 + i * 0.08, type: "spring", stiffness: 90, damping: 20 }}
                style={{ background: c.color }}
              />
            ))}
          </div>
          <div className="mt-3 flex max-w-2xl flex-wrap gap-x-5 gap-y-1 text-[15px] text-white/85">
            {r.categories.map((c) => (
              <span key={c.key} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.color }} /> {t(`categories.${c.key}`)} {Math.round((c.ms / catTotal) * 100)}%
              </span>
            ))}
          </div>
        </>
      ),
    });
    if (r.topGame) {
      const g = r.topGame;
      s.push({
        key: "games",
        bg: "linear-gradient(150deg,#f0532a 0%,#ff8c2b 55%,#ffb347 100%)",
        render: () => (
          <>
            <Kicker>{t("wrapped.gamesKicker")}</Kicker>
            <Big>
              <AnimatedNumber value={hours(r.gamesMs)} /> {t("wrapped.h")}
            </Big>
            <Sub>{t("wrapped.gamesSub", { name: g.name, h: hours(g.ms), plays: r.gamePlays })}</Sub>
          </>
        ),
      });
    }
    if (r.topSite) {
      const st = r.topSite;
      s.push({
        key: "sites",
        bg: "linear-gradient(150deg,#00977f 0%,#1fbf7a 55%,#7be495 100%)",
        render: () => (
          <>
            <Kicker>{t("wrapped.sitesKicker")}</Kicker>
            <div className="text-[clamp(44px,7vw,96px)] leading-none font-extrabold tracking-[-0.04em]">{st.name}</div>
            <Sub>{t("wrapped.sitesSub", { h: hours(st.ms), visits: st.visits, total: hours(r.sitesMs) })}</Sub>
          </>
        ),
      });
    }
    if (r.topTrack) {
      const tr = r.topTrack;
      s.push({
        key: "music",
        bg: "linear-gradient(150deg,#7c3aed 0%,#c04cf0 50%,#ff4d94 100%)",
        render: () => (
          <div className="flex w-full flex-col items-start gap-10 md:flex-row md:items-center">
            <Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={220} radius={28} className="shadow-2xl" />
            <div className="min-w-0">
              <Kicker>{t("wrapped.musicKicker")}</Kicker>
              <div className="text-[clamp(36px,5vw,64px)] leading-none font-extrabold tracking-[-0.035em]">{tr.title}</div>
              <div className="mt-2 text-[22px] font-semibold text-white/85">{tr.artist}</div>
              <Sub>
                {t("wrapped.musicSub", { plays: tr.plays, h: hours(r.musicMs), total: r.musicPlays })}
                {r.topArtist && <> {t("wrapped.musicArtist", { artist: r.topArtist.name })}</>}
              </Sub>
            </div>
          </div>
        ),
      });
    }
    s.push({
      key: "rhythm",
      bg: chronotype === "owl" ? "linear-gradient(160deg,#0b1026 0%,#1e2a78 55%,#5b6cff 100%)" : "linear-gradient(160deg,#ff9f0a 0%,#ff6b6b 55%,#c04cf0 100%)",
      render: () => (
        <>
          <Kicker>{t("wrapped.rhythmKicker")}</Kicker>
          <Big>{t(`wrapped.chronotype.${chronotype}`)}</Big>
          <Sub>
            {r.peakHour != null && t("wrapped.peak", { h: `${String(r.peakHour).padStart(2, "0")}:00` })}{" "}
            {r.busiestDay && t("wrapped.busiest", { day: fmtDay(r.busiestDay.day), v: formatDuration(r.busiestDay.ms) })}{" "}
            {r.topMonth && t("wrapped.month", { m: monthName(r.topMonth[0]) })}{" "}
            {r.longestStreak > 1 && t("wrapped.streak", { count: r.longestStreak })}
          </Sub>
        </>
      ),
    });
    s.push({
      key: "summary",
      bg: "radial-gradient(120% 90% at 0% 0%, #7c5cff 0%, transparent 55%), radial-gradient(110% 90% at 100% 100%, #ff4d94 0%, transparent 55%), linear-gradient(135deg,#1a1033,#2a0f3a)",
      render: () => (
        <div className="w-full">
          <div className="mb-6 flex items-baseline justify-between">
            <div className="text-[28px] font-extrabold tracking-[-0.03em]">PC Stats Wrapped {year}</div>
            <div className="text-[15px] text-white/70">{t(`wrapped.persona.${PERSONA[topCat] ?? "other"}`)}</div>
          </div>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
            {[
              [t("wrapped.sumTotal"), `${hours(r.totalMs)} ${t("wrapped.h")}`],
              [t("wrapped.sumApp"), r.topApps[0]?.name ?? "—"],
              [t("wrapped.sumGame"), r.topGame?.name ?? "—"],
              [t("wrapped.sumSite"), r.topSite?.name ?? "—"],
              [t("wrapped.sumTrack"), r.topTrack ? `${r.topTrack.title}` : "—"],
              [t("wrapped.sumStreak"), t("reports.daysN", { count: r.longestStreak })],
            ].map(([k, v], i) => (
              <motion.div
                key={k}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 + i * 0.06 }}
                className="rounded-[22px] bg-white/10 p-5 ring-1 ring-white/15"
              >
                <div className="text-[13px] font-semibold tracking-wide text-white/65 uppercase">{k}</div>
                <div className="mt-1.5 truncate text-[24px] font-bold tracking-[-0.02em]">{v}</div>
              </motion.div>
            ))}
          </div>
        </div>
      ),
    });
    return s;
  }, [r, year, t, i18n.language]);
}

export default function Wrapped() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const { year: y } = useParams();
  const year = Number(y) || new Date().getFullYear();
  const range = useMemo(() => ({ from: `${year}-01-01`, to: `${year}-12-31` }), [year]);
  const { data } = useReport(range);
  const slides = useSlides(data, year);
  const [i, setI] = useState(0);
  const [dir, setDir] = useState(1);
  const reduce = useReducedMotion();
  const [auto, setAuto] = useState(!reduce);
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const n = slides.length;

  const go = useCallback(
    (d: number) => {
      setDir(d);
      setI((x) => Math.max(0, Math.min(n - 1, x + d)));
    },
    [n],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === " ") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Escape") nav(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, nav]);

  useEffect(() => {
    if (!auto || i >= n - 1) return;
    const id = setTimeout(() => go(1), AUTO_MS);
    return () => clearTimeout(id);
  }, [auto, i, n, go]);

  const exportPng = async () => {
    if (!stage.current) return;
    setSaving(true);
    try {
      const png = await toPng(stage.current, { pixelRatio: 2, cacheBust: true });
      const name = `pc-stats-wrapped-${year}-${slides[i].key}`;
      if (isTauri()) {
        setSaved(await api.savePng(name, png));
      } else {
        const a = document.createElement("a");
        a.href = png;
        a.download = `${name}.png`;
        a.click();
        setSaved(name);
      }
      setTimeout(() => setSaved(null), 4000);
    } finally {
      setSaving(false);
    }
  };

  const cur = slides[i];
  // Portal: the page transition wrapper uses transform/filter, which would trap `fixed`.
  return createPortal(
    <div className="fixed inset-0 z-40 flex flex-col bg-black text-white">
      <div data-tauri-drag-region className="flex items-center gap-3 px-5 pt-4 pb-2 [html.mac_&]:pt-11">
        <div className="flex flex-1 gap-1.5" data-tauri-drag-region>
          {slides.map((s, k) => (
            <div key={s.key} className="h-1 flex-1 overflow-hidden rounded-full bg-white/20">
              <motion.div
                key={`${s.key}-${k === i}-${auto}`}
                className="h-full bg-white"
                initial={{ width: k === i && auto && i < n - 1 ? "0%" : k <= i ? "100%" : "0%" }}
                animate={{ width: k <= i ? "100%" : "0%" }}
                transition={k === i && auto && i < n - 1 ? { duration: AUTO_MS / 1000, ease: "linear" } : { duration: 0 }}
              />
            </div>
          ))}
        </div>
        <button onClick={() => setAuto(!auto)} aria-label={auto ? t("wrapped.pause") : t("wrapped.play")} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          {auto ? <Pause size={16} /> : <Play size={16} />}
        </button>
        <button onClick={() => nav(-1)} aria-label={t("wrapped.close")} className="grid h-9 w-9 place-items-center rounded-full bg-white/10 hover:bg-white/20">
          <X size={18} />
        </button>
      </div>

      <div className="relative flex-1 overflow-hidden px-5 pb-5">
        {!data && <div className="grid h-full place-items-center text-white/70">{t("wrapped.loading")}</div>}
        {data && data.totalMs === 0 && <div className="grid h-full place-items-center text-[18px] text-white/80">{t("wrapped.empty", { year })}</div>}
        {cur && data && data.totalMs > 0 && (
          <AnimatePresence mode="popLayout" custom={dir} initial={false}>
            <motion.div
              key={cur.key}
              ref={stage}
              custom={dir}
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: dir * 80, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, x: dir * -80, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 220, damping: 28 }}
              className="flex h-full w-full items-center overflow-hidden rounded-[32px] px-[clamp(28px,6vw,96px)] py-12"
              style={{ background: cur.bg }}
            >
              <div className="w-full">{cur.render()}</div>
              <div className="pointer-events-none absolute right-8 bottom-6 text-[13px] font-semibold tracking-wide text-white/55">PC Stats · {year}</div>
            </motion.div>
          </AnimatePresence>
        )}
        {/* tap zones */}
        <button aria-label={t("reports.prev")} onClick={() => go(-1)} className="absolute top-0 left-0 h-full w-[18%] cursor-w-resize opacity-0" />
        <button aria-label={t("reports.next")} onClick={() => go(1)} className="absolute top-0 right-0 h-full w-[18%] cursor-e-resize opacity-0" />
      </div>

      <div className="flex items-center justify-center gap-3 pb-5">
        <button onClick={() => go(-1)} disabled={i === 0} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30" aria-label={t("reports.prev")}>
          <ChevronLeft size={18} />
        </button>
        <button
          onClick={() => void exportPng()}
          disabled={!cur || saving}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[15px] font-semibold text-black shadow-lg disabled:opacity-60"
        >
          {saved ? <Check size={16} /> : <Download size={16} />} {saved ? t("wrapped.saved") : t("wrapped.save")}
        </button>
        <button onClick={() => go(1)} disabled={i >= n - 1} className="grid h-10 w-10 place-items-center rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-30" aria-label={t("reports.next")}>
          <ChevronRight size={18} />
        </button>
      </div>
      {saved && isTauri() && <div className="pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-4 py-2 text-[13px] backdrop-blur">{saved}</div>}
    </div>,
    document.body,
  );
}
