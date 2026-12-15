import type { GoalStatus } from "../lib/api";

/** A goal fills in one colour; a limit warns near its end and changes colour above it. */
export function goalColor(g: Pick<GoalStatus, "kind" | "todayMs" | "minutes">) {
  const p = g.todayMs / (g.minutes * 60_000);
  if (g.kind === "goal") return "var(--liquid)";
  return p > 1 ? "var(--over)" : p >= 0.8 ? "var(--near)" : "var(--liquid)";
}

/** The full bar is the goal or the limit itself. */
export function GoalBar({ g }: { g: Pick<GoalStatus, "kind" | "todayMs" | "minutes"> }) {
  const p = Math.min(1, g.todayMs / (g.minutes * 60_000));
  return <div aria-hidden className="track h-3">{g.todayMs > 0 && <div className="fill min-w-[4px]" style={{ width: `${p * 100}%`, background: goalColor(g) }} />}</div>;
}
