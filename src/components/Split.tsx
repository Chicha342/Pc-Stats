import { useRise } from "./Chart";

export interface Part {
  key: string;
  color: string;
  ms: number;
  label: string;
  /** Shown at the right of the label: share or duration. */
  value: React.ReactNode;
}

/** How the time splits: one bar cut into parts, and a row per part under it. */
export function Split({ items }: { items: Part[] }) {
  const rise = useRise();
  const rows = items.filter((i) => i.ms > 0);
  const total = rows.reduce((s, i) => s + i.ms, 0);
  if (!total) return null;
  return (
    <div className={`split ${rise}`}>
      <div aria-hidden className="fill flex h-7 !bg-transparent gap-[2px] overflow-hidden rounded-[8px]">
        {rows.map((r) => (
          <div key={r.key} className="min-w-[3px]" style={{ flex: `${r.ms} 0 0px`, background: r.color }} />
        ))}
      </div>
      <ul className="mt-4">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center gap-3 border-b border-etch-soft py-2.5 last:border-0 last:pb-0">
            <span aria-hidden className="h-3 w-3 shrink-0 rounded-[4px]" style={{ background: r.color }} />
            <span className="truncate text-[15px]">{r.label}</span>
            <span className="t-num ml-auto shrink-0 pl-3 text-[17px]">{r.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
