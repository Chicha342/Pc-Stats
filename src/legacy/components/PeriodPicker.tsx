import { useTranslation } from "react-i18next";
import { Segmented } from "./Segmented";
import { PERIODS, type Period } from "../../lib/period";
import { useUi } from "../../store/ui";

export function PeriodPicker() {
  const { t } = useTranslation();
  const period = useUi((s) => s.period);
  const setPeriod = useUi((s) => s.setPeriod);
  return (
    <Segmented<Period>
      label={t("period.label")}
      value={period}
      onChange={setPeriod}
      options={PERIODS.map((p) => ({ value: p, label: t(`period.${p}`) }))}
    />
  );
}
