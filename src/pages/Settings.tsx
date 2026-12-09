import { useTranslation } from "react-i18next";
import { Palette, Activity } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { Segmented } from "../components/Segmented";
import { Toggle } from "../components/Toggle";
import { useUi, type Lang, type ThemeMode } from "../store/ui";
import { useSettings, useUpdateSettings } from "../hooks/useData";
import type { Settings as S } from "../lib/api";

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-t border-[var(--hairline)] py-4 first:border-t-0">
      <div>
        <div className="text-[15px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[13px] text-[var(--text-2)]">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

function TrackingSection() {
  const { t } = useTranslation();
  const { data } = useSettings();
  const update = useUpdateSettings();
  if (!data) return null;
  const set = (patch: Partial<S>) => update.mutate({ ...data, ...patch });
  const afkOptions = [60, 180, 300, 600, 900].map((s) => ({ value: String(s), label: t("settings.min", { n: s / 60 }) }));
  return (
    <GlassPanel className="mt-4 max-w-3xl p-5">
      <div className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
        <Activity size={18} className="text-[var(--accent)]" /> {t("settings.tracking")}
      </div>
      <Row label={t("settings.paused")} hint={t("settings.pausedHint")}>
        <Toggle label={t("settings.paused")} checked={data.paused} onChange={(v) => set({ paused: v })} />
      </Row>
      <Row label={t("settings.afk")} hint={t("settings.afkHint")}>
        <Segmented<string>
          label={t("settings.afk")}
          value={String(data.afkThresholdSecs)}
          onChange={(v) => set({ afkThresholdSecs: Number(v) })}
          options={afkOptions}
        />
      </Row>
      <Row label={t("settings.fullscreen")} hint={t("settings.fullscreenHint")}>
        <Toggle label={t("settings.fullscreen")} checked={data.keepActiveFullscreen} onChange={(v) => set({ keepActiveFullscreen: v })} />
      </Row>
      <Row label={t("settings.titles")} hint={t("settings.titlesHint")}>
        <Toggle label={t("settings.titles")} checked={data.trackTitles} onChange={(v) => set({ trackTitles: v })} />
      </Row>
      <Row label={t("settings.extra")} hint={t("settings.extraHint")}>
        <Toggle label={t("settings.extra")} checked={data.extraStats} onChange={(v) => set({ extraStats: v })} />
      </Row>
    </GlassPanel>
  );
}

export default function Settings() {
  const { t } = useTranslation();
  const ui = useUi();
  return (
    <>
      <PageHeader title={t("nav.settings")} subtitle={t("pages.settings")} />
      <GlassPanel className="max-w-3xl p-5">
        <div className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
          <Palette size={18} className="text-[var(--accent)]" /> {t("settings.appearance")}
        </div>
        <Row label={t("settings.theme")}>
          <Segmented<ThemeMode>
            label={t("settings.theme")}
            value={ui.theme}
            onChange={ui.setTheme}
            options={[
              { value: "light", label: t("settings.themeLight") },
              { value: "dark", label: t("settings.themeDark") },
              { value: "auto", label: t("settings.themeAuto") },
            ]}
          />
        </Row>
        <Row label={t("settings.language")}>
          <Segmented<Lang>
            label={t("settings.language")}
            value={ui.lang}
            onChange={ui.setLang}
            options={[
              { value: "ru", label: "Русский" },
              { value: "uk", label: "Українська" },
              { value: "en", label: "English" },
            ]}
          />
        </Row>
        <Row label={t("settings.reduceTransparency")} hint={t("settings.reduceTransparencyHint")}>
          <Toggle label={t("settings.reduceTransparency")} checked={ui.reduceTransparency} onChange={ui.setReduceTransparency} />
        </Row>
      </GlassPanel>
      <TrackingSection />
    </>
  );
}
