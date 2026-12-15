import { useEntryAnimation } from "../hooks/useEntryAnimation";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { formatDuration } from "../../lib/format";

function Tip({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: number }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass glass-strong rounded-[14px] px-3 py-2 text-[13px]">
      <div className="text-[var(--text-2)] tabular-nums">{String(label).padStart(2, "0")}:00</div>
      <div className="font-semibold tabular-nums">{formatDuration(payload[0].value)}</div>
    </div>
  );
}

/** When during the day something is used (24 bars). */
export function HourDistribution({ hours, color = "var(--accent)", height = 150 }: { hours: number[]; color?: string; height?: number }) {
  const data = hours.map((ms, h) => ({ h, ms }));
  const entry = useEntryAnimation();
  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
          <XAxis dataKey="h" tickLine={false} axisLine={false} interval={2} tick={{ fill: "var(--text-3)", fontSize: 11 }} />
          <Tooltip cursor={{ fill: "var(--control-bg)", radius: 6 }} content={<Tip />} />
          <Bar dataKey="ms" fill={color} radius={[4, 4, 2, 2]} animationDuration={700} isAnimationActive={entry} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
