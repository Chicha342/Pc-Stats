import type { LucideIcon } from "lucide-react";
import { motion } from "framer-motion";
import { useGlare } from "../hooks/useGlare";

/** Gradient "hero" card used on the overview screen. */
export function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  gradient,
  className = "",
  children,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  hint?: string;
  gradient: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const g = useGlare<HTMLDivElement>();
  return (
    <motion.div
      whileHover={{ y: -3 }}
      transition={{ type: "spring", stiffness: 400, damping: 28 }}
      className={className}
    >
      <div
        ref={g.ref}
        onPointerMove={g.onPointerMove}
        onPointerEnter={g.onPointerEnter}
        onPointerLeave={g.onPointerLeave}
        className="glass flex h-full flex-col overflow-hidden p-5 text-white"
        style={{ background: gradient, ["--glass-glare" as string]: "rgba(255,255,255,0.35)", ["--glass-edge-hi" as string]: "rgba(255,255,255,0.7)", ["--glass-edge-lo" as string]: "rgba(255,255,255,0.12)" }}
      >
        <div className="flex items-center gap-2 text-[13px] font-semibold tracking-wide text-white/90 uppercase">
          <span className="grid h-7 w-7 place-items-center rounded-[9px] bg-white/20 backdrop-blur">
            <Icon size={16} strokeWidth={2.2} />
          </span>
          {label}
        </div>
        <div className="mt-4 truncate text-[30px] leading-none font-bold tracking-[-0.02em] [text-shadow:0_1px_12px_rgba(0,0,0,0.15)]">
          {value}
        </div>
        {hint && <div className="mt-2 truncate text-[13px] text-white/85">{hint}</div>}
        {children}
      </div>
    </motion.div>
  );
}
