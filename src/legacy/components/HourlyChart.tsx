import { useEntryAnimation } from "../hooks/useEntryAnimation";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useTranslation } from "react-i18next";
import { durationTicks, formatDuration, formatShort } from "../../lib/format";

interface Datum {
  h: number;
  today: number;
  yesterday: number;
}

function GlassTooltip({ active, payload, label }: { active?: boolean; payload?: { dataKey: string; value: number }[]; label?: number }) {
  const { t } = useTranslation();
  if (!active || !payload?.length) return null;
  const v = (k: string) => payload.find((p) => p.dataKey === k)?.value ?? 0;
  return (
    <div className="glass glass-strong rounded-[14px] px-3 py-2 text-[13px]">
      <div className="mb-1 font-semibold tabular-nums">
        {String(label).padStart(2, "0")}:00–{String(label).padStart(2, "0")}:59
      </div>
      <div className="flex items-center gap-2">
        <span className="h-2 w-2 rounded-full bg-[var(--accent)]" /> {t("overview.today")}: <b className="tabular-nums">{formatDuration(v("today"))}</b>
      </div>
      <div className="flex items-center gap-2 text-[var(--text-2)]">
        <span className="h-2 w-2 rounded-full bg-[var(--text-3)]" /> {t("overview.yesterday")}: <span className="tabular-nums">{formatDuration(v("yesterday"))}</span>
      </div>
    </div>
  );
}

/** Active time per hour, today vs yesterday. */
export function HourlyChart({ today, yesterday }: { today: number[]; yesterday: number[] }) {
  const entry = useEntryAnimation();
  const data: Datum[] = today.map((v, h) => ({ h, today: v, yesterday: yesterday[h] ?? 0 }));
  const yTicks = durationTicks(Math.max(0, ...today, ...yesterday));
  return (
    <div className="h-52 w-full">
      <ResponsiveContainer>
        <BarChart data={data} barGap={2} margin={{ top: 4, right: 4, bottom: 0, left: -8 }}>
          <defs>
            <linearGradient id="bar-today" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent-2)" />
              <stop offset="100%" stopColor="var(--accent)" />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--hairline)" />
          <XAxis
            dataKey="h"
            tickLine={false}
            axisLine={false}
            interval={2}
            tick={{ fill: "var(--text-3)", fontSize: 11 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={58}
            tickFormatter={formatShort}
            ticks={yTicks}
            tick={{ fill: "var(--text-3)", fontSize: 11 }}
            domain={[0, yTicks[yTicks.length - 1]]}
          />
          <Tooltip cursor={{ fill: "var(--control-bg)", radius: 6 }} content={<GlassTooltip />} />
          <Bar dataKey="yesterday" fill="var(--text-3)" fillOpacity={0.25} radius={[4, 4, 2, 2]} />
          <Bar dataKey="today" fill="url(#bar-today)" radius={[5, 5, 2, 2]} animationDuration={700} isAnimationActive={entry} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
