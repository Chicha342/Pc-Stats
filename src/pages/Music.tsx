import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Pause } from "lucide-react";
import { Cover } from "../components/Cover";
import { LedgerBar } from "../components/Ledger";
import { ArtistLink, TrackLedger, artistPath } from "../components/MusicParts";
import { MusicEmpty } from "../components/EmptyScreens";
import { Hero, Section } from "../components/Page";
import { PeriodPicker } from "../components/PeriodPicker";
import { Dur, Reading } from "../components/Reading";
import { DayChart } from "../components/Chart";
import { useMusic } from "../hooks/useData";
import { useUi } from "../store/ui";
import { rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";
import type { NowPlaying } from "../lib/api";

/** Equalizer bars (CSS, so they pause with the rest when the window is idle). */
function Equalizer() {
  return (
    <span className="flex h-4 items-end gap-[3px]" aria-hidden>
      {[0.5, 1, 0.7, 0.9].map((h, i) => (
        <span key={i} className="eq-bar w-[3px] origin-bottom rounded-full bg-liquid" style={{ height: `${h * 100}%`, animationDuration: `${1.1 + i * 0.13}s` }} />
      ))}
    </span>
  );
}

/** What plays now: the strip fills during the 30 seconds after which the track counts. */
function NowPlayingStrip({ np }: { np: NowPlaying }) {
  const { t } = useTranslation();
  const left = Math.max(0, Math.ceil((30_000 - np.listenedMs) / 1000));
  return (
    <section className="plate">
      <div className="flex items-center gap-6">
        <Cover id={np.trackId} seed={np.title} hasCover={np.trackId !== null} size={88} radius={10} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5 text-[14px] text-ink-2">
            {np.playing ? <Equalizer /> : <Pause size={15} />}
            <span>{np.playing ? t("music.nowPlaying") : t("music.paused")}</span>
            <span className="text-ink-3">{np.source}</span>
          </div>
          <div className="t-value mt-1 truncate">{np.title}</div>
          <div className="truncate text-ink-2">
            <ArtistLink name={np.artist} />
            {np.album && `, ${np.album}`}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="t-value">
            <Dur ms={np.listenedMs} />
          </div>
          <div className="t-note">{left > 0 ? t("music.countsIn", { s: left }) : t("music.counted")}</div>
        </div>
      </div>
      <div aria-hidden className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-wall">
        <div className="fill" style={{ width: `${Math.min(100, np.listenedMs / 300)}%` }} />
      </div>
    </section>
  );
}

export default function Music() {
  const { t } = useTranslation();
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data } = useMusic(range);
  const sourceTotal = data?.sources.reduce((a, [, ms]) => a + ms, 0) ?? 0;
  const top = data?.tracks[0];
  const runnersUp = data?.tracks.slice(1, 4) ?? [];
  const empty = data && data.tracks.length === 0;

  return (
    <div className="stack">
      <PeriodPicker />
      {empty ? (
        <>
          <Hero title={t("nav.music")} subtitle={t("pages.music")} />
          {data.nowPlaying && <NowPlayingStrip np={data.nowPlaying} />}
          <MusicEmpty />
        </>
      ) : (
        <>
          {data?.nowPlaying && <NowPlayingStrip np={data.nowPlaying} />}
          <Hero
            title={t("nav.music")}
            subtitle={t("pages.music")}
            art="music"
            reading={data ? <Reading value={data.totalMs} format={formatDuration} /> : "—"}
            label={t("music.total")}
            facts={[
                  { label: t("music.plays"), value: data ? <Reading value={data.plays} /> : "—", hint: t("music.playsHint") },
                  { label: t("music.tracks"), value: data ? <Reading value={data.trackCount} /> : "—" },
                  { label: t("music.artists"), value: data ? <Reading value={data.artistCount} /> : "—" },
                ]}
          >
            <div>
              <p className="t-chart">{t("music.byDay")}</p>
              <DayChart label={t("music.byDay")} data={data?.daily ?? []} />
            </div>
          </Hero>

          {top && (
            <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <Section title={t("music.topTrack")}>
                <div className="flex items-center gap-7">
                  <Cover id={top.id} seed={top.title} hasCover={top.hasCover} size={168} radius={14} />
                  <div className="min-w-0 flex-1">
                    <div className="t-name line-clamp-2">{top.title}</div>
                    <div className="mt-1 truncate text-[17px] text-ink-2">
                      <ArtistLink name={top.artist} />
                    </div>
                    <div className="mt-5 mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                      <span className="t-value">
                        <Dur ms={top.ms} />
                      </span>
                      <span className="text-[15px] text-ink-2">{t("music.playsN", { count: top.plays })}</span>
                    </div>
                    <LedgerBar ms={top.ms} max={data?.totalMs ?? 0} />
                  </div>
                </div>
              </Section>
              {runnersUp.length > 0 && (
                <Section title={t("music.alsoTop")}>
                  <ol start={2} className="flex flex-col gap-4">
                    {runnersUp.map((tr, i) => (
                      <li key={tr.id} className="flex items-center gap-3.5">
                        <span className="t-scale w-3 text-right">{i + 2}</span>
                        <Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={44} radius={6} />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-semibold">{tr.title}</div>
                          <div className="t-note truncate">
                            <ArtistLink name={tr.artist} />
                          </div>
                        </div>
                        <span className="t-num shrink-0 text-[17px]">
                          <Dur ms={tr.ms} />
                        </span>
                      </li>
                    ))}
                  </ol>
                </Section>
              )}
            </div>
          )}

          {data && (
            <Section title={t("music.topTracks")}>
              <TrackLedger tracks={data.tracks} note={(tr) => <ArtistLink name={tr.artist} />} />
            </Section>
          )}

          <Section title={t("music.topArtists")}>
            <ol className="-mx-1.5 grid grid-cols-5 gap-y-6 min-[1060px]:auto-cols-fr min-[1060px]:grid-flow-col min-[1060px]:grid-cols-none">
              {data?.artists.slice(0, 9).map((a) => (
                <li key={a.name} className="min-w-0">
                  <Link to={artistPath(a.name)} className="flex flex-col items-center rounded-[16px] p-1.5 text-center transition-colors hover:bg-wall">
                    <Cover id={a.coverTrackId} seed={a.name} hasCover={a.coverTrackId !== null} size={88} radius={44} />
                    <div className="mt-2.5 max-w-full truncate font-semibold">{a.name}</div>
                    <div className="t-note">{t("music.playsN", { count: a.plays })}</div>
                  </Link>
                </li>
              ))}
            </ol>
          </Section>

          <Section title={t("music.sources")}>
            <ul className="flex flex-col gap-3">
              {data?.sources.map(([name, ms], i) => (
                <li key={name} className="grid grid-cols-[10rem_minmax(0,1fr)_3.5rem] items-center gap-4">
                  <span className="truncate font-semibold">{name}</span>
                  <LedgerBar ms={ms} max={sourceTotal} index={i} />
                  <span className="t-num text-right text-[17px]">{Math.round((ms / (sourceTotal || 1)) * 100)}%</span>
                </li>
              ))}
            </ul>
            <p className="t-note mt-6">{t("music.privacy")}</p>
          </Section>
        </>
      )}
    </div>
  );
}
