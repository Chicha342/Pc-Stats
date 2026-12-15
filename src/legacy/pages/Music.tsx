import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Music2, Headphones, Disc3, Mic2, ListMusic, Pause, ChevronDown } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { PeriodPicker } from "../components/PeriodPicker";
import { UsageChart } from "../components/UsageChart";
import { AnimatedNumber } from "../components/AnimatedNumber";
import { Cover } from "../components/Cover";
import { useMusic, useSettings } from "../../hooks/useData";
import { useUi } from "../../store/ui";
import { rangeFor } from "../../lib/period";
import { formatDuration } from "../../lib/format";
import { isTauri } from "../../lib/tauri";
import { coverUrl, type NowPlaying } from "../../lib/api";

/** Route of an artist page. */
export const artistPath = (name: string) => `/music/artist/${encodeURIComponent(name)}`;

/** Artist name that opens the artist page (plain text when empty). */
export function ArtistLink({ name, className = "" }: { name: string; className?: string }) {
  if (!name) return <span className={className}>—</span>;
  return (
    <Link to={artistPath(name)} className={`hover:underline ${className}`}>
      {name}
    </Link>
  );
}

const MUSIC_COLOR = "#c04cf0";
const HERO = "linear-gradient(135deg,#7c3aed 0%,#c04cf0 50%,#ff4d94 100%)";

function Metric({ icon: Icon, label, value, hint }: { icon: typeof Music2; label: string; value: React.ReactNode; hint?: string }) {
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

/** Animated equalizer bars (CSS, so it pauses with the rest when the window is idle). */
function Equalizer({ on }: { on: boolean }) {
  return (
    <div className="flex h-4 items-end gap-[3px]" aria-hidden>
      {[0.5, 1, 0.7, 0.9].map((h, i) => (
        <span
          key={i}
          className={`w-[3px] origin-bottom rounded-full bg-white ${on ? "eq-bar" : ""}`}
          style={{ height: `${h * 100}%`, transform: on ? undefined : "scaleY(0.35)", animationDuration: `${1.1 + i * 0.13}s` }}
        />
      ))}
    </div>
  );
}

function NowPlayingCard({ np }: { np: NowPlaying }) {
  const { t } = useTranslation();
  const left = Math.max(0, Math.ceil((30_000 - np.listenedMs) / 1000));
  const art = np.trackId !== null ? coverUrl(np.trackId) : null;
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass relative mb-4 overflow-hidden p-5 text-white"
      style={{ background: HERO }}
    >
      {art && isTauri() && (
        <img src={art} alt="" aria-hidden className="glass-backdrop h-full w-full scale-125 object-cover opacity-45 blur-2xl saturate-150" />
      )}
      <div className="relative flex items-center gap-5">
        <Cover id={np.trackId} seed={np.title} hasCover={np.trackId !== null} size={84} radius={16} className="shadow-xl" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[12px] font-semibold tracking-wide text-white/85 uppercase">
            {np.playing ? <Equalizer on /> : <Pause size={14} />} {np.playing ? t("music.nowPlaying") : t("music.paused")} · {np.source}
          </div>
          <div className="mt-1.5 truncate text-[24px] leading-tight font-bold tracking-[-0.02em] [text-shadow:0_1px_12px_rgba(0,0,0,0.2)]">
            {np.title}
          </div>
          <div className="truncate text-[15px] font-medium text-white/85">
            <ArtistLink name={np.artist} />
            {np.album && ` — ${np.album}`}
          </div>
        </div>
        <div className="hidden text-right sm:block">
          <div className="text-[22px] font-bold tabular-nums">{formatDuration(np.listenedMs)}</div>
          <div className="text-[12px] text-white/80">{left > 0 ? t("music.countsIn", { s: left }) : t("music.counted")}</div>
        </div>
      </div>
    </motion.div>
  );
}

/** Tracks shown before "Show more". */
const TOP_TRACKS = 10;

