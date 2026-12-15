export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full ring-1 ring-inset transition-colors ${checked ? "bg-liquid ring-transparent" : "bg-wall ring-ink-3"}`}
    >
      <span className={`absolute top-1 left-1 h-5 w-5 rounded-full transition-transform duration-150 ${checked ? "translate-x-5 bg-on-liquid" : "bg-ink-3"}`} />
    </button>
  );
}
