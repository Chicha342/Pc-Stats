import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Trophy, RotateCcw } from "lucide-react";
import { useSetCompleted } from "../../hooks/useData";
import { formatDuration } from "../../lib/format";

const GOLD = "linear-gradient(135deg,#f59e0b 0%,#f97316 55%,#ef4444 100%)";
const DONE = "linear-gradient(135deg,#16a34a 0%,#22c55e 45%,#14b8a6 100%)";

/** Sparks that fly out of the button when a game is marked as completed. */
function Burst() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
      {Array.from({ length: 14 }, (_, i) => {
        const a = (i / 14) * Math.PI * 2;
        const r = 120 + (i % 3) * 40;
        return (
          <motion.span
            key={i}
            className="absolute h-2.5 w-2.5 rounded-full"
            style={{ background: ["#fde047", "#ffffff", "#fb923c", "#4ade80"][i % 4] }}
            initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            animate={{ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.45, scale: 0.3, opacity: 0 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
          />
        );
      })}
    </div>
  );
}

/** Big "Прошёл" button on a game's page; after marking shows when and in how many hours. */
export function GameCompleted({ id, completedAt, playMs, allTimeMs }: { id: number; completedAt: number | null; playMs: number | null; allTimeMs: number }) {
  const { t, i18n } = useTranslation();
  const set = useSetCompleted(id);
  const reduce = useReducedMotion();
  const [burst, setBurst] = useState(0);
  const date = completedAt !== null ? new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(completedAt) : "";

  return (
    <div className="relative mb-4">
      <AnimatePresence mode="wait" initial={false}>
        {completedAt === null ? (
          <motion.button
            key="mark"
            type="button"
            disabled={set.isPending}
            onClick={() => {
              set.mutate(true);
              setBurst((b) => b + 1);
            }}
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            whileHover={reduce ? undefined : { scale: 1.01, y: -2 }}
            whileTap={reduce ? undefined : { scale: 0.98 }}
            className="update-btn glass relative flex w-full cursor-pointer items-center justify-center gap-4 overflow-hidden rounded-[24px] px-6 py-6 text-white shadow-[0_12px_40px_-12px_rgba(249,115,22,0.7)]"
            style={{ background: GOLD, ["--glass-glare" as string]: "rgba(255,255,255,0.35)" }}
          >
            <span aria-hidden className="update-shine pointer-events-none absolute inset-0" />
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px] bg-white/20 shadow-inner">
              <Trophy size={30} strokeWidth={2.2} />
            </span>
            <span className="text-left">
              <span className="block text-[26px] leading-tight font-bold tracking-[-0.02em] [text-shadow:0_1px_12px_rgba(0,0,0,0.18)]">
                {t("detail.completedBtn")}
              </span>
              <span className="block text-[14px] font-medium text-white/90">
                {allTimeMs > 0 ? t("detail.completedBtnHint", { time: formatDuration(allTimeMs) }) : t("detail.completedBtnHintEmpty")}
              </span>
            </span>
          </motion.button>
        ) : (
          <motion.div
            key="done"
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ type: "spring", stiffness: 260, damping: 22 }}
            className="glass relative flex items-center gap-4 overflow-hidden rounded-[24px] px-6 py-5 text-white shadow-[0_12px_40px_-12px_rgba(34,197,94,0.6)]"
            style={{ background: DONE }}
          >
            <motion.span
              className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px] bg-white/20 shadow-inner"
              initial={reduce ? false : { rotate: -20, scale: 0.6 }}
              animate={{ rotate: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 300, damping: 14 }}
            >
              <Trophy size={30} strokeWidth={2.2} />
            </motion.span>
            <div className="min-w-0 flex-1">
              <div className="text-[26px] leading-tight font-bold tracking-[-0.02em] [text-shadow:0_1px_12px_rgba(0,0,0,0.15)]">{t("detail.completed")}</div>
              <div className="truncate text-[14px] font-medium text-white/90">
                {playMs ? t("detail.completedOn", { date, time: formatDuration(playMs) }) : t("detail.completedOnNoTime", { date })}
              </div>
            </div>
            <button
              type="button"
              disabled={set.isPending}
              onClick={() => set.mutate(false)}
              className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/20 px-3.5 text-[13px] font-semibold text-white transition-colors hover:bg-white/30"
            >
              <RotateCcw size={14} /> {t("detail.completedUndo")}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {burst > 0 && !reduce && <Burst key={burst} />}
    </div>
  );
}
