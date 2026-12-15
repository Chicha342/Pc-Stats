import { useTranslation } from "react-i18next";
import { Undo2 } from "lucide-react";
import preview from "../assets/legacy.webp";
import { Figure } from "./Figure";
import { switchDesign } from "../lib/design";

/** The way back to the interface of version 1.0.6. */
export function LegacySwitch() {
  const { t } = useTranslation();
  return (
    <button
      onClick={() => switchDesign("legacy")}
      className="switch-art relative flex w-full items-center gap-6 rounded-[var(--r-plate)] p-5 text-left"
    >
      <Figure name="history" className="absolute inset-y-0 right-[236px] h-full w-[300px] max-[1239px]:hidden" />
      <span className="relative grid h-14 w-14 shrink-0 place-items-center rounded-[16px] bg-white/15">
        <Undo2 size={28} strokeWidth={2} />
      </span>
      <span className="relative min-w-0 flex-1">
        <span className="block text-[24px] leading-tight font-semibold">{t("design.toLegacy")}</span>
        <span className="mt-1.5 block max-w-[74ch] text-[14px] leading-snug">{t("design.toLegacyHint")}</span>
      </span>
      <img src={preview} alt="" width={208} height={132} className="relative shrink-0 rounded-[10px] shadow-[0_0_0_1px_rgba(255,255,255,0.25)]" />
    </button>
  );
}
