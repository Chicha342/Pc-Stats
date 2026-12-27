import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { toPng } from "html-to-image";
import { X, ChevronLeft, ChevronRight, Download, Pause, Play, Check } from "lucide-react";
import { useReport } from "../hooks/useData";
import { api, type Report } from "../lib/api";
import { AppIcon } from "../components/AppIcon";
import { Cover } from "../components/Cover";
import { Reading } from "../components/Reading";
import { formatDuration } from "../lib/format";
import { parseDay } from "../lib/period";
import { isTauri } from "../lib/tauri";

const AUTO_MS = 8000;

/** `level` is the share (0..1) the slide tells about: that much of the window is filled. */
type Slide = { key: string; level: number; scale?: boolean; render: () => React.ReactNode };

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
  return <div className="t-reading !text-[clamp(64px,13vw,200px)]">{children}</div>;
}
function Name({ children }: { children: React.ReactNode }) {
  return <div className="t-name !text-[clamp(40px,7vw,104px)] !leading-none">{children}</div>;
}
function Kicker({ children }: { children: React.ReactNode }) {
  return <div className="t-value mb-5">{children}</div>;
}
function Sub({ children }: { children: React.ReactNode }) {
  return <div className="mt-6 max-w-2xl text-[20px] leading-snug">{children}</div>;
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
      level: 1,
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
      level: r.totalMs / ((r.days || 1) * 86_400_000), scale: true,
      render: () => (
        <>
          <Kicker>{t("wrapped.totalKicker")}</Kicker>
          <Big>
            <Reading value={hours(r.totalMs)} /> {t("wrapped.h")}
          </Big>
          <Sub>{t("wrapped.totalSub", { days: (r.totalMs / 86_400_000).toFixed(1), avg: formatDuration(r.activeDays ? r.totalMs / r.activeDays : 0), active: r.activeDays })}</Sub>
        </>
      ),
    });
    if (r.topApps[0]) {
      const top = r.topApps[0];
      s.push({
        key: "app",
        level: top.ms / (r.totalMs || 1), scale: true,
        render: () => (
          <div className="grid w-full grid-cols-1 items-center gap-10 md:grid-cols-2">
            <div>
              <Kicker>{t("wrapped.appKicker")}</Kicker>
              <div className="mb-5">
                <AppIcon id={top.id} name={top.name} color={top.color} hasIcon={top.hasIcon} size={96} />
              </div>
              <Name>{top.name}</Name>
              <Sub>{t("wrapped.appSub", { h: hours(top.ms), p: Math.round((top.ms / (r.totalMs || 1)) * 100) })}</Sub>
            </div>
            <ol className="flex flex-col gap-5">
              {r.topApps.slice(0, 5).map((a, i) => (
                <li key={a.id} className="flex items-center gap-4">
                  <span className="t-num w-5 text-[17px]">{i + 1}</span>
                  <AppIcon id={a.id} name={a.name} color={a.color} hasIcon={a.hasIcon} size={36} />
                  <span className="flex-1 truncate text-[19px] font-semibold">{a.name}</span>
                  <span className="t-value">{hours(a.ms)} {t("wrapped.h")}</span>
                </li>
              ))}
            </ol>
          </div>
        ),
      });
    }
    s.push({
      key: "persona",
      level: (r.categories[0]?.ms ?? 0) / catTotal, scale: true,
      render: () => (
        <>
          <Kicker>{t("wrapped.personaKicker")}</Kicker>
          <Big>{t(`wrapped.persona.${PERSONA[topCat] ?? "other"}`)}</Big>
          <Sub>{t("wrapped.personaSub", { cat: t(`categories.${topCat}`).toLowerCase(), p: Math.round(((r.categories[0]?.ms ?? 0) / catTotal) * 100) })}</Sub>
          <div className="mt-9 flex h-5 w-full max-w-2xl gap-[2px] overflow-hidden rounded-[6px]">
            {r.categories.map((c) => (
              <div key={c.key} style={{ flex: `${c.ms} 0 0px`, background: c.color }} />
            ))}
          </div>
          <div className="mt-4 flex max-w-2xl flex-wrap gap-x-6 gap-y-1.5 text-[16px]">
            {r.categories.map((c) => (
              <span key={c.key} className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-full ring-1 ring-white/60" style={{ background: c.color }} /> {t(`categories.${c.key}`)} {Math.round((c.ms / catTotal) * 100)}%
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
        level: r.gamesMs / (r.totalMs || 1), scale: true,
        render: () => (
          <>
            <Kicker>{t("wrapped.gamesKicker")}</Kicker>
            <Big>
              <Reading value={hours(r.gamesMs)} /> {t("wrapped.h")}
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
        level: r.sitesMs / (r.totalMs || 1), scale: true,
        render: () => (
          <>
            <Kicker>{t("wrapped.sitesKicker")}</Kicker>
            <Name>{st.name}</Name>
            <Sub>{t("wrapped.sitesSub", { h: hours(st.ms), visits: st.visits, total: hours(r.sitesMs) })}</Sub>
          </>
        ),
      });
    }
    if (r.topTrack) {
      const tr = r.topTrack;
      s.push({
        key: "music",
        level: Math.min(1, r.musicMs / (r.totalMs || 1)), scale: true,
        render: () => (
          <div className="flex w-full flex-col items-start gap-10 md:flex-row md:items-center">
            <Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={240} radius={20} />
            <div className="min-w-0">
              <Kicker>{t("wrapped.musicKicker")}</Kicker>
              <Name>{tr.title}</Name>
              <div className="t-value mt-3">{tr.artist}</div>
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
      level: (r.busiestDay?.ms ?? 0) / 86_400_000, scale: true,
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
      level: 1,
      render: () => (
        <div className="w-full">
          <div className="mb-14 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
            <Name>PC Stats Wrapped {year}</Name>
            <div className="t-value">{t(`wrapped.persona.${PERSONA[topCat] ?? "other"}`)}</div>
          </div>
          <dl className="grid grid-cols-2 gap-x-12 gap-y-10 md:grid-cols-3">
            {[
              [t("wrapped.sumTotal"), `${hours(r.totalMs)} ${t("wrapped.h")}`],
              [t("wrapped.sumApp"), r.topApps[0]?.name ?? "—"],
              [t("wrapped.sumGame"), r.topGame?.name ?? "—"],
              [t("wrapped.sumSite"), r.topSite?.name ?? "—"],
              [t("wrapped.sumTrack"), r.topTrack ? `${r.topTrack.title}` : "—"],
              [t("wrapped.sumStreak"), t("reports.daysN", { count: r.longestStreak })],
            ].map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-[16px]">{k}</dt>
                <dd className="t-name mt-1 truncate !text-[clamp(26px,3vw,44px)]">{v}</dd>
              </div>
            ))}
          </dl>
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
  const reduce = useReducedMotion();
  const [auto, setAuto] = useState(!reduce);
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const n = slides.length;

  const go = useCallback(
    (d: number) => {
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
  // Portal: the slide covers the whole window, the dock included.
  return createPortal(
    <div className="wrapped fixed inset-0 z-40 overflow-hidden bg-ground text-ink">
      {/* Everything inside the stage goes into the PNG; controls stay outside. */}
      <div ref={stage} className="absolute inset-0 flex items-center overflow-hidden bg-ground px-[clamp(28px,7vw,120px)] pt-20 pb-28">
        {cur && data && data.totalMs > 0 && (
          <>
            <motion.div
              aria-hidden
              className="absolute inset-x-0 bottom-0 bg-liquid"
              initial={{ height: "0%" }}
              animate={{ height: `${cur.level * 100}%` }}
              transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 110, damping: 21 }}
            >
              <span className="absolute inset-x-0 top-0 h-[3px] bg-meniscus" />
              {cur.scale && (
                <span className={`t-value absolute right-11 leading-none ${cur.level > 0.85 ? "top-3" : "bottom-full mb-2"}`}>{Math.round(cur.level * 100)}%</span>
              )}
            </motion.div>
            {cur.scale && <LevelScale />}
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={cur.key} className="relative w-full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.22 }}>
                {cur.render()}
              </motion.div>
            </AnimatePresence>
            <div className="t-num absolute bottom-9 left-[clamp(28px,7vw,120px)] text-[15px]">PC Stats, {year}</div>
          </>
        )}
      </div>

      {!data && <div className="absolute inset-0 grid place-items-center text-[17px]">{t("wrapped.loading")}</div>}
      {data && data.totalMs === 0 && (
        <div className="absolute inset-0 grid place-items-center px-8">
          <div className="max-w-[520px]">
            <p className="text-[28px] leading-tight font-semibold">{t("wrapped.empty", { year })}</p>
            <p className="mt-3 text-[17px]">{t("empty.wrapped")}</p>
            <Link to="/reports" className="btn btn-liquid relative z-10 mt-6">
              {t("empty.wrappedBack")}
            </Link>
          </div>
        </div>
      )}

      {/* tap zones */}
      <button tabIndex={-1} aria-label={t("reports.prev")} onClick={() => go(-1)} className="absolute top-0 left-0 h-full w-[18%] cursor-w-resize opacity-0" />
      <button tabIndex={-1} aria-label={t("reports.next")} onClick={() => go(1)} className="absolute top-0 right-0 h-full w-[18%] cursor-e-resize opacity-0" />

      <div data-tauri-drag-region className="absolute inset-x-0 top-0 flex items-center gap-2 px-6 pt-4 pb-2 [html.mac_&]:pt-11">
        <div className="flex flex-1 gap-1.5" data-tauri-drag-region>
          {slides.map((s, k) => (
            <div key={s.key} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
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
        <button onClick={() => setAuto(!auto)} aria-label={auto ? t("wrapped.pause") : t("wrapped.play")} title={auto ? t("wrapped.pause") : t("wrapped.play")} className="icon-btn !text-white">
          {auto ? <Pause size={18} /> : <Play size={18} />}
        </button>
        <button onClick={() => nav(-1)} aria-label={t("wrapped.close")} title={t("wrapped.close")} className="icon-btn !text-white">
          <X size={20} />
        </button>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-5 flex flex-col items-center gap-3">
        {saved && isTauri() && <div className="max-w-[80vw] truncate rounded-full bg-ground px-4 py-2 text-[13px]">{saved}</div>}
        <div className="glass rounded-[28px] pointer-events-auto flex items-center gap-1 p-1.5">
          <button onClick={() => go(-1)} disabled={i === 0} className="icon-btn !h-11 !w-11 !rounded-[22px] !text-ink" aria-label={t("reports.prev")} title={t("reports.prev")}>
            <ChevronLeft size={20} />
          </button>
          <button onClick={() => void exportPng()} disabled={!cur || saving} className="btn !h-11 !rounded-[22px] !bg-white !px-5 !text-[#0e1c18]">
            {saved ? <Check size={17} /> : <Download size={17} />} {saved ? t("wrapped.saved") : t("wrapped.save")}
          </button>
          <button onClick={() => go(1)} disabled={i >= n - 1} className="icon-btn !h-11 !w-11 !rounded-[22px] !text-ink" aria-label={t("reports.next")} title={t("reports.next")}>
            <ChevronRight size={20} />
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Graduation on the right edge of the window. */
function LevelScale() {
  return (
    <div aria-hidden className="absolute inset-y-0 right-0 w-24">
      {Array.from({ length: 19 }, (_, i) => (i + 1) * 5).map((m) => (
        <span key={m} className={`absolute right-0 h-px bg-white/60 ${m % 25 === 0 ? "w-9" : "w-4"}`} style={{ bottom: `${m}%` }} />
      ))}
    </div>
  );
}
