import { Fragment, useEffect, useState } from "react";
import { animate, useMotionValue, useMotionValueEvent, useReducedMotion } from "framer-motion";
import { formatDuration } from "../lib/format";

/** "5 ч 42 мин" with small units; the text itself stays exactly as formatted. */
export function Units({ text }: { text: string }) {
  const parts = text.split(/(\d+(?:[.,:]\d+)*)/).filter((p) => p !== "");
  return (
    <>
      {parts.map((p, i) =>
        /^\d/.test(p) || p.trim() === "" ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <span key={i} className="unit">
            {p.trim()}
          </span>
        ),
      )}
    </>
  );
}

/** A duration in gauge type. */
export function Dur({ ms }: { ms: number }) {
  return <Units text={formatDuration(ms)} />;
}

const round = (v: number) => Math.round(v).toString();

/** Number that runs to its value; small live updates are applied without motion. */
export function Reading({ value, format = round }: { value: number; format?: (v: number) => string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const [shown, setShown] = useState(() => mv.get());
  useMotionValueEvent(mv, "change", setShown);
  useEffect(() => {
    const prev = mv.get();
    if (reduce || (prev > 0 && Math.abs(value - prev) <= Math.max(1, Math.abs(prev) * 0.05))) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { type: "spring", stiffness: 70, damping: 20 });
    return () => c.stop();
  }, [value, reduce, mv]);
  return <Units text={format(shown)} />;
}

export interface Fact {
  label: string;
  value: React.ReactNode;
  hint?: string;
  title?: string;
}

export type FactList = (Fact | false | null | undefined)[];

/** Secondary measurements: name, value, remark. `strip` divides the width of a block between them. */
export function Facts({ items, strip, className = "" }: { items: FactList; strip?: boolean; className?: string }) {
  return (
    <dl className={`${strip ? "facts-strip" : "flex flex-wrap gap-x-10 gap-y-5"} ${className}`}>
      {items.map(
        (f) =>
          f && (
            <div key={f.label} title={f.title} className="min-w-0">
              <dt className="text-[13px] leading-snug text-ink-2">{f.label}</dt>
              <dd className="t-value mt-1 truncate">{f.value}</dd>
              {f.hint && <dd className="t-note mt-0.5 line-clamp-2">{f.hint}</dd>}
            </div>
          ),
      )}
    </dl>
  );
}
