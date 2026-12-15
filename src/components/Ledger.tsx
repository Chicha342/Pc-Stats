/** Horizontal bar: the longest one is the first in its list. No track: a full one would read as 100%. A hairline leads on to the figure. */
export function LedgerBar({ ms, max, color, index = 0 }: { ms: number; max: number; color?: string | null; index?: number }) {
  return (
    <div aria-hidden className="leader tone" style={{ "--c": color ?? undefined } as React.CSSProperties}>
      <div className="fill min-w-[4px]" style={{ width: `${(ms / (max || 1)) * 100}%`, animationDelay: `${Math.min(index, 12) * 18}ms` }} />
    </div>
  );
}
