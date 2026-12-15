import { useEntryAnimation } from "../hooks/useEntryAnimation";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useTranslation } from "react-i18next";
import { durationTicks, formatDuration, formatShort } from "../../lib/format";
import { parseDay } from "../../lib/period";
import type { DayPoint } from "../../lib/api";

function DayTooltip({ active, payload }: { active?: boolean; payload?: { payload: DayPoint }[] }) {
  const { i18n } = useTranslation();
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  const date = new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "long" }).format(parseDay(p.day));
  return (
    <div className="glass glass-strong rounded-[14px] px-3 py-2 text-[13px]">
      <div className="mb-0.5 text-[var(--text-2)]">{date}</div>
      <div className="font-semibold tabular-nums">{formatDuration(p.ms)}</div>
    </div>
  );
}

/** Time per day. Bars for up to ~5 weeks, a smooth area for longer ranges. */
export function UsageChart({ data, color = "var(--accent)", height = 220 }: { data: DayPoint[]; color?: string; height?: number }) {
  const { i18n } = useTranslation();
  const entry = useEntryAnimation();
  const long = data.length > 35;
  const fmtTick = (key: string) => {
    const d = parseDay(key);
    return long
      ? new Intl.DateTimeFormat(i18n.language, { month: "short" }).format(d)
      : data.length > 8
        ? String(d.getDate())
        : new Intl.DateTimeFormat(i18n.language, { weekday: "short" }).format(d);
  };
  // For a year, label the first day of each month only.
  const ticks = long ? data.filter((p) => p.day.endsWith("-01")).map((p) => p.day) : undefined;
  const yTicks = durationTicks(Math.max(0, ...data.map((p) => p.ms)), 30 * 60_000);
  const gid = `g-${color.replace(/[^a-z0-9]/gi, "")}`;
  const common = (
    <>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={long ? 0.45 : 1} />
          <stop offset="100%" stopColor={color} stopOpacity={long ? 0.02 : 0.65} />
        </linearGradient>
      </defs>
      <CartesianGrid vertical={false} stroke="var(--hairline)" />
      <XAxis
        dataKey="day"
        tickLine={false}
        axisLine={false}
        ticks={ticks}
        interval={long ? 0 : "preserveStartEnd"}
        minTickGap={8}
        tickFormatter={fmtTick}
        tick={{ fill: "var(--text-3)", fontSize: 11 }}
      />
      <YAxis
        tickLine={false}
        axisLine={false}
        width={58}
        ticks={yTicks}
        tickFormatter={formatShort}
        tick={{ fill: "var(--text-3)", fontSize: 11 }}
        domain={[0, yTicks[yTicks.length - 1]]}
      />
      <Tooltip cursor={long ? { stroke: "var(--text-3)", strokeDasharray: "3 3" } : { fill: "var(--control-bg)", radius: 6 }} content={<DayTooltip />} />
    </>
  );
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer>
        {long ? (
          <AreaChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -8 }}>
            {common}
            <Area type="monotone" dataKey="ms" stroke={color} strokeWidth={2} fill={`url(#${gid})`} animationDuration={800} isAnimationActive={entry} />
          </AreaChart>
        ) : (
          <BarChart data={data} margin={{ top: 6, right: 6, bottom: 0, left: -8 }}>
            {common}
            <Bar dataKey="ms" fill={`url(#${gid})`} radius={[6, 6, 2, 2]} maxBarSize={42} animationDuration={700} isAnimationActive={entry} />
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}
