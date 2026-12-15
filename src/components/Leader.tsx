/** The first of its kind: picture, what it is the first in, its name and how much. */
export function Leader({ figure, label, name, note, value }: { figure: React.ReactNode; label: string; name?: string; note?: React.ReactNode; value?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      {figure}
      <div className="min-w-0 flex-1">
        <dt className="text-[13px] text-ink-2">{label}</dt>
        <dd>
          <div className={`t-section line-clamp-2 ${name ? "" : "text-ink-3"}`}>{name ?? "—"}</div>
          {note && <div className="t-note mt-0.5 line-clamp-2">{note}</div>}
        </dd>
      </div>
      {value && <dd className="t-value shrink-0">{value}</dd>}
    </div>
  );
}

/** Place of the picture while there is nothing to show. */
export function NoFigure({ icon: Icon }: { icon: React.ComponentType<{ size?: number; strokeWidth?: number }> }) {
  return (
    <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[13px] bg-wall text-ink-3">
      <Icon size={22} strokeWidth={1.8} />
    </span>
  );
}
