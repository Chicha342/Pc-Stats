import { useTranslation } from "react-i18next";
import { Sparkles } from "lucide-react";
import preview from "../../assets/current.webp";
import { switchDesign } from "../../lib/design";

/** Back to the current interface. The only block here that version 1.0.6 did not have. */
export function CurrentSwitch() {
  const { t } = useTranslation();
  return (
    <button
      onClick={() => switchDesign("current")}
      className="mb-4 flex w-full max-w-3xl items-center gap-5 rounded-[26px] p-5 text-left text-white shadow-lg transition-[filter] hover:brightness-110"
      style={{ background: "linear-gradient(120deg, #4f46e5, #9333ea)" }}
    >
      <span className="grid h-13 w-13 shrink-0 place-items-center rounded-2xl bg-white/20">
        <Sparkles size={26} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[22px] leading-tight font-semibold">{t("design.toCurrent")}</span>
        <span className="mt-1 block text-[14px] leading-snug">{t("design.toCurrentHint")}</span>
      </span>
      <img src={preview} alt="" width={160} height={102} className="shrink-0 rounded-[10px] ring-1 ring-white/30" />
    </button>
  );
}
