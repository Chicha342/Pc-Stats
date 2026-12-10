import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { AppWindow, Globe, Music2, Lock, MonitorDot, Coffee, ZoomOut } from "lucide-react";
import type { Segment, Timeline } from "../lib/api";
import { formatDuration } from "../lib/format";
import { Segmented } from "./Segmented";

const HOUR = 3_600_000;
const MIN = 60_000;
/** Label column (w-28) + gap-3 in front of every lane track. */
const LABEL_PX = 124;
/** Tick spacing candidates, minutes. */
const STEPS = [5, 10, 15, 30, 60, 120, 180];
const fmtTime = (ms: number, lang: string) => new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" }).format(ms);

type Tip = { x: number; y: number; seg: Segment; label?: string };
type Zoom = "active" | "day";

function Lane({
  icon: Icon,
  label,
  segs,
  t0,
  span,
  onTip,
  striped,
  tipLabel,
}: {
  icon: typeof Globe;
  label: string;
  segs: Segment[];
  t0: number;
  span: number;
  onTip: (t: Tip | null) => void;
  striped?: boolean;
  tipLabel?: string;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex w-28 shrink-0 items-center gap-2 text-[13px] font-medium text-[var(--text-2)]">
        <Icon size={14} /> {label}
      </div>
      <div className="relative h-8 flex-1 overflow-hidden rounded-[10px] bg-[var(--control-bg)] ring-1 ring-[var(--hairline)]">
        {segs.map((s, i) => {
          const left = ((s.start - t0) / span) * 100;
          const width = ((s.end - s.start) / span) * 100;
          if (left + width < 0 || left > 100) return null;
          return (
            <div
              key={i}
              role="img"
              aria-label={`${s.name || tipLabel || ""} ${formatDuration(s.end - s.start)}`}
              onPointerEnter={(e) => onTip({ x: e.clientX, y: e.clientY, seg: s, label: tipLabel })}
              onPointerMove={(e) => onTip({ x: e.clientX, y: e.clientY, seg: s, label: tipLabel })}
              onPointerLeave={() => onTip(null)}
              className="absolute top-1 bottom-1 rounded-[4px] transition-[filter] hover:brightness-125"
              style={{
                left: `${left}%`,
                width: `max(2px, ${width}%)`,
                background: striped
                  ? `repeating-linear-gradient(135deg, ${s.color} 0 4px, color-mix(in oklab, ${s.color} 45%, transparent) 4px 8px)`
                  : s.color,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

/** First and last activity of the day, padded by 15 min and rounded to quarter hours (at least 1 hour). */
function activeWindow(data: Timeline): [number, number] | null {
  const all = [data.apps, data.sites, data.music, data.background, data.afk].flat();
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
export function DayTimeline({ data }: { data: Timeline }) {
  const { t, i18n } = useTranslation();
  const [tip, setTip] = useState<Tip | null>(null);
  const [zoom, setZoom] = useState<Zoom>("active");
  /** Range picked by dragging across the lanes; overrides `zoom`. */
  const [custom, setCustom] = useState<[number, number] | null>(null);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const lanes = useRef<HTMLDivElement>(null);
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
  const empty = !data.apps.length && !data.sites.length && !data.music.length && !data.background.length && !data.afk.length;

  return (
    <div className="relative">
      {empty ? (
        <p className="py-6 text-center text-[14px] text-[var(--text-2)]">{t("calendar.noData")}</p>
      ) : (
        <>
          {(canZoom || custom) && (
            <div className="mb-3 flex flex-wrap items-center justify-end gap-3">
              <span className="text-[12px] text-[var(--text-3)]">{t("calendar.zoomHint")}</span>
              {custom && (
                <button
                  onClick={() => setCustom(null)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--control-bg)] px-3 text-[13px] font-medium ring-1 ring-[var(--hairline)] hover:text-[var(--text-1)]"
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
            ref={lanes}
            className="relative cursor-crosshair space-y-2.5 select-none"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={() => setDrag(null)}
          >
            {drag && (
              <div
                className="pointer-events-none absolute top-0 bottom-7 z-10 rounded-[8px] bg-[var(--accent)]/20 ring-1 ring-[var(--accent)]"
                style={{
                  left: `calc(${LABEL_PX}px + ${Math.min(...drag)} * (100% - ${LABEL_PX}px))`,
                  width: `calc(${Math.abs(drag[1] - drag[0])} * (100% - ${LABEL_PX}px))`,
                }}
              />
            )}
            <Lane icon={AppWindow} label={t("calendar.apps")} segs={data.apps} t0={t0} span={span} onTip={setTip} />
            {data.sites.length > 0 && <Lane icon={Globe} label={t("calendar.sites")} segs={data.sites} t0={t0} span={span} onTip={setTip} />}
            {data.music.length > 0 && <Lane icon={Music2} label={t("calendar.music")} segs={data.music} t0={t0} span={span} onTip={setTip} />}
            {data.background.length > 0 && (
              <Lane icon={MonitorDot} label={t("calendar.background")} segs={data.background} t0={t0} span={span} onTip={setTip} striped />
            )}
            {data.afk.length > 0 && (
              <Lane icon={Coffee} label={t("calendar.afk")} segs={data.afk} t0={t0} span={span} onTip={setTip} tipLabel={t("calendar.afk")} />
            )}
            <div className="flex items-center gap-3">
              <div className="flex w-28 shrink-0 items-center gap-2 text-[13px] text-[var(--text-3)]">
                {locks.length > 0 && (
                  <>
                    <Lock size={13} /> {t("calendar.locks")}
                  </>
                )}
              </div>
              <div className="relative h-5 flex-1">
                {locks.map(([ts], i) => (
                  <span
                    key={i}
                    title={fmtTime(ts, i18n.language)}
                    className="absolute top-0 h-2 w-[2px] rounded-full bg-[var(--text-3)]"
                    style={{ left: `${((ts - t0) / span) * 100}%` }}
                  />
                ))}
                {ticks.map((ms, i) => (
                  <span
                    key={ms}
                    className={`absolute top-1.5 text-[11px] text-[var(--text-3)] tabular-nums ${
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
          // Portal + inline position: `.glass` forces position:relative, and the animated
          // (transformed) card would also turn `fixed` into "relative to the card".
          <div
            className="glass glass-strong pointer-events-none z-50 max-w-72 rounded-[14px] px-3 py-2 text-[13px]"
            style={{ position: "fixed", left: Math.min(tip.x + 14, window.innerWidth - 300), top: tip.y + 14 }}
          >
            <div className="truncate font-semibold">{tip.seg.name || tip.label}</div>
            {tip.seg.detail && <div className="truncate text-[var(--text-2)]">{tip.seg.detail}</div>}
            <div className="text-[var(--text-2)] tabular-nums">
              {fmtTime(tip.seg.start, i18n.language)}–{fmtTime(tip.seg.end, i18n.language)} · {formatDuration(tip.seg.end - tip.seg.start)}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
