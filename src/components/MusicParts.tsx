import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { Cover } from "./Cover";
import { DataTable, MainCell, NameCell, NumCell, RankCell, ShareCell } from "./DataTable";
import { formatDuration } from "../lib/format";
import type { TrackRow } from "../lib/api";

/** Route of an artist page. */
export const artistPath = (name: string) => `/music/artist/${encodeURIComponent(name)}`;

/** Artist name that opens the artist page (plain text when empty). */
export function ArtistLink({ name, className = "" }: { name: string; className?: string }) {
  if (!name) return <span className={className}>—</span>;
  return (
    <Link to={artistPath(name)} className={`underline-offset-3 hover:text-ink hover:underline ${className}`}>
      {name}
    </Link>
  );
}

/** Tracks shown before "Show more". */
const TOP_TRACKS = 10;

/** Top tracks with a common scale, ten at first. */
export function TrackTable({ label, tracks: all, total, note }: { label: string; tracks: TrackRow[]; total: number; note: (tr: TrackRow) => React.ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const max = all[0]?.ms ?? 0;
  return (
    <>
      <DataTable
        label={label}
        columns={[
          { label: "№", width: "24px" },
          { label: t("table.track"), width: "minmax(0,1.3fr)" },
          { label: t("table.share"), width: "minmax(0,1fr)" },
          { label: t("table.plays"), width: "124px", right: true, wide: true },
          { label: t("table.time"), width: "108px", right: true },
        ]}
        rows={(open ? all : all.slice(0, TOP_TRACKS)).map((tr, i) => ({
          key: tr.id,
          cells: [
            <RankCell n={i + 1} />,
            <NameCell icon={<Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={40} radius={6} />} name={tr.title} note={note(tr)} />,
            <ShareCell ms={tr.ms} max={max} total={total} index={i} />,
            <NumCell>{tr.plays}</NumCell>,
            <MainCell>{formatDuration(tr.ms)}</MainCell>,
          ],
        }))}
      />
      {all.length > TOP_TRACKS && (
        <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="btn mt-4">
          {open ? t("music.showLess") : t("music.showMore", { count: all.length - TOP_TRACKS })}
          <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    </>
  );
}
