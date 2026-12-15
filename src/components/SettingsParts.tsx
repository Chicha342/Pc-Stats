/** A chapter of the settings: its name on top, the rows under it in two columns. */
export function Chapter({ id, title, note, children }: { id?: string; title: string; note?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="plate scroll-mt-6">
      <div className="mb-5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="t-section">{title}</h2>
        {note && <p className="t-note">{note}</p>}
      </div>
      <div className="settings-grid">{children}</div>
    </section>
  );
}

/** One setting: what it does on the left, its control on the right. `wide` takes both columns. */
export function Row({ label, hint, wide, children }: { label: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-wrap items-center justify-between gap-x-6 gap-y-2.5 ${wide ? "wide" : ""}`}>
      <div className="min-w-0 flex-[1_1_11rem]">
        <div className="font-semibold">{label}</div>
        {hint && <div className="t-note mt-0.5">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}
