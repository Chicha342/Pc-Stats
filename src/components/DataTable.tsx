import { Link } from "react-router-dom";
import { useRise } from "./Chart";
import { LedgerBar } from "./Ledger";

export interface TableColumn {
  label: string;
  /** Track of the grid: "120px", "minmax(0,1fr)". */
  width: string;
  /** Numbers stand at the right edge, one under another. */
  right?: boolean;
  /** Only where the table is wide enough. */
  wide?: boolean;
}

export interface TableRow {
  key: string | number;
  /** One per column. */
  cells: React.ReactNode[];
}

const cell = (c: TableColumn) => `min-w-0 ${c.right ? "text-right" : ""} ${c.wide ? "cell-wide" : ""}`;

/** Named columns, a hairline between the rows. A row is opened by the `RowLink` in one of its cells. */
export function DataTable({ label, columns, rows }: { label: string; columns: TableColumn[]; rows: TableRow[] }) {
  const rise = useRise();
  const tracks = (all: TableColumn[]) => all.map((c) => c.width).join(" ");
  return (
    <div role="table" aria-label={label} className={`data-table ${rise}`} style={{ "--cols": tracks(columns), "--cols-narrow": tracks(columns.filter((c) => !c.wide)) } as React.CSSProperties}>
      <div role="row" className="data-row data-head">
        {columns.map((c, i) => (
          <span key={i} role="columnheader" className={`${cell(c)} truncate`}>
            {c.label}
          </span>
        ))}
      </div>
      {rows.map((r) => (
        <div key={r.key} role="row" className="data-row group">
          {r.cells.map((x, i) => (
            <div key={i} role="cell" className={cell(columns[i])}>
              {x}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/** What the row is about: picture, name, marks beside it and an optional second line. The link covers the whole row. */
export function NameCell({ icon, name, to, marks, note }: { icon: React.ReactNode; name: string; to?: string; marks?: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="shrink-0">{icon}</span>
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          {to ? (
            <Link to={to} title={name} className="truncate font-semibold after:absolute after:inset-0 after:rounded-[inherit]">
              {name}
            </Link>
          ) : (
            <span title={name} className="truncate font-semibold">
              {name}
            </span>
          )}
          {marks}
        </div>
        {note && <div className="t-note truncate">{note}</div>}
      </div>
    </div>
  );
}

export function RankCell({ n }: { n: number }) {
  return <span className="t-num text-[13px] text-ink-3">{n}</span>;
}

/** Category with the colour its bar has. */
export function CategoryCell({ color, children }: { color?: string | null; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2 text-[14px] text-ink-2">
      <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color ?? "var(--ink-3)" }} />
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Bar against the longest row, and the share of the whole in figures. */
export function ShareCell({ ms, max, total, color, index }: { ms: number; max: number; total: number; color?: string | null; index: number }) {
  const p = (ms / (total || 1)) * 100;
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <LedgerBar ms={ms} max={max} color={color} index={index} />
      </div>
      <span className="t-num w-11 shrink-0 text-right text-[14px] text-ink-2">{p > 0 && p < 1 ? "<1" : Math.round(p)}%</span>
    </div>
  );
}

/** A plain figure of a secondary column. */
export function NumCell({ children }: { children: React.ReactNode }) {
  return <span className="t-num text-[14px] whitespace-nowrap text-ink-2">{children}</span>;
}

/** The figure the rows are sorted by. */
export function MainCell({ children }: { children: React.ReactNode }) {
  return <span className="t-num text-[16px] font-semibold whitespace-nowrap">{children}</span>;
}
