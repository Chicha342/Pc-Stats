import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { Palette, Activity, FlaskConical, RefreshCw, Puzzle, Copy, Check, FolderOpen, Eye, EyeOff, ImagePlus, X, Download, Info, ExternalLink } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { CurrentSwitch } from "../components/CurrentSwitch";
import { Segmented } from "../components/Segmented";
import { Toggle } from "../components/Toggle";
import { useUi, type Lang, type ThemeMode } from "../../store/ui";
import { useUpdate } from "../../store/update";
import { useExtensionStatus, useRegenerateDemo, useRegenerateToken, useSettings, useUpdateSettings } from "../../hooks/useData";
import { api } from "../../lib/api";
import { isTauri } from "../../lib/tauri";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Settings as S } from "../../lib/api";
import { DataTools } from "../components/DataTools";
import { CategoryEditor } from "../components/CategoryEditor";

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

function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-3">
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-40 accent-[var(--accent)]"
      />
      <span className="w-12 text-right text-[13px] text-[var(--text-2)] tabular-nums">{format(value)}</span>
    </div>
  );
}

function BackgroundRows() {
  const { t } = useTranslation();
  const { bgVersion, bgBlur, bgDim, setBackground } = useUi();
  const [error, setError] = useState<string | null>(null);
  if (!isTauri()) return null;
  const pick = () =>
    api
      .pickBackground()
      .then((ok) => {
        setError(null);
        if (ok) setBackground({ bgVersion: Date.now() });
      })
      .catch((e) => setError(String(e)));
  const clear = () =>
    api
      .clearBackground()
      .then(() => setBackground({ bgVersion: null }))
      .catch((e) => setError(String(e)));
  const btn =
    "inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--control-bg)] px-3.5 text-[14px] font-medium ring-1 ring-[var(--hairline)] transition-colors hover:text-[var(--text-1)]";
  return (
    <>
      <Row label={t("settings.background")} hint={error ?? t("settings.backgroundHint")}>
        <div className="flex gap-2">
          <button onClick={() => void pick()} className={btn}>
            <ImagePlus size={15} /> {bgVersion ? t("settings.backgroundChange") : t("settings.backgroundPick")}
          </button>
          {bgVersion !== null && (
            <button onClick={() => void clear()} className={btn} aria-label={t("settings.backgroundRemove")} title={t("settings.backgroundRemove")}>
              <X size={15} />
            </button>
          )}
        </div>
      </Row>
      {bgVersion !== null && (
        <>
          <Row label={t("settings.backgroundBlur")}>
            <Slider label={t("settings.backgroundBlur")} value={bgBlur} min={0} max={60} step={2} format={(v) => `${v}px`} onChange={(v) => setBackground({ bgBlur: v })} />
          </Row>
          <Row label={t("settings.backgroundDim")} hint={t("settings.backgroundDimHint")}>
            <Slider label={t("settings.backgroundDim")} value={bgDim} min={0} max={0.8} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => setBackground({ bgDim: v })} />
          </Row>
        </>
      )}
    </>
  );
}

function AutostartRow() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["autostart"], queryFn: api.autostart, enabled: isTauri() });
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const hint = error
    ? t("settings.autostartError", { error })
    : data.devBuild
      ? t("settings.autostartDev")
      : data.otherPath
        ? t("settings.autostartOther")
        : t("settings.autostartHint");
  const toggle = (v: boolean) =>
    api
      .setAutostart(v)
      .then((st) => {
        setError(st.enabled === v ? null : t("settings.autostartNotSaved"));
        qc.setQueryData(["autostart"], st);
      })
      .catch((e) => setError(String(e)));
  return (
    <Row label={t("settings.autostart")} hint={hint}>
      <Toggle label={t("settings.autostart")} checked={data.enabled} onChange={(v) => void toggle(v)} />
    </Row>
  );
}

const AFK_PRESETS = [60, 180, 300, 600, 900];

