import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { Gauge, TrendingUp, TrendingDown } from "lucide-react";
import { GlassPanel } from "./GlassPanel";
import { formatDuration } from "../../lib/format";
import { parseDay } from "../../lib/period";
import type { Productivity } from "../../lib/api";

export function scoreColor(s: number | null) {
  if (s == null) return "var(--text-3)";
  if (s >= 65) return "#1fbf7a";
  if (s >= 45) return "#ff9f0a";
  return "#ff4d6d";
}

/** Ring with the 0–100 score. */
function Ring({ score, size = 112 }: { score: number | null; size?: number }) {
  const r = size / 2 - 9;
  const c = 2 * Math.PI * r;
  const v = score ?? 0;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--control-bg)" strokeWidth={10} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={scoreColor(score)}
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v / 100) }}
          transition={{ type: "spring", stiffness: 60, damping: 18 }}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center">
          <div className="text-[30px] leading-none font-bold tracking-[-0.03em] tabular-nums">{score ?? "—"}</div>
          <div className="mt-0.5 text-[11px] text-[var(--text-3)]">/ 100</div>
        </div>
      </div>
    </div>
  );
}

export function ProductivityCard({ data, className = "" }: { data: Productivity | undefined; className?: string }) {
  const { t, i18n } = useTranslation();
  const total = data ? data.productiveMs + data.neutralMs + data.distractingMs : 0;
  const parts = data
    ? [
        { key: "productive", ms: data.productiveMs, color: "#1fbf7a" },
        { key: "neutral", ms: data.neutralMs, color: "#8a93a6" },
        { key: "distracting", ms: data.distractingMs, color: "#ff4d6d" },
      ]
    : [];
  const s = data?.score ?? null;
  const verdict = s == null ? "noData" : s >= 65 ? "high" : s >= 45 ? "mid" : "low";
  const diff = data && data.score != null && data.prevScore != null ? data.score - data.prevScore : null;
  const days = data?.daily.slice(-14) ?? [];

  return (
    <GlassPanel className={`flex flex-col p-5 ${className}`}>
      <div className="mb-3 flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em]">
        <Gauge size={18} className="text-[var(--accent)]" /> {t("productivity.title")}
      </div>
      <div className="flex flex-1 items-center gap-5">
        <Ring score={s} />
        <div className="min-w-0 flex-1">
          <div className="text-[17px] font-semibold">{t(`productivity.${verdict}`)}</div>
          {diff != null && diff !== 0 && (
            <div className="mt-1 inline-flex items-center gap-1 text-[13px] text-[var(--text-2)]">
              {diff > 0 ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
              {t(diff > 0 ? "productivity.up" : "productivity.down", { n: Math.abs(diff) })}
            </div>
          )}
          <div className="mt-3 flex h-2.5 overflow-hidden rounded-full bg-[var(--control-bg)]">
            {parts.map((p) => (
              <div key={p.key} style={{ width: `${(p.ms / (total || 1)) * 100}%`, background: p.color }} />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--text-2)]">
            {parts.map((p) => (
              <span key={p.key} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                {t(`productivity.${p.key}`)} {formatDuration(p.ms)}
              </span>
            ))}
          </div>
        </div>
      </div>
      {days.length > 1 && (
        <div className="mt-4 flex h-12 items-end gap-1">
          {days.map((d) => (
            <div key={d.day} className="flex h-full flex-1 items-end" title={`${new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" }).format(parseDay(d.day))}: ${d.score ?? "—"}`}>
              <div
                className="w-full rounded-[3px]"
                style={{ height: d.score == null ? 3 : `${Math.max(6, d.score)}%`, background: d.score == null ? "var(--control-bg)" : scoreColor(d.score), opacity: 0.85 }}
              />
            </div>
          ))}
        </div>
      )}
      <p className="mt-3 text-[12px] text-[var(--text-3)]">{t("productivity.hint")}</p>
    </GlassPanel>
  );
}
