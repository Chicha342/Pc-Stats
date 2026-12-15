import { motion } from "framer-motion";
import { useId } from "react";

/** iOS-style segmented control with a springy sliding thumb. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-[12px] bg-[var(--control-bg)] p-1">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative h-8 min-w-[84px] rounded-[9px] px-3 text-[14px] font-medium transition-colors ${
              active ? "text-[var(--text-1)]" : "text-[var(--text-2)] hover:text-[var(--text-1)]"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-[9px] bg-[var(--glass-bg-strong)] shadow-[0_1px_4px_rgba(0,0,0,0.12)] ring-1 ring-[var(--hairline)]"
                transition={{ type: "spring", stiffness: 500, damping: 36 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
