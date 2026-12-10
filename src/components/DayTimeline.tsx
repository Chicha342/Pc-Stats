import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppWindow, Globe, Music2, Lock } from "lucide-react";
import type { Segment, Timeline } from "../lib/api";
import { formatDuration } from "../lib/format";

const fmtTime = (ms: number, lang: string) => new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit" }).format(ms);

type Tip = { x: number; y: number; seg: Segment };

function Lane({
  icon: Icon,
  label,
  segs,
  t0,
  span,
  onTip,
}: {
  icon: typeof Globe;
  label: string;
  segs: Segment[];
  t0: number;
  span: number;
  onTip: (t: Tip | null) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex w-28 shrink-0 items-center gap-2 text-[13px] font-medium text-[var(--text-2)]">
        <Icon size={14} /> {label}
      </div>
      <div className="relative h-8 flex-1 overflow-hidden rounded-[10px] bg-[var(--control-bg)] ring-1 ring-[var(--hairline)]">
        {segs.map((s, i) => (
          <div
            key={i}
            role="img"
            aria-label={`${s.name} ${formatDuration(s.end - s.start)}`}
            onPointerEnter={(e) => onTip({ x: e.clientX, y: e.clientY, seg: s })}
            onPointerMove={(e) => onTip({ x: e.clientX, y: e.clientY, seg: s })}
            onPointerLeave={() => onTip(null)}
            className="absolute top-1 bottom-1 rounded-[4px] transition-[filter] hover:brightness-125"
            style={{
              left: `${((s.start - t0) / span) * 100}%`,
              width: `max(2px, ${((s.end - s.start) / span) * 100}%)`,
              background: s.color,
            }}
          />
        ))}
      </div>
    </div>
  );
}

/** 24-hour timeline of one day: apps, websites, music; lock markers. */
export function DayTimeline({ data }: { data: Timeline }) {
  const { t, i18n } = useTranslation();
  const [tip, setTip] = useState<Tip | null>(null);
  const t0 = data.startMs;
  const span = data.endMs - data.startMs;
  const locks = data.events.filter(([, k]) => k === "lock" || k === "sleep");
  const empty = !data.apps.length && !data.sites.length && !data.music.length;

  return (
    <div className="relative">
      {empty ? (
        <p className="py-6 text-center text-[14px] text-[var(--text-2)]">{t("calendar.noData")}</p>
      ) : (
        <div className="space-y-2.5">
          <Lane icon={AppWindow} label={t("calendar.apps")} segs={data.apps} t0={t0} span={span} onTip={setTip} />
          {data.sites.length > 0 && <Lane icon={Globe} label={t("calendar.sites")} segs={data.sites} t0={t0} span={span} onTip={setTip} />}
          {data.music.length > 0 && <Lane icon={Music2} label={t("calendar.music")} segs={data.music} t0={t0} span={span} onTip={setTip} />}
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
              {Array.from({ length: 9 }, (_, i) => i * 3).map((h) => (
                <span
                  key={h}
                  className="absolute top-1.5 -translate-x-1/2 text-[11px] text-[var(--text-3)] tabular-nums"
                  style={{ left: `${(h / 24) * 100}%` }}
                >
                  {String(h).padStart(2, "0")}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      {tip && (
        <div
          className="glass glass-strong pointer-events-none fixed z-50 max-w-72 rounded-[14px] px-3 py-2 text-[13px]"
          style={{ left: tip.x + 14, top: tip.y + 14 }}
        >
          <div className="truncate font-semibold">{tip.seg.name}</div>
          {tip.seg.detail && <div className="truncate text-[var(--text-2)]">{tip.seg.detail}</div>}
          <div className="text-[var(--text-2)] tabular-nums">
            {fmtTime(tip.seg.start, i18n.language)}–{fmtTime(tip.seg.end, i18n.language)} · {formatDuration(tip.seg.end - tip.seg.start)}
          </div>
        </div>
      )}
    </div>
  );
}
