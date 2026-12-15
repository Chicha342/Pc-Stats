import { useTranslation } from "react-i18next";
import { formatDuration } from "../lib/format";
import { parseDay } from "../lib/period";
import { Section } from "./Page";
import { useRise } from "./Chart";
import type { Productivity } from "../lib/api";

/** Where the verdict changes. */
const MARKS = [0, 45, 65, 100];
const VERDICTS = ["low", "mid", "high"];
const ZONES = ["var(--over)", "var(--near)", "var(--liquid)"];

export function scoreColor(s: number | null) {
  if (s == null) return "var(--ink-3)";
  if (s >= 65) return "var(--liquid)";
  if (s >= 45) return "var(--near)";
  return "var(--over)";
}

/** Score 0–100 as a needle over three zones, what it is made of, and the last two weeks. */
export function ProductivityGauge({ data, className = "" }: { data: Productivity | undefined; className?: string }) {
  const { t, i18n } = useTranslation();
  const rise = useRise();
  const total = data ? data.productiveMs + data.neutralMs + data.distractingMs : 0;
  const parts = data
    ? [
        { key: "productive", ms: data.productiveMs, color: "var(--liquid)" },
        { key: "neutral", ms: data.neutralMs, color: "var(--ink-3)" },
        { key: "distracting", ms: data.distractingMs, color: "var(--over)" },
      ]
    : [];
  const s = data?.score ?? null;
  const verdict = s == null ? "noData" : s >= 65 ? "high" : s >= 45 ? "mid" : "low";
  const diff = data && data.score != null && data.prevScore != null ? data.score - data.prevScore : null;
  const days = data?.daily.slice(-14) ?? [];

  return (
    <Section title={t("productivity.title")} className={`@container ${className}`}>
      <div className={`grid gap-x-14 gap-y-6 ${days.length > 1 ? "@min-[860px]:grid-cols-2" : ""} ${rise}`}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="t-num text-[56px] leading-none font-medium tracking-[-0.035em]">{s ?? "—"}</span>
          <span className="t-num text-[17px] text-ink-3">/ 100</span>
          <span className="text-[17px] font-semibold">{t(`productivity.${verdict}`)}</span>
          {diff != null && diff !== 0 && <span className="text-[14px] text-ink-2">{t(diff > 0 ? "productivity.up" : "productivity.down", { n: Math.abs(diff) })}</span>}
        </div>
        {data && s === null && (
          <p className="mt-3 max-w-[60ch] text-[14px] text-ink-2">
            {t("empty.productivity", { v: formatDuration(total) })}
          </p>
        )}
        {/* three zones in their own colours, the needle stands at the score */}
        <div aria-hidden className="relative mt-5">
          <div className="seg-bar flex h-3.5 gap-[3px]">
            {ZONES.map((color, i) => (
              <div key={i} className="zone tone" data-on={s !== null && verdict === VERDICTS[i] ? "" : undefined} style={{ flex: `${MARKS[i + 1] - MARKS[i]} 0 0px`, "--c": color } as React.CSSProperties} />
            ))}
          </div>
          {s !== null && <span className="absolute -inset-y-1.5 w-1 -translate-x-1/2 rounded-[2px] bg-ink ring-3 ring-plate" style={{ left: `clamp(2px, ${s}%, calc(100% - 2px))` }} />}
        </div>
        <div aria-hidden className="t-note mt-2.5 flex">
          {(["zoneLow", "zoneMid", "zoneHigh"] as const).map((z, i) => (
            <span key={z} className="shrink-0 truncate pr-2" style={{ width: `${MARKS[i + 1] - MARKS[i]}%` }}>
              {t(`productivity.${z}`)}
            </span>
          ))}
        </div>

        {total > 0 && (
          <div aria-hidden className="seg-bar mt-6 flex h-5 gap-[3px]">
            {parts.map((p) => p.ms > 0 && <div key={p.key} className="seg tone min-w-[5px]" style={{ flex: `${p.ms} 0 0px`, "--c": p.color } as React.CSSProperties} />)}
          </div>
        )}
        <ul className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-[14px] text-ink-2">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-[4px]" style={{ background: p.color }} />
              {t(`productivity.${p.key}`)} <span className="t-num text-ink">{formatDuration(p.ms)}</span>
            </li>
          ))}
        </ul>

      </div>
        {days.length > 1 && (
          <div className="flex min-w-0 flex-col">
            <p className="mb-2 text-[14px] font-semibold">{t("productivity.daily")}</p>
          <div className="flex h-28 flex-1 items-stretch gap-1.5">
            {days.map((d) => (
              <div key={d.day} className="flex min-w-0 flex-1 flex-col" title={`${new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" }).format(parseDay(d.day))}: ${d.score ?? "—"}`}>
                <div className="flex flex-1 flex-col justify-end">
                  {d.score !== null && days.length <= 14 && <span className="t-num mb-1 text-center text-[12px] font-semibold text-ink-2">{d.score}</span>}
                  <div
                    className="tone riser w-full"
                    style={(d.score === null ? { height: 3, background: "var(--etch)", boxShadow: "none" } : { height: `${Math.max(8, d.score)}%`, "--c": scoreColor(d.score) }) as React.CSSProperties}
                  />
                </div>
                <span aria-hidden className="t-scale mt-1.5 text-center">
                  {new Intl.DateTimeFormat(i18n.language, days.length > 7 ? { day: "numeric" } : { weekday: "short" }).format(parseDay(d.day))}
                </span>
              </div>
            ))}
          </div>
          </div>
        )}
        <p className="t-note col-span-full -mt-1">{t("productivity.hint")}</p>
      </div>
    </Section>
  );
}
