import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react";
import { Cover } from "./Cover";
import { Ledger, LedgerCells } from "./Ledger";
import { Dur } from "./Reading";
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
export function TrackLedger({ tracks: all, note }: { tracks: TrackRow[]; note: (tr: TrackRow) => React.ReactNode }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const max = all[0]?.ms ?? 0;
  return (
    <>
      <Ledger icon={40}>
        {(open ? all : all.slice(0, TOP_TRACKS)).map((tr, i) => (
          <li key={tr.id} className="ledger-row">
            <LedgerCells
              rank={i + 1}
              icon={<Cover id={tr.id} seed={tr.title} hasCover={tr.hasCover} size={40} radius={6} />}
              name={tr.title}
              note={note(tr)}
              ms={tr.ms}
              max={max}
              index={i}
              value={<Dur ms={tr.ms} />}
              valueNote={t("music.playsN", { count: tr.plays })}
            />
          </li>
        ))}
      </Ledger>
      {all.length > TOP_TRACKS && (
        <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="btn mt-4">
          {open ? t("music.showLess") : t("music.showMore", { count: all.length - TOP_TRACKS })}
          <ChevronDown size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      )}
    </>
  );
}
