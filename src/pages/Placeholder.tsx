import { useTranslation } from "react-i18next";
import { PageHeader } from "../components/PageHeader";
import { ComingSoon } from "../components/ComingSoon";

export default function Placeholder({ page, stage }: { page: string; stage: number }) {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t(`nav.${page}`)} subtitle={t(`pages.${page}`)} />
      <ComingSoon stage={stage} />
    </>
  );
}
