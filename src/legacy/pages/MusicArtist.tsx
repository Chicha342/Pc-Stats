import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { ArrowLeft, ChevronDown, Disc3, Headphones, History, ListMusic } from "lucide-react";
import { GlassPanel } from "../components/GlassPanel";
import { PeriodPicker } from "../components/PeriodPicker";
import { UsageChart } from "../components/UsageChart";
import { HourDistribution } from "../components/HourDistribution";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { Cover } from "../components/Cover";
import { useMusicArtist } from "../../hooks/useData";
import { useUi } from "../../store/ui";
import { rangeFor } from "../../lib/period";
import { formatDuration } from "../../lib/format";
import { isTauri } from "../../lib/tauri";
import { coverUrl } from "../../lib/api";

const MUSIC_COLOR = "#c04cf0";
const TOP = 10;

function Metric({ icon: Icon, label, value, hint }: { icon: typeof Disc3; label: string; value: React.ReactNode; hint?: string }) {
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

/** Statistics of one artist: their tracks, albums, when they were played. */
export default function MusicArtist() {
  const { t, i18n } = useTranslation();
  const name = decodeURIComponent(useParams().name ?? "");
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data: d, isLoading } = useMusicArtist(range, name);
  const [all, setAll] = useState(false);
  const date = (ms: number) => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(ms);

  const back = (
    <Link to="/music" className="mb-3 inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--accent)] hover:underline">
      <ArrowLeft size={16} /> {t("nav.music")}
    </Link>
  );
  if (!d) {
    return (
      <>
        {back}
        <h1 className="text-[34px] font-bold tracking-[-0.025em]">{isLoading ? "…" : name}</h1>
      </>
    );
  }
  const tracks = all ? d.tracks : d.tracks.slice(0, TOP);
  const albumMax = d.albums[0]?.ms || 1;

  return (
    <>
      {back}
      <GlassPanel className="relative mb-4 overflow-hidden p-6">
        {d.coverTrackId !== null && isTauri() && (
          <img src={coverUrl(d.coverTrackId)} alt="" aria-hidden className="glass-backdrop h-full w-full scale-125 object-cover opacity-30 blur-3xl saturate-150" />
        )}
        <div className="relative flex flex-wrap items-center justify-between gap-5">
          <div className="flex min-w-0 items-center gap-5">
            <Cover id={d.coverTrackId} seed={d.name} hasCover={d.coverTrackId !== null} size={112} radius={56} className="shadow-xl" />
            <div className="min-w-0">
              <div className="text-[12px] font-semibold tracking-wide text-[var(--text-2)] uppercase">{t("music.artist.kicker")}</div>
              <h1 className="truncate text-[38px] leading-[1.1] font-bold tracking-[-0.025em]">{d.name}</h1>
              <p className="mt-1.5 text-[14px] text-[var(--text-2)]">
                {d.rank !== null
                  ? t("music.artist.rankShare", { rank: d.rank, p: Math.round(d.share * 1000) / 10 })
                  : t("music.artist.notInPeriod")}
              </p>
            </div>
          </div>
          <PeriodPicker />
        </div>
      </GlassPanel>

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Metric icon={Headphones} label={t("music.total")} value={<AnimatedNumber value={d.totalMs} format={formatDuration} />} />
        <Metric icon={Disc3} label={t("music.plays")} value={<AnimatedNumber value={d.plays} />} />
        <Metric icon={ListMusic} label={t("music.tracks")} value={<AnimatedNumber value={d.trackCount} />} />
        <Metric
          icon={History}
          label={t("music.artist.allTime")}
          value={formatDuration(d.allTimeMs)}
          hint={d.firstPlayed !== null ? t("music.artist.since", { date: date(d.firstPlayed), count: d.allTimePlays }) : undefined}
        />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
        <GlassPanel className="flex flex-col p-5 xl:col-span-3">
          <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("music.byDay")}</div>
          <UsageChart data={d.daily} color={MUSIC_COLOR} />
        </GlassPanel>
        <GlassPanel className="flex flex-col p-5 xl:col-span-2">
          <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("music.artist.byHour")}</div>
          <HourDistribution hours={d.hourly} color={MUSIC_COLOR} height={220} />
        </GlassPanel>
      </div>

      {/* One under the other: an artist has ten tracks but often a single album. */}
      <div className="mt-4 flex flex-col gap-4">
        <GlassPanel className="p-5">
          <div className="mb-2 text-[17px] font-semibold tracking-[-0.01em]">{t("music.artist.tracks")}</div>
          {d.tracks.length === 0 && <p className="py-6 text-center text-[14px] text-[var(--text-2)]">{t("music.artist.notInPeriod")}</p>}
          <ol>
            {tracks.map((tr, i) => (
              <motion.li
                key={tr.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: "spring", stiffness: 300, damping: 30, delay: Math.min(i % TOP, 15) * 0.02 }}
                className="flex items-center gap-3 border-t border-[var(--hairline)] py-2.5 first:border-t-0"
              >
                <span className="w-6 text-right text-[13px] text-[var(--text-3)] tabular-nums">{i + 1}</span>
                <Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={40} radius={8} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[15px] font-semibold">{tr.title}</div>
                  <div className="truncate text-[13px] text-[var(--text-2)]">{tr.album || "—"}</div>
                </div>
                <div className="shrink-0 text-right text-[13px] whitespace-nowrap text-[var(--text-2)] tabular-nums">{t("music.playsN", { count: tr.plays })}</div>
                <div className="w-20 text-right text-[14px] font-semibold tabular-nums">{formatDuration(tr.ms)}</div>
              </motion.li>
            ))}
          </ol>
          {d.tracks.length > TOP && (
            <button
              onClick={() => setAll((v) => !v)}
              className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[12px] bg-[var(--control-bg)] text-[14px] font-medium text-[var(--text-2)] ring-1 ring-[var(--hairline)] transition-colors hover:text-[var(--text-1)]"
            >
              {all ? t("music.showLess") : t("music.showMore", { count: d.tracks.length - TOP })}
              <ChevronDown size={16} className={`transition-transform ${all ? "rotate-180" : ""}`} />
            </button>
          )}
        </GlassPanel>

        <GlassPanel className="p-5">
          <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("music.artist.albums")}</div>
          {d.albums.length === 0 ? (
            <p className="py-6 text-center text-[14px] text-[var(--text-2)]">{t("music.artist.noAlbums")}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2 md:[&>li:last-child:nth-child(odd)]:col-span-2">
              {d.albums.map((a) => (
                <li key={a.name} className="flex items-center gap-3">
                  <Cover id={a.coverTrackId} seed={a.name} hasCover={a.coverTrackId !== null} size={44} radius={9} />
                  <div className="min-w-0 flex-1">
                    <div className="flex justify-between gap-3 text-[14px]">
                      <span className="truncate font-semibold">{a.name}</span>
                      <span className="shrink-0 text-[var(--text-2)] tabular-nums">{formatDuration(a.ms)}</span>
                    </div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--control-bg)]">
                      <motion.div
                        className="h-full rounded-full"
                        style={{ background: "linear-gradient(90deg,#7c3aed,#c04cf0,#ff4d94)" }}
                        initial={{ width: 0 }}
                        animate={{ width: `${(a.ms / albumMax) * 100}%` }}
                        transition={{ type: "spring", stiffness: 120, damping: 22 }}
                      />
                    </div>
                    <div className="mt-0.5 text-[12px] text-[var(--text-3)]">
                      {t("music.artist.albumTracks", { count: a.tracks })} · {t("music.playsN", { count: a.plays })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </GlassPanel>
      </div>
      {d.lastPlayed !== null && <p className="mt-3 text-[12px] text-[var(--text-3)]">{t("music.artist.lastPlayed", { date: date(d.lastPlayed) })}</p>}
    </>
  );
}
