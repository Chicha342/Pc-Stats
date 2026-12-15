import { useTranslation } from "react-i18next";
import { Undo2 } from "lucide-react";
import preview from "../assets/legacy.webp";
import { switchDesign } from "../lib/design";

/** The way back to the interface of version 1.0.6. */
export function LegacySwitch() {
  const { t } = useTranslation();
  return (
    <button
      onClick={() => switchDesign("legacy")}
      // One piece of relief over the whole width: repeated, its seams would show at this size.
      style={{ backgroundSize: "cover" }}
      className="btn-liquid flex w-full items-center gap-6 rounded-[var(--r-plate)] p-5 text-left"
    >
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[16px] bg-white/15">
        <Undo2 size={28} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[24px] leading-tight font-semibold">{t("design.toLegacy")}</span>
        <span className="mt-1.5 block max-w-[90ch] text-[14px] leading-snug">{t("design.toLegacyHint")}</span>
      </span>
      <img src={preview} alt="" width={176} height={112} className="shrink-0 rounded-[10px] shadow-[0_0_0_1px_rgba(255,255,255,0.25)]" />
    </button>
  );
}