export default function Music() {
  const { t } = useTranslation();
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data } = useMusic(range);
  const { data: settings } = useSettings();
  const sourceTotal = data?.sources.reduce((a, [, ms]) => a + ms, 0) ?? 0;
  const top = data?.tracks[0];
  const runnersUp = data?.tracks.slice(1, 4) ?? [];
  const empty = data && data.tracks.length === 0;
  const [allTracks, setAllTracks] = useState(false);
  const tracks = data ? (allTracks ? data.tracks : data.tracks.slice(0, TOP_TRACKS)) : [];

  return (
    <>
      <PageHeader title={t("nav.music")} subtitle={t("pages.music")} right={<PeriodPicker />} />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}
      {data?.nowPlaying && <NowPlayingCard np={data.nowPlaying} />}

      {empty ? (
        <GlassPanel className="flex flex-col items-center gap-3 px-8 py-16 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-[18px] text-white shadow-lg" style={{ background: HERO }}>
            <Headphones size={26} />
          </div>
          <div className="text-[20px] font-semibold tracking-[-0.015em]">{t("music.emptyTitle")}</div>
          <p className="max-w-md text-[15px] text-[var(--text-2)]">
            {settings && !settings.trackMusic ? t("music.disabled") : t("music.emptyHint")}
          </p>
        </GlassPanel>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <Metric icon={Headphones} label={t("music.total")} value={data ? <AnimatedNumber value={data.totalMs} format={formatDuration} /> : "—"} />
            <Metric icon={Disc3} label={t("music.plays")} value={data ? <AnimatedNumber value={data.plays} /> : "—"} hint={t("music.playsHint")} />
            <Metric icon={ListMusic} label={t("music.tracks")} value={data ? <AnimatedNumber value={data.trackCount} /> : "—"} />
            <Metric icon={Mic2} label={t("music.artists")} value={data ? <AnimatedNumber value={data.artistCount} /> : "—"} />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
            {/* Track of the period */}
            <GlassPanel className="relative overflow-hidden p-5 xl:col-span-2">
              {top?.hasCover && isTauri() && (
                <img src={coverUrl(top.id)} alt="" aria-hidden className="glass-backdrop h-full w-full scale-125 object-cover opacity-25 blur-3xl" />
              )}
              <div className="relative flex h-full flex-col">
                <div className="mb-4 text-[17px] font-semibold tracking-[-0.01em]">{t("music.topTrack")}</div>
                {top && (
                  <div className={`flex items-center gap-4 ${runnersUp.length ? "" : "my-auto"}`}>
                    <Cover id={top.id} seed={top.title} hasCover={top.hasCover} size={112} radius={18} className="shadow-xl" />
                    <div className="min-w-0">
                      <div className="truncate text-[22px] leading-tight font-bold tracking-[-0.02em]">{top.title}</div>
                      <div className="truncate text-[15px] text-[var(--text-2)]">
                        <ArtistLink name={top.artist} />
                      </div>
                      <div className="mt-3 text-[14px] font-medium">
                        {t("music.playsN", { count: top.plays })} · {formatDuration(top.ms)}
                      </div>
                    </div>
                  </div>
                )}
                {runnersUp.length > 0 && (
                  <div className="mt-auto pt-5">
                    <div className="mb-1 text-[12px] font-semibold tracking-wide text-[var(--text-3)] uppercase">{t("music.alsoTop")}</div>
                    <ol>
                      {runnersUp.map((tr, i) => (
                        <li key={tr.id} className="flex items-center gap-3 border-t border-[var(--hairline)] py-2 first:border-t-0">
                          <span className="w-4 text-right text-[12px] text-[var(--text-3)] tabular-nums">{i + 2}</span>
                          <Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={32} radius={7} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[14px] font-semibold">{tr.title}</div>
                            <div className="truncate text-[12px] text-[var(--text-2)]">
                              <ArtistLink name={tr.artist} />
                            </div>
                          </div>
                          <span className="shrink-0 text-[13px] text-[var(--text-2)] tabular-nums">{formatDuration(tr.ms)}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            </GlassPanel>
            <GlassPanel className="flex flex-col p-5 xl:col-span-3">
              <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("music.byDay")}</div>
              <UsageChart data={data?.daily ?? []} color={MUSIC_COLOR} />
            </GlassPanel>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-5">
            <GlassPanel className="flex flex-col p-5 xl:col-span-3">
              <div className="mb-2 text-[17px] font-semibold tracking-[-0.01em]">{t("music.topTracks")}</div>
              <ol className="flex flex-1 flex-col">
                {tracks.map((tr, i) => (
                  <motion.li
                    key={tr.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 30, delay: Math.min(i % TOP_TRACKS, 15) * 0.02 }}
                    className="flex grow items-center gap-3 border-t border-[var(--hairline)] py-2.5 first:border-t-0"
                  >
                    <span className="w-6 text-right text-[13px] text-[var(--text-3)] tabular-nums">{i + 1}</span>
                    <Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={40} radius={8} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[15px] font-semibold">{tr.title}</div>
                      <div className="truncate text-[13px] text-[var(--text-2)]">
                        <ArtistLink name={tr.artist} />
                      </div>
                    </div>
                    <div className="shrink-0 text-right text-[13px] whitespace-nowrap text-[var(--text-2)] tabular-nums">{t("music.playsN", { count: tr.plays })}</div>
                    <div className="w-20 text-right text-[14px] font-semibold tabular-nums">{formatDuration(tr.ms)}</div>
                  </motion.li>
                ))}
              </ol>
              {data && data.tracks.length > TOP_TRACKS && (
                <button
                  onClick={() => setAllTracks((v) => !v)}
                  className="mt-2 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[12px] bg-[var(--control-bg)] text-[14px] font-medium text-[var(--text-2)] ring-1 ring-[var(--hairline)] transition-colors hover:text-[var(--text-1)]"
                >
                  {allTracks ? t("music.showLess") : t("music.showMore", { count: data.tracks.length - TOP_TRACKS })}
                  <ChevronDown size={16} className={`transition-transform ${allTracks ? "rotate-180" : ""}`} />
                </button>
              )}
            </GlassPanel>

            {/* Level with the first tracks; the full list is far longer, the column then follows the scroll. */}
            <div className={`flex flex-col gap-4 xl:col-span-2 ${allTracks ? "xl:sticky xl:top-0 xl:self-start" : ""}`}>
              <GlassPanel className="flex grow flex-col p-5">
                <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("music.topArtists")}</div>
                <div className="grid grow grid-cols-3 content-between gap-3">
                  {data?.artists.slice(0, 12).map((a, i) => (
                    <motion.div
                      key={a.name}
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ type: "spring", stiffness: 260, damping: 24, delay: i * 0.03 }}
                    >
                      <Link
                        to={artistPath(a.name)}
                        className="group flex flex-col items-center rounded-[16px] p-1 text-center transition-colors hover:bg-[var(--control-bg)]"
                      >
                        <Cover
                          id={a.coverTrackId}
                          seed={a.name}
                          hasCover={a.coverTrackId !== null}
                          size={68}
                          radius={34}
                          className="transition-transform duration-200 group-hover:scale-105"
                        />
                        <div className="mt-2 w-full truncate text-[13px] font-semibold">{a.name}</div>
                        <div className="text-[12px] text-[var(--text-3)]">{t("music.playsN", { count: a.plays })}</div>
                      </Link>
                    </motion.div>
                  ))}
                </div>
              </GlassPanel>
              <GlassPanel className="p-5">
                <div className="mb-3 text-[17px] font-semibold tracking-[-0.01em]">{t("music.sources")}</div>
                <ul className="space-y-2.5">
                  {data?.sources.map(([name, ms]) => (
                    <li key={name}>
                      <div className="flex justify-between text-[14px]">
                        <span className="font-medium">{name}</span>
                        <span className="text-[var(--text-2)] tabular-nums">{Math.round((ms / (sourceTotal || 1)) * 100)}%</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--control-bg)]">
                        <motion.div
                          className="h-full rounded-full"
                          style={{ background: HERO }}
                          initial={{ width: 0 }}
                          animate={{ width: `${(ms / (sourceTotal || 1)) * 100}%` }}
                          transition={{ type: "spring", stiffness: 120, damping: 22 }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </GlassPanel>
            </div>
          </div>
          <p className="mt-3 text-[12px] text-[var(--text-3)]">{t("music.privacy")}</p>
        </>
      )}
    </>
  );
}
