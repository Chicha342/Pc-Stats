import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronRight, ZoomOut } from "lucide-react";
import type { Segment, Timeline } from "../lib/api";
import { formatDuration } from "../lib/format";
import { buildBlocks, type Section } from "../lib/timelineBlocks";
import { Segmented } from "./Segmented";
import { AppIcon } from "./AppIcon";

const HOUR = 3_600_000;
const MIN = 60_000;
/** Label column (w-28) + gap-3 in front of every lane track. */
const LABEL_PX = 124;
/** Per-app rows shown before "show all". */
const APP_ROWS = 12;
/** Tick spacing candidates, minutes. */
const STEPS = [5, 10, 15, 30, 60, 120, 180];
const fmtTime = (ms: number, lang: string) => new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" }).format(ms);

type Tip = { x: number; y: number; sec: Section; label?: string };
/** Pixels per bucket when grouping segments into blocks. */
const BUCKET_PX = 4;
type Zoom = "active" | "day";

function Lane({
  label,
  segs,
  t0,
  t1,
  buckets,
  onTip,
  striped,
  tipLabel,
  expanded,
  onToggle,
  appId,
  small,
}: {
  label: string;
  segs: Segment[];
  t0: number;
  t1: number;
  buckets: number;
  onTip: (t: Tip | null) => void;
  striped?: boolean;
  tipLabel?: string;
  /** Set together with onToggle: the label becomes a disclosure button. */
  expanded?: boolean;
  onToggle?: () => void;
  /** Per-app row: shows the icon of the app. */
  appId?: number;
  small?: boolean;
}) {
  const span = t1 - t0;
  const blocks = useMemo(() => buildBlocks(segs, t0, t1, buckets), [segs, t0, t1, buckets]);
  const pct = (ms: number) => ((ms - t0) / span) * 100;
  return (
    <div className="flex items-center gap-3">
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          onPointerDown={(e) => e.stopPropagation()}
          aria-expanded={expanded}
          className="-ml-1 flex w-[116px] shrink-0 cursor-pointer items-center gap-2 rounded-[8px] py-1 pl-1 text-[14px] text-ink-2 hover:bg-etch-soft hover:text-ink"
        >
          {/* The chevron takes the icon's place, so the label keeps its width. */}
          <ChevronRight size={14} className={`shrink-0 transition-transform duration-200 ${expanded ? "rotate-90" : ""}`} />
          <span className="truncate">{label}</span>
        </button>
      ) : (
        <div
          className={`flex w-28 shrink-0 items-center gap-2 text-ink-2 ${small ? "text-[13px]" : "text-[14px]"}`}
          title={small ? label : undefined}
        >
          {appId !== undefined && <AppIcon id={appId} name={label} color={segs[0]?.color} hasIcon size={18} />}
          <span className="truncate">{label}</span>
        </div>
      )}
      <div className={`relative flex-1 overflow-hidden bg-wall ${small ? "h-5 rounded-[5px]" : "h-9 rounded-[8px]"}`}>
        {blocks.map((b) => (
          <div
            key={b.start}
            className="absolute inset-y-0 flex overflow-hidden rounded-[2px]"
            style={{ left: `${pct(b.start)}%`, width: `max(4px, ${pct(b.end) - pct(b.start)}%)` }}
          >
            {b.sections.map((s, i) => (
              <div
                key={s.start}
                role="img"
                aria-label={`${s.items[0]?.[0] ?? tipLabel ?? ""} ${formatDuration(s.ms)}`}
                onPointerEnter={(e) => onTip({ x: e.clientX, y: e.clientY, sec: s, label: tipLabel })}
                onPointerMove={(e) => onTip({ x: e.clientX, y: e.clientY, sec: s, label: tipLabel })}
                onPointerLeave={() => onTip(null)}
                className="h-full transition-[filter] hover:brightness-110"
                style={{
                  width: `${((s.end - s.start) / (b.end - b.start)) * 100}%`,
                  background: striped
                    ? `repeating-linear-gradient(135deg, ${s.color} 0 5px, color-mix(in oklab, ${s.color} 55%, transparent) 5px 10px)`
                    : s.color,
                  boxShadow: `${i > 0 ? "inset 1px 0 0 var(--ground), " : ""}inset 0 1.5px 0 color-mix(in oklab, ${s.color} 62%, white)`,
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A lane that opens into one row per app (most used in the visible range first). */
function GroupLane(props: { label: string; segs: Segment[]; t0: number; t1: number; buckets: number; onTip: (t: Tip | null) => void }) {
  const { t } = useTranslation();
  const { segs, t0, t1, buckets, onTip } = props;
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const rows = useMemo(() => {
    const m = new Map<number, { id: number; name: string; ms: number; segs: Segment[] }>();
    for (const s of segs) {
      const ms = Math.min(s.end, t1) - Math.max(s.start, t0);
      let r = m.get(s.id);
      if (!r) m.set(s.id, (r = { id: s.id, name: s.name, ms: 0, segs: [] }));
      r.segs.push(s);
      if (ms > 0) r.ms += ms;
    }
    return [...m.values()].filter((r) => r.ms > 0).sort((a, b) => b.ms - a.ms);
  }, [segs, t0, t1]);
  const shown = all ? rows : rows.slice(0, APP_ROWS);
  return (
    <>
      <Lane {...props} expanded={open} onToggle={() => setOpen((v) => !v)} />
      <AnimatePresence initial={false}>
        {open && rows.length > 0 && (
          <motion.div
            key="rows"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.32, 0.72, 0, 1] }}
            className="overflow-hidden"
          >
            <div className="space-y-1.5 pb-1">
              {shown.map((a) => (
                <Lane key={a.id} appId={a.id} label={a.name} segs={a.segs} t0={t0} t1={t1} buckets={buckets} onTip={onTip} small />
              ))}
              {rows.length > APP_ROWS && (
                <div className="flex gap-3">
                  <div className="w-28 shrink-0" />
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => setAll((v) => !v)}
                    className="cursor-pointer link text-[13px]"
                  >
                    {all ? t("calendar.appsFewer") : t("calendar.appsAll", { n: rows.length })}
                  </button>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** First and last activity of the day, padded by 15 min and rounded to quarter hours (at least 1 hour). */
function activeWindow(data: Timeline): [number, number] | null {
  const all = [data.apps, data.games ?? [], data.sites, data.music, data.background, data.afk].flat();
  if (!all.length) return null;
  const q = 15 * MIN;
  let a = Math.max(data.startMs, Math.floor((Math.min(...all.map((s) => s.start)) - q - data.startMs) / q) * q + data.startMs);
  let b = Math.min(data.endMs, Math.ceil((Math.max(...all.map((s) => s.end)) + q - data.startMs) / q) * q + data.startMs);
  while (b - a < HOUR) {
    if (a > data.startMs) a -= q;
    if (b - a < HOUR && b < data.endMs) b += q;
  }
  return [a, b];
}

/** 24-hour (or zoomed) timeline of one day: apps, websites, music, background apps, AFK; lock markers. */
export function DayTimeline({ data, none }: { data: Timeline; /** Stands here on a day without records. */ none: React.ReactNode }) {
  const { t, i18n } = useTranslation();
  const [tip, setTip] = useState<Tip | null>(null);
  const [zoom, setZoom] = useState<Zoom>("active");
  /** Range picked by dragging across the lanes; overrides `zoom`. */
  const [custom, setCustom] = useState<[number, number] | null>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);

  const lanes = useRef<HTMLDivElement>(null);
  const [laneEl, setLaneEl] = useState<HTMLDivElement | null>(null);
  const [trackW, setTrackW] = useState(800);
  useEffect(() => {
    if (!laneEl) return;
    const ro = new ResizeObserver(([e]) => setTrackW(Math.max(100, e.contentRect.width - LABEL_PX)));
    ro.observe(laneEl);
    return () => ro.disconnect();
  }, [laneEl]);
  const buckets = Math.max(24, Math.floor(trackW / BUCKET_PX));
  const win = useMemo(() => activeWindow(data), [data]);
  const canZoom = win !== null && win[1] - win[0] < 24 * HOUR;
  const [t0, t1] = custom ?? (zoom === "active" && canZoom ? win : [data.startMs, data.endMs]);
  const span = t1 - t0;
  const stepMin = STEPS.find((m) => span / (m * MIN) <= 8) ?? 180;
  const step = stepMin * MIN;
  const ticks: number[] = [];
  for (let x = Math.ceil((t0 - data.startMs) / step) * step + data.startMs; x <= t1; x += step) ticks.push(x);
  const tickLabel = (ms: number) => {
    const m = Math.round((ms - data.startMs) / MIN);
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  };

  // Drag to zoom: positions are fractions (0..1) of the track width.
  const frac = (clientX: number) => {
    const r = lanes.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left - LABEL_PX) / (r.width - LABEL_PX)));
  };
  const onDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || e.clientX - lanes.current!.getBoundingClientRect().left < LABEL_PX) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const f = frac(e.clientX);
    setDrag([f, f]);
    setTip(null);
  };
  const onMove = (e: React.PointerEvent) => drag && setDrag([drag[0], frac(e.clientX)]);
  const onUp = () => {
    if (!drag) return;
    const [a, b] = [Math.min(...drag), Math.max(...drag)];
    setDrag(null);
    if ((b - a) * span < 2 * MIN) return; // a click, not a drag
    setCustom([t0 + a * span, t0 + b * span]);
  };
  const locks = data.events.filter(([ts, k]) => (k === "lock" || k === "sleep") && ts >= t0 && ts <= t1);
  const empty = !data.apps.length && !(data.games ?? []).length && !data.sites.length && !data.music.length && !data.background.length && !data.afk.length;

  return (
    <div className="relative">
      {empty ? (
        none
      ) : (
        <>
          {(canZoom || custom) && (
            <div className="mb-4 flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
              <span className="t-note mr-auto">{t("calendar.zoomHint")}</span>
              {custom && (
                <button
                  onClick={() => setCustom(null)}
                  className="btn"
                >
                  <ZoomOut size={14} /> {t("calendar.zoomReset")}
                </button>
              )}
              <Segmented<Zoom>
                label={t("calendar.zoomActive")}
                value={zoom}
                onChange={(z) => {
                  setCustom(null);
                  setZoom(z);
                }}
                options={[
                  { value: "active", label: t("calendar.zoomActive") },
                  { value: "day", label: t("calendar.zoomDay") },
                ]}
              />
            </div>
          )}
          <div
            ref={(el) => {
              lanes.current = el;
              setLaneEl(el);
            }}
            className="relative cursor-crosshair space-y-2 select-none"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => setDrag(null)}
          >
            {drag && (
              <div
                className="pointer-events-none absolute top-0 bottom-9 z-10 rounded-[4px] bg-liquid/20 ring-1 ring-liquid"
                style={{
                  left: `calc(${LABEL_PX}px + ${Math.min(...drag)} * (100% - ${LABEL_PX}px))`,
                  width: `calc(${Math.abs(drag[1] - drag[0])} * (100% - ${LABEL_PX}px))`,
                }}
              />
            )}
            <GroupLane label={t("calendar.apps")} segs={data.apps} t0={t0} t1={t1} buckets={buckets} onTip={setTip} />
            {(data.games ?? []).length > 0 && (
              <GroupLane label={t("calendar.games")} segs={data.games} t0={t0} t1={t1} buckets={buckets} onTip={setTip} />
            )}
            {data.sites.length > 0 && <Lane label={t("calendar.sites")} segs={data.sites} t0={t0} t1={t1} buckets={buckets} onTip={setTip} />}
            {data.music.length > 0 && <Lane label={t("calendar.music")} segs={data.music} t0={t0} t1={t1} buckets={buckets} onTip={setTip} />}
            {data.background.length > 0 && (
              <Lane label={t("calendar.background")} segs={data.background} t0={t0} t1={t1} buckets={buckets} onTip={setTip} striped />
            )}
            {data.afk.length > 0 && (
              <Lane label={t("calendar.afk")} segs={data.afk} t0={t0} t1={t1} buckets={buckets} onTip={setTip} tipLabel={t("calendar.afk")} />
            )}
            <div className="flex items-center gap-3">
              <div className="flex w-28 shrink-0 items-center gap-2 text-[14px] text-ink-2">
                {locks.length > 0 && t("calendar.locks")}
              </div>
              <div className="relative h-7 flex-1">
                {locks.map(([ts], i) => (
                  <span
                    key={i}
                    title={fmtTime(ts, i18n.language)}
                    className="absolute top-0 h-2.5 w-[2px] rounded-full bg-ink"
                    style={{ left: `${((ts - t0) / span) * 100}%` }}
                  />
                ))}
                {ticks.map((ms, i) => (
                  <span
                    key={ms}
                    className={`absolute t-scale top-3.5 ${
                      ms === t0 ? "" : i === ticks.length - 1 && ms === t1 ? "-translate-x-full" : "-translate-x-1/2"
                    }`}
                    style={{ left: `${((ms - t0) / span) * 100}%` }}
                  >
                    {tickLabel(ms)}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </>
      )}
      {tip &&
        createPortal(
          // Portal: the blocks clip what sticks out of them.
          <div
            className="tip max-w-72"
            style={{ position: "fixed", left: Math.min(tip.x + 14, window.innerWidth - 300), top: tip.y + 14 }}
          >
            {tip.sec.items.length > 0 ? (
              <ul className="space-y-0.5">
                {tip.sec.items.slice(0, 4).map(([name, ms]) => (
                  <li key={name} className="flex justify-between gap-4">
                    <span className="truncate font-semibold">{name}</span>
                    <span className="t-num shrink-0 text-ink-2">{formatDuration(ms)}</span>
                  </li>
                ))}
                {tip.sec.items.length > 4 && <li className="text-ink-3">+{tip.sec.items.length - 4}</li>}
              </ul>
            ) : (
              <div className="font-semibold">{tip.label}</div>
            )}
            <div className="t-num mt-1 text-ink-2">
              {fmtTime(tip.sec.start, i18n.language)}–{fmtTime(tip.sec.end, i18n.language)}
              {tip.sec.items.length !== 1 && `, ${formatDuration(tip.sec.ms)}`}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
