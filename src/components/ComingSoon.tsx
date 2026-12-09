import { Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { GlassPanel } from "./GlassPanel";

export function ComingSoon({ stage }: { stage: number }) {
  const { t } = useTranslation();
  return (
    <GlassPanel className="flex flex-col items-center justify-center gap-3 px-8 py-20 text-center">
      <div className="grid h-14 w-14 place-items-center rounded-[18px] bg-gradient-to-br from-[#6d6bff] to-[#c255f5] text-white shadow-lg">
        <Sparkles size={26} />
      </div>
      <div className="text-[20px] font-semibold tracking-[-0.015em]">{t("soon.title")}</div>
      <div className="text-[15px] text-[var(--text-2)]">{t("soon.stage", { n: stage })}</div>
    </GlassPanel>
  );
}
