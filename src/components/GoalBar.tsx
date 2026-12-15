import type { GoalStatus } from "../lib/api";

/** A goal fills in one colour; a limit warns near its end and changes colour above it. */
export function goalColor(g: Pick<GoalStatus, "kind" | "todayMs" | "minutes">) {
  const p = g.todayMs / (g.minutes * 60_000);
  if (g.kind === "goal") return "var(--liquid)";
  return p > 1 ? "var(--over)" : p >= 0.8 ? "var(--near)" : "var(--liquid)";
}

/** The full bar is the goal or the limit itself, cut into hours (a short one into quarters of an hour). */
export function GoalBar({ g }: { g: Pick<GoalStatus, "kind" | "todayMs" | "minutes"> }) {
  const p = Math.min(1, g.todayMs / (g.minutes * 60_000));
  const step = g.minutes > 90 ? 60 : 15;
  const cuts = Math.ceil(g.minutes / step) - 1;
  return (
    <div aria-hidden className="track tone h-3.5" style={{ "--c": goalColor(g) } as React.CSSProperties}>
      {g.todayMs > 0 && <div className="fill min-w-[4px]" style={{ width: `${p * 100}%` }} />}
      {cuts <= 12 && Array.from({ length: cuts }, (_, i) => <span key={i} className="absolute inset-y-0 w-[2px] -translate-x-1/2 bg-plate" style={{ left: `${(((i + 1) * step) / g.minutes) * 100}%` }} />)}
    </div>
  );
}
