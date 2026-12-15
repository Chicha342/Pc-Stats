import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import { formatDuration } from "../../lib/format";

/** Share of each category: one bar and a tile per category. In a `flex flex-col` card the tiles take all the height. */
export function CategorySplit({ items }: { items: { key: string; color: string; ms: number }[] }) {
  const { t } = useTranslation();
  const total = items.reduce((s, c) => s + c.ms, 0) || 1;
  return (
    <>
      <div className="mb-4 flex h-3 shrink-0 overflow-hidden rounded-full bg-[var(--control-bg)]">
        {items.map((c) => (
          <motion.div
            key={c.key}
            style={{ background: c.color }}
            initial={{ width: 0 }}
            animate={{ width: `${(c.ms / total) * 100}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 22 }}
          />
        ))}
      </div>
      <ul className="grid flex-1 auto-rows-fr grid-cols-2 gap-2 [&>li:last-child:nth-child(odd)]:col-span-2">
        {items.map((c) => (
          <li key={c.key} className="flex min-h-12 items-center gap-3 rounded-[14px] bg-[var(--control-bg)] px-3.5 py-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[14px] font-medium">{t(`categories.${c.key}`, { defaultValue: c.key })}</div>
              <div className="truncate text-[12px] text-[var(--text-2)] tabular-nums">{formatDuration(c.ms)}</div>
            </div>
            <span className="shrink-0 text-[16px] font-semibold tabular-nums">{Math.round((c.ms / total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </>
  );
}
