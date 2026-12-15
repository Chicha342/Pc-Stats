/** Horizontal bar: the longest one is the first in its list. */
export function LedgerBar({ ms, max, color, index = 0 }: { ms: number; max: number; color?: string | null; index?: number }) {
  return (
    <div aria-hidden className="track h-2.5">
      <div className="fill min-w-[3px]" style={{ width: `${(ms / (max || 1)) * 100}%`, animationDelay: `${Math.min(index, 12) * 18}ms`, background: color ?? "var(--liquid)" }} />
    </div>
  );
}
