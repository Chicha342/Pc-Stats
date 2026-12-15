import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Cover } from "../components/Cover";
import { EmptyNote, WiderPeriod } from "../components/EmptyState";
import { DataTable, MainCell, NameCell, NumCell, ShareCell } from "../components/DataTable";
import { TrackTable } from "../components/MusicParts";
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
          <DayChart label={t("music.byDay")} data={d.daily} />
        </div>
      </header>

      <Section title={t("music.artist.byHour")} hint={t("chart.hourSum")}>
        <HourChart label={t("music.artist.byHour")} hours={d.hourly} height={170} />
      </Section>

      <Section title={t("music.artist.tracks")}>
        {d.tracks.length === 0 ? (
          <EmptyNote title={t("empty.music.artistNone")} text={t("empty.music.artistText")}>
            <WiderPeriod />
          </EmptyNote>
        ) : (
          <TrackTable label={t("music.artist.tracks")} tracks={d.tracks} total={d.totalMs} note={(tr) => tr.album || "—"} />
        )}
      </Section>

      <Section title={t("music.artist.albums")} hint={d.lastPlayed !== null ? t("music.artist.lastPlayed", { date: date(d.lastPlayed) }) : undefined}>
        {d.albums.length === 0 ? (
          <EmptyNote title={t(d.tracks.length ? "music.artist.noAlbums" : "empty.music.artistNone")} text={d.tracks.length ? t("empty.music.albumsText") : undefined} />
        ) : (
          <DataTable
            label={t("music.artist.albums")}
            columns={[
              { label: t("table.album"), width: "minmax(0,1.3fr)" },
              { label: t("table.share"), width: "minmax(0,1fr)" },
              { label: t("table.plays"), width: "124px", right: true, wide: true },
              { label: t("table.time"), width: "108px", right: true },
            ]}
            rows={d.albums.map((a, i) => ({
              key: a.name,
              cells: [
                <NameCell
                  icon={<Cover id={a.coverTrackId} seed={a.name} hasCover={a.coverTrackId !== null} size={48} radius={6} />}
                  name={a.name}
                  note={t("music.artist.albumTracks", { count: a.tracks })}
                />,
                <ShareCell ms={a.ms} max={d.albums[0].ms} total={d.totalMs} index={i} />,
                <NumCell>{a.plays}</NumCell>,
                <MainCell>{formatDuration(a.ms)}</MainCell>,
              ],
            }))}
          />
        )}
      </Section>
    </div>
  );
}
