import { Search } from "lucide-react";

export function SearchField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="relative flex w-64 items-center">
      <Search size={16} className="pointer-events-none absolute left-3 text-ink-3" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} aria-label={label} className="field w-full !pl-9" />
    </label>
  );
}
