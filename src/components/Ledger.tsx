import { useRise } from "./Chart";

/** Horizontal bar: the longest one is the first in its list. */
export function LedgerBar({ ms, max, color, index = 0 }: { ms: number; max: number; color?: string | null; index?: number }) {
  return (
    <div aria-hidden className="track h-2.5">
      <div className="fill min-w-[3px]" style={{ width: `${(ms / (max || 1)) * 100}%`, animationDelay: `${Math.min(index, 12) * 18}ms`, background: color ?? "var(--liquid)" }} />
    </div>
  );
}

/** List of measured things, one bar per row. */
export function Ledger({ rank = true, action = false, icon = 32, children }: { rank?: boolean; /** Rows end with a button. */ action?: boolean; icon?: number; children: React.ReactNode }) {
  const rise = useRise();
  return (
    <ol className={`ledger ${rise} ${action ? "ledger-act" : ""}`} style={{ "--icon": `${icon}px`, ...(rank ? null : { "--rank": "0px" }) } as React.CSSProperties}>
      {children}
    </ol>
  );
}

/** Columns of a row; the caller wraps them into a link where the row opens something. */
export function LedgerCells({
  rank,
  icon,
  name,
  marks,
  note,
  ms,
  max,
  color,
  index,
  value,
  valueNote,
  action,
}: {
  rank?: number;
  icon: React.ReactNode;
  name: React.ReactNode;
  marks?: React.ReactNode;
  note?: React.ReactNode;
  ms: number;
  max: number;
  color?: string | null;
  index: number;
  value: React.ReactNode;
  valueNote?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <>
      {rank !== undefined && <span className="t-scale [grid-area:rank]">{rank}</span>}
      <span className="[grid-area:icon]">{icon}</span>
      <div className="min-w-0 [grid-area:name]">
        <div className="flex items-center gap-2">
          <span className="truncate text-[15px] font-semibold">{name}</span>
          {marks}
        </div>
        {note && <div className="t-note truncate">{note}</div>}
      </div>
      <div className="[grid-area:bar]">
        <LedgerBar ms={ms} max={max} color={color} index={index} />
      </div>
      <div className="text-right [grid-area:value]">
        <div className="t-num text-[17px] leading-tight whitespace-nowrap">{value}</div>
        {valueNote && <div className="t-note whitespace-nowrap">{valueNote}</div>}
      </div>
      {action && <div className="[grid-area:act]">{action}</div>}
    </>
  );
}
