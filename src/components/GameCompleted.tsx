import { useState } from "react";
import { useTranslation } from "react-i18next";
import { RotateCcw, Trophy } from "lucide-react";
import { useSetCompleted } from "../hooks/useData";
import { formatDuration } from "../lib/format";

/**
 * Big "Прошёл" button on a game's page: pressing it unrolls the relief of the profile
 * over the block, and it then says when and in how many hours the game was finished.
 */
export function GameCompleted({ id, completedAt, playMs, allTimeMs }: { id: number; completedAt: number | null; playMs: number | null; allTimeMs: number }) {
  const { t, i18n } = useTranslation();
  const set = useSetCompleted(id);
  // Unrolls only after a click here, not when an already finished game is opened.
  const [pour, setPour] = useState(false);
  const done = completedAt !== null;
  const date = done ? new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(completedAt) : "";

  if (!done) {
    return (
      <button
        type="button"
        disabled={set.isPending}
        onClick={() => {
          setPour(true);
          set.mutate(true);
        }}
        className="plate group flex min-h-20 w-full items-center gap-5 !py-4 text-left transition-shadow hover:ring-2 hover:ring-liquid-ink"
      >
        <span className="btn-liquid grid h-12 w-12 shrink-0 place-items-center rounded-[14px]">
          <Trophy size={24} strokeWidth={1.8} />
        </span>
        <span>
          <span className="t-value block">{t("detail.completedBtn")}</span>
          <span className="block text-[14px] text-ink-2">{allTimeMs > 0 ? t("detail.completedBtnHint", { time: formatDuration(allTimeMs) }) : t("detail.completedBtnHintEmpty")}</span>
        </span>
      </button>
    );
  }
  return (
    <div className="plate relative flex min-h-20 w-full items-center gap-5 overflow-hidden !py-4 text-white">
      <span aria-hidden className={`done-art absolute inset-0 ${pour ? "unroll" : ""}`} />
      <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-[var(--logo-4)] text-[#0d1f1a]">
        <Trophy size={24} strokeWidth={1.8} />
      </span>
      <div className="relative min-w-0 flex-1">
        <div className="t-value">{t("detail.completed")}</div>
        <div className="truncate text-[14px]">{playMs ? t("detail.completedOn", { date, time: formatDuration(playMs) }) : t("detail.completedOnNoTime", { date })}</div>
      </div>
      <button type="button" disabled={set.isPending} onClick={() => set.mutate(false)} className="btn relative !bg-black/60 !text-white hover:!bg-black/75">
        <RotateCcw size={15} /> {t("detail.completedUndo")}
      </button>
    </div>
  );
}