/** Free AFK threshold in minutes (0.5–60), saved on Enter / blur. */
function AfkMinutesInput({ secs, onSave }: { secs: number; onSave: (secs: number) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState(String(secs / 60));
  useEffect(() => setText(String(secs / 60)), [secs]);
  const commit = () => {
    const min = Number(text.replace(",", "."));
    if (!Number.isFinite(min) || min <= 0) {
      setText(String(secs / 60));
      return;
    }
    const next = Math.round(Math.min(60, Math.max(0.5, min)) * 60);
    setText(String(next / 60));
    if (next !== secs) onSave(next);
  };
  return (
    <label className="flex items-center gap-2 text-[14px] text-[var(--text-2)]">
      <input
        type="number"
        inputMode="decimal"
        min={0.5}
        max={60}
        step={0.5}
        value={text}
        aria-label={t("settings.afkCustomLabel")}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        className="h-9 w-24 rounded-[10px] bg-[var(--control-bg)] px-3 text-[15px] text-[var(--text-1)] tabular-nums ring-1 ring-[var(--hairline)] outline-none focus:ring-2 focus:ring-[var(--accent)]"
      />
      {t("settings.afkMinutes")}
    </label>
  );
}

function TrackingSection() {
  const { t } = useTranslation();
  const { data } = useSettings();
  const update = useUpdateSettings();
  const [afkCustomPicked, setAfkCustom] = useState(false);
  if (!data) return null;
  const set = (patch: Partial<S>) => update.mutate({ ...data, ...patch });
  const afkOptions = AFK_PRESETS.map((s) => ({ value: String(s), label: t("settings.min", { n: s / 60 }) }));
  const afkCustom = afkCustomPicked || !AFK_PRESETS.includes(data.afkThresholdSecs);
  return (
    <GlassPanel className="mt-4 max-w-3xl p-5">
      <div className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
        <Activity size={18} className="text-[var(--accent)]" /> {t("settings.tracking")}
      </div>
      <AutostartRow />
      <Row label={t("settings.paused")} hint={t("settings.pausedHint")}>
        <Toggle label={t("settings.paused")} checked={data.paused} onChange={(v) => set({ paused: v })} />
      </Row>
      <Row label={t("settings.afk")} hint={t("settings.afkHint")}>
        <Segmented<string>
          label={t("settings.afk")}
          value={afkCustom ? "custom" : String(data.afkThresholdSecs)}
          onChange={(v) => (v === "custom" ? setAfkCustom(true) : (setAfkCustom(false), set({ afkThresholdSecs: Number(v) })))}
          options={[...afkOptions, { value: "custom", label: t("settings.afkCustom") }]}
        />
      </Row>
      {afkCustom && (
        <Row label={t("settings.afkCustomLabel")}>
          <AfkMinutesInput secs={data.afkThresholdSecs} onSave={(secs) => set({ afkThresholdSecs: secs })} />
        </Row>
      )}
      <Row label={t("settings.afkKeepsTime")} hint={t("settings.afkKeepsTimeHint")}>
        <Toggle label={t("settings.afkKeepsTime")} checked={data.afkKeepsTime} onChange={(v) => set({ afkKeepsTime: v })} />
      </Row>
      <Row label={t("settings.fullscreen")} hint={t("settings.fullscreenHint")}>
        <Toggle label={t("settings.fullscreen")} checked={data.keepActiveFullscreen} onChange={(v) => set({ keepActiveFullscreen: v })} />
      </Row>
      <Row label={t("settings.titles")} hint={t("settings.titlesHint")}>
        <Toggle label={t("settings.titles")} checked={data.trackTitles} onChange={(v) => set({ trackTitles: v })} />
      </Row>
      <Row label={t("settings.music")} hint={t("settings.musicHint")}>
        <Toggle label={t("settings.music")} checked={data.trackMusic} onChange={(v) => set({ trackMusic: v })} />
      </Row>
      {data.trackMusic && (
        <Row label={t("settings.musicBrowsers")} hint={t("settings.musicBrowsersHint")}>
          <Toggle label={t("settings.musicBrowsers")} checked={data.musicBrowsers} onChange={(v) => set({ musicBrowsers: v })} />
        </Row>
      )}
      <Row label={t("settings.extra")} hint={t("settings.extraHint")}>
        <Toggle label={t("settings.extra")} checked={data.extraStats} onChange={(v) => set({ extraStats: v })} />
      </Row>
      <Row label={t("settings.notifications")} hint={t("settings.notificationsHint")}>
        <div className="flex items-center gap-3">
          <button
            onClick={() => void api.testNotification()}
            disabled={!data.notifications}
            className="h-8 rounded-full bg-[var(--control-bg)] px-3 text-[13px] font-medium ring-1 ring-[var(--hairline)] hover:bg-[var(--glass-bg-strong)] disabled:opacity-40"
          >
            {t("settings.notificationsTest")}
          </button>
          <Toggle label={t("settings.notifications")} checked={data.notifications} onChange={(v) => set({ notifications: v })} />
        </div>
      </Row>
    </GlassPanel>
  );
}

function DataSection() {
  const { t } = useTranslation();
  const { data } = useSettings();
  const update = useUpdateSettings();
  const regen = useRegenerateDemo();
  if (!data) return null;
  return (
    <GlassPanel className="mt-4 max-w-3xl p-5">
      <div className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
        <FlaskConical size={18} className="text-[var(--accent)]" /> {t("settings.data")}
      </div>
      <Row label={t("settings.demo")} hint={t("settings.demoHint")}>
        <div className="flex items-center gap-3">
          {update.isPending && <span className="text-[13px] text-[var(--text-2)]">{t("settings.generating")}</span>}
          <Toggle label={t("settings.demo")} checked={data.demoMode} onChange={(v) => update.mutate({ ...data, demoMode: v })} />
        </div>
      </Row>
      {data.demoMode && (
        <Row label={t("settings.regenerate")} hint={t("settings.regenerateHint")}>
          <button
            onClick={() => regen.mutate()}
            disabled={regen.isPending}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--control-bg)] px-4 text-[14px] font-medium ring-1 ring-[var(--hairline)] transition-colors hover:bg-[var(--glass-bg-strong)] disabled:opacity-50"
          >
            <RefreshCw size={14} className={regen.isPending ? "animate-spin" : ""} /> {t("settings.regenerateBtn")}
          </button>
        </Row>
      )}
    </GlassPanel>
  );
}

