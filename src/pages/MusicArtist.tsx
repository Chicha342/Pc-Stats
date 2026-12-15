import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Cover } from "../components/Cover";
import { EmptyNote, WiderPeriod } from "../components/EmptyState";
import { Ledger, LedgerCells } from "../components/Ledger";
import { TrackLedger } from "../components/MusicParts";
import { BackLink, Banner, Section } from "../components/Page";
import { PeriodPicker } from "../components/PeriodPicker";
import { Dur, Facts, Reading } from "../components/Reading";
import { DayChart, HourChart } from "../components/Chart";
import { useMusicArtist } from "../hooks/useData";
import { useUi } from "../store/ui";
import { rangeFor } from "../lib/period";
import { formatDuration } from "../lib/format";

/** Statistics of one artist: their tracks, albums, when they were played. */
export default function MusicArtist() {
  const { t, i18n } = useTranslation();
  const name = decodeURIComponent(useParams().name ?? "");
  const period = useUi((s) => s.period);
  const range = useMemo(() => rangeFor(period), [period]);
  const { data: d, isLoading } = useMusicArtist(range, name);
  const date = (ms: number) => new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(ms);

  if (!d) {
    return (
      <div className="plate">
        <BackLink to="/music">{t("nav.music")}</BackLink>
        <h1 className="t-name">{isLoading ? "…" : name}</h1>
      </div>
    );
  }
  const main = d.albums[0];
  const albumMax = main?.ms ?? 0;
  // a long list of tracks leaves room beside it for the hours
  const long = d.tracks.length > 6;
  const byHour = (
    <Section title={t("music.artist.byHour")} className={long ? "fill-y flex-1" : ""}>
      <HourChart label={t("music.artist.byHour")} hours={d.hourly} height={170} fill={long} />
    </Section>
  );

  return (
    <div className="stack">
      <PeriodPicker />
      <BackLink to="/music">{t("nav.music")}</BackLink>
      <header className="plate !p-0">
        <Banner
          art="music"
          lead={
            <div className="mb-7 flex items-center gap-5">
              <Cover id={d.coverTrackId} seed={d.name} hasCover={d.coverTrackId !== null} size={88} radius={44} />
              <div className="min-w-0">
                <p className="text-[14px] text-ink-2">{t("music.artist.kicker")}</p>
                <h1 className="t-name truncate">{d.name}</h1>
                <p className="mt-0.5 text-[14px] text-ink-2">
                  {d.rank !== null ? t("music.artist.rankShare", { rank: d.rank, p: Math.round(d.share * 1000) / 10 }) : t("music.artist.notInPeriod")}
                </p>
              </div>
            </div>
          }
          label={t("music.total")}
          reading={<Reading value={d.totalMs} format={formatDuration} />}
        />
        <Facts
          strip
          items={[
            { label: t("music.plays"), value: <Reading value={d.plays} /> },
            { label: t("music.tracks"), value: <Reading value={d.trackCount} /> },
            {
              label: t("music.artist.allTime"),
              value: <Dur ms={d.allTimeMs} />,
              hint: d.firstPlayed !== null ? t("music.artist.since", { date: date(d.firstPlayed), count: d.allTimePlays }) : undefined,
            },
          ]}
        />
        <div className="px-6 pt-5 pb-4">
          <p className="t-chart">{t("music.byDay")}</p>
          <DayChart label={t("music.byDay")} data={d.daily} />
        </div>
      </header>

      {!long && byHour}

      <div className="grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Section title={t("music.artist.tracks")}>
          {d.tracks.length === 0 ? (
            <EmptyNote title={t("empty.music.artistNone")} text={t("empty.music.artistText")}>
              <WiderPeriod />
            </EmptyNote>
          ) : <TrackLedger tracks={d.tracks} note={(tr) => tr.album || "—"} />}
        </Section>
        <div className="stack">
        <Section title={t("music.artist.albums")} className={long ? "" : "flex flex-1 flex-col"}>
          {d.albums.length === 0 ? (
            <EmptyNote title={t(d.tracks.length ? "music.artist.noAlbums" : "empty.music.artistNone")} text={d.tracks.length ? t("empty.music.albumsText") : undefined} />
          ) : (
            <>
            <div className="mb-4 flex items-center gap-5">
              <Cover id={main.coverTrackId} seed={main.name} hasCover={main.coverTrackId !== null} size={d.albums.length > 1 ? 132 : 200} radius={12} />
              <div className="min-w-0">
                <div className="t-section line-clamp-3">{main.name}</div>
                <div className="t-note mt-1">{`${t("music.artist.albumTracks", { count: main.tracks })}, ${t("music.playsN", { count: main.plays })}`}</div>
                <div className="t-value mt-2.5">
                  <Dur ms={main.ms} />
                </div>
              </div>
            </div>
            <Ledger rank={false} icon={48}>
              {d.albums.slice(1).map((a, i) => (
                <li key={a.name} className="ledger-row">
                  <LedgerCells
                    icon={<Cover id={a.coverTrackId} seed={a.name} hasCover={a.coverTrackId !== null} size={48} radius={6} />}
                    name={a.name}
                    note={`${t("music.artist.albumTracks", { count: a.tracks })}, ${t("music.playsN", { count: a.plays })}`}
                    ms={a.ms}
                    max={albumMax}
                    index={i}
                    value={<Dur ms={a.ms} />}
                  />
                </li>
              ))}
            </Ledger>
            </>
          )}
          {d.lastPlayed !== null && <p className="t-note mt-auto border-t border-etch-soft pt-4">{t("music.artist.lastPlayed", { date: date(d.lastPlayed) })}</p>}
        </Section>
        {long && byHour}
        </div>
      </div>
    </div>
  );
}
