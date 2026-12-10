import { useEffect } from "react";
import { animate, motion, useMotionValue, useTransform, useReducedMotion } from "framer-motion";

/** Spring-animated number; `format` turns the raw value into display text. */
export function AnimatedNumber({ value, format = (v) => Math.round(v).toString() }: { value: number; format?: (v: number) => string }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const text = useTransform(mv, format);
  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    // Small live updates (every few seconds) just set the value; only real changes spring.
    const prev = mv.get();
    if (prev > 0 && Math.abs(value - prev) <= Math.max(1, Math.abs(prev) * 0.05)) {
      mv.set(value);
      return;
    }
    const c = animate(mv, value, { type: "spring", stiffness: 70, damping: 20 });
    return () => c.stop();
  }, [value, reduce, mv]);
  return <motion.span className="tabular-nums">{text}</motion.span>;
}