function UpdateSection() {
  const { t, i18n } = useTranslation();
  const { info, phase, error, installing, check, install } = useUpdate();
  const { data: settings } = useSettings();
  const save = useUpdateSettings();
  const { data: ver } = useQuery({ queryKey: ["appVersion"], queryFn: () => import("@tauri-apps/api/app").then((m) => m.getVersion()), enabled: isTauri() });
  if (!isTauri()) return null;
  const size = (b: number | null) => (b ? ` · ${(b / 1024 / 1024).toFixed(1)} ${t("settings.mb")}` : "");
  const date = (s: string | null) => (s ? new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(new Date(s)) : "");
  let hint = t("settings.updatesHint");
  if (info && !info.available) hint = t("settings.updatesLatest", { version: info.current });
  if (info?.available) hint = t("settings.updatesAvailable", { version: info.latest, date: date(info.publishedAt) }) + size(info.size);
  if (phase === "checking") hint = t("settings.updatesChecking");
  if (phase === "installing") hint = t("settings.updatesInstalling");
  if (phase === "restarting") hint = t("settings.updatesRestarting", { version: installing });
  if (phase === "error") hint = t("settings.updatesError", { error });
  return (
    <GlassPanel className="mt-4 max-w-3xl p-5">
      <div className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
        <Info size={18} className="text-[var(--accent)]" /> {t("settings.about")}
      </div>
      <Row label={`PC Stats ${ver ?? ""}`} hint={hint}>
        <div className="flex flex-wrap justify-end gap-2">
          {info?.available && (
            <button onClick={() => void api.openReleasePage(info.url)} className={`${btn} whitespace-nowrap`}>
              <ExternalLink size={14} /> {t("settings.updatesWhatsNew")}
            </button>
          )}
          {info?.available ? (
            <button
              onClick={() => void install()}
              disabled={phase === "installing" || phase === "restarting"}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-r from-[#6d6bff] to-[#c255f5] px-4 text-[14px] font-semibold whitespace-nowrap text-white shadow-[0_6px_18px_-6px_#8b5cf6] transition-[filter] hover:brightness-110 disabled:opacity-60"
            >
              <Download size={14} className={phase === "installing" ? "animate-bounce" : ""} />
              {phase === "installing" ? t("settings.updatesDownloading") : t("settings.updatesInstall", { version: info.latest })}
            </button>
          ) : (
            <button onClick={() => void check()} disabled={phase === "checking" || phase === "restarting"} className={`${btn} whitespace-nowrap`}>
              <RefreshCw size={14} className={phase === "checking" ? "animate-spin" : ""} /> {t("settings.updatesCheck")}
            </button>
          )}
        </div>
      </Row>
      {settings && (
        <Row label={t("settings.updatesAuto")} hint={t("settings.updatesAutoHint")}>
          <Toggle label={t("settings.updatesAuto")} checked={settings.checkUpdates} onChange={(v) => save.mutate({ ...settings, checkUpdates: v })} />
        </Row>
      )}
    </GlassPanel>
  );
}

const btn =
  "inline-flex h-9 items-center gap-2 rounded-full bg-[var(--control-bg)] px-4 text-[14px] font-medium ring-1 ring-[var(--hairline)] transition-colors hover:bg-[var(--glass-bg-strong)] disabled:opacity-50";

function ExtensionSection() {
  const { t, i18n } = useTranslation();
  const { data } = useExtensionStatus();
  const regen = useRegenerateToken();
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (location.hash === "#extension") document.getElementById("extension")?.scrollIntoView({ behavior: "smooth" });
  }, []);
  if (!data) return null;

  const online = data.lastSeen > 0 && now - data.lastSeen < 2 * 60_000;
  const state = data.error ? "error" : online ? "online" : data.lastSeen > 0 || data.hasData ? "idle" : "never";
  const dot = { online: "#34c759", idle: "#ff9f0a", never: "#8a93a6", error: "#ff453a" }[state];
  const ago = data.lastSeen
    ? new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(-Math.max(0, Math.round((now - data.lastSeen) / 60_000)), "minute")
    : "";
  const copy = async () => {
    await navigator.clipboard.writeText(data.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <GlassPanel className="mt-4 max-w-3xl scroll-mt-4 p-5" id="extension">
      <div className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
        <Puzzle size={18} className="text-[var(--accent)]" /> {t("ext.title")}
      </div>
      <div className="flex items-center gap-2.5 rounded-[14px] bg-[var(--control-bg)] px-4 py-3 text-[14px] font-medium">
        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: dot, boxShadow: state === "online" ? `0 0 0 4px ${dot}33` : undefined }} />
        <span>
          {state === "error" && t("ext.error", { e: data.error })}
          {state === "online" && t("ext.online", { browser: data.browser })}
          {state === "idle" && (data.lastSeen ? t("ext.idle", { ago }) : t("ext.idleNoSession"))}
          {state === "never" && t("ext.never")}
        </span>
      </div>

      <Row label={t("ext.token")} hint={t("ext.tokenHint")}>
        <div className="flex items-center gap-2">
          <code className="w-52 truncate rounded-[10px] bg-[var(--control-bg)] px-3 py-2 font-mono text-[12.5px] ring-1 ring-[var(--hairline)]">
            {shown ? data.token : "•".repeat(24)}
          </code>
          <button className={btn + " w-9 justify-center px-0"} onClick={() => setShown(!shown)} aria-label={shown ? t("ext.hide") : t("ext.show")}>
            {shown ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
          <button className={btn} onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t("ext.copied") : t("ext.copy")}
          </button>
        </div>
      </Row>
      <Row label={t("ext.newToken")} hint={t("ext.newTokenHint")}>
        <button className={btn} onClick={() => regen.mutate()} disabled={regen.isPending}>
          <RefreshCw size={14} /> {t("ext.newTokenBtn")}
        </button>
      </Row>

      <div className="border-t border-[var(--hairline)] pt-4">
        <div className="flex items-center justify-between gap-4">
          <div className="text-[15px] font-medium">{t("ext.install")}</div>
          <button className={btn} onClick={() => void api.openExtensionFolder()}>
            <FolderOpen size={15} /> {t("ext.openFolder")}
          </button>
        </div>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[13.5px] text-[var(--text-2)]">
          <li>{t("ext.step1")}</li>
          <li>{t("ext.step2")}</li>
          <li>{t("ext.step3")}</li>
        </ol>
        <p className="mt-3 text-[13px] text-[var(--text-2)]">{t("ext.firefox")}</p>
        <p className="mt-2 text-[12px] text-[var(--text-3)]">{t("ext.privacy", { port: data.port })}</p>
      </div>
    </GlassPanel>
  );
}

export default function Settings() {
  const { t } = useTranslation();
  const ui = useUi();
  return (
    <>
      <PageHeader title={t("nav.settings")} subtitle={t("pages.settings")} />
      <CurrentSwitch />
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
        <BackgroundRows />
      </GlassPanel>
      <TrackingSection />
      <ExtensionSection />
      <CategoryEditor />
      <DataTools />
      <DataSection />
      <UpdateSection />
    </>
  );
}
