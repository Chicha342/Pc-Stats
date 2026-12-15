import { useTranslation } from "react-i18next";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { RefreshCw, Copy, Check, FolderOpen, Eye, EyeOff, ImagePlus, X, Download, ExternalLink } from "lucide-react";
import { Hero } from "../components/Page";
import { Chapter, Row } from "../components/SettingsParts";
import { LegacySwitch } from "../components/LegacySwitch";
import { Segmented } from "../components/Segmented";
import { Toggle } from "../components/Toggle";
import { ACCENTS, useUi, type Lang, type ThemeMode } from "../store/ui";
import { useUpdate } from "../store/update";
import { useExtensionStatus, useRegenerateDemo, useRegenerateToken, useSettings, useUpdateSettings } from "../hooks/useData";
import { api } from "../lib/api";
import { isTauri } from "../lib/tauri";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Settings as S } from "../lib/api";
import { DataTools } from "../components/DataTools";
import { CategoryEditor } from "../components/CategoryEditor";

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
        className="w-44"
      />
      <span className="t-num w-12 text-right text-ink-2">{format(value)}</span>
    </div>
  );
}

/** Colour profiles shown as they are: a piece of their own relief. */
function AccentPicker() {
  const { t } = useTranslation();
  const { accent, setAccent } = useUi();
  const move = (e: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const i = (ACCENTS.indexOf(accent) + step + ACCENTS.length) % ACCENTS.length;
    setAccent(ACCENTS[i]);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <div className="wide">
      <div className="font-semibold">{t("settings.accent")}</div>
      <div className="t-note mt-0.5">{t("settings.accentHint")}</div>
      <div role="radiogroup" aria-label={t("settings.accent")} onKeyDown={move} className="mt-3 grid grid-cols-5 gap-3">
        {ACCENTS.map((a) => (
          <button key={a} role="radio" aria-checked={a === accent} tabIndex={a === accent ? 0 : -1} onClick={() => setAccent(a)} className="accent-card">
            <span data-accent={a} className="accent-art" />
            <span className="flex items-center justify-center gap-1.5 py-2 text-[14px] font-semibold">
              {a === accent && <Check size={15} strokeWidth={2.6} className="text-liquid-ink" />}
              {t(`settings.accents.${a}`)}
            </span>
          </button>
        ))}
      </div>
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
  return (
    <>
      <Row label={t("settings.background")} hint={error ?? t("settings.backgroundHint")}>
        <div className="flex gap-2">
          <button onClick={() => void pick()} className="btn">
            <ImagePlus size={15} /> {bgVersion ? t("settings.backgroundChange") : t("settings.backgroundPick")}
          </button>
          {bgVersion !== null && (
            <button onClick={() => void clear()} className="icon-btn" aria-label={t("settings.backgroundRemove")} title={t("settings.backgroundRemove")}>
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
    <label className="flex items-center gap-2 text-[14px] text-ink-2">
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
        className="field t-num w-24"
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
    <Chapter id="tracking" title={t("settings.tracking")}>
      <AutostartRow />
      <Row label={t("settings.paused")} hint={t("settings.pausedHint")}>
        <Toggle label={t("settings.paused")} checked={data.paused} onChange={(v) => set({ paused: v })} />
      </Row>
      <Row wide label={t("settings.afk")} hint={t("settings.afkHint")}>
        <Segmented<string>
          label={t("settings.afk")}
          value={afkCustom ? "custom" : String(data.afkThresholdSecs)}
          onChange={(v) => (v === "custom" ? setAfkCustom(true) : (setAfkCustom(false), set({ afkThresholdSecs: Number(v) })))}
          options={[...afkOptions, { value: "custom", label: t("settings.afkCustom") }]}
        />
      </Row>
      {afkCustom && (
        <Row wide label={t("settings.afkCustomLabel")}>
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
      <Row wide={data.trackMusic} label={t("settings.notifications")} hint={t("settings.notificationsHint")}>
        <div className="flex items-center gap-3">
          <button
            onClick={() => void api.testNotification()}
            disabled={!data.notifications}
            className="btn"
          >
            {t("settings.notificationsTest")}
          </button>
          <Toggle label={t("settings.notifications")} checked={data.notifications} onChange={(v) => set({ notifications: v })} />
        </div>
      </Row>
    </Chapter>
  );
}

function DataSection() {
  const { t } = useTranslation();
  const { data } = useSettings();
  const update = useUpdateSettings();
  const regen = useRegenerateDemo();
  if (!data) return null;
  return (
    <Chapter id="demo" title={t("settings.data")}>
      <Row wide={!data.demoMode} label={t("settings.demo")} hint={t("settings.demoHint")}>
        <div className="flex items-center gap-3">
          {update.isPending && <span className="t-note">{t("settings.generating")}</span>}
          <Toggle label={t("settings.demo")} checked={data.demoMode} onChange={(v) => update.mutate({ ...data, demoMode: v })} />
        </div>
      </Row>
      {data.demoMode && (
        <Row label={t("settings.regenerate")} hint={t("settings.regenerateHint")}>
          <button
            onClick={() => regen.mutate()}
            disabled={regen.isPending}
            className="btn"
          >
            <RefreshCw size={14} className={regen.isPending ? "animate-spin" : ""} /> {t("settings.regenerateBtn")}
          </button>
        </Row>
      )}
    </Chapter>
  );
}

function UpdateSection() {
  const { t, i18n } = useTranslation();
  const { info, phase, error, installing, check, install } = useUpdate();
  const { data: settings } = useSettings();
  const save = useUpdateSettings();
  const { data: ver } = useQuery({ queryKey: ["appVersion"], queryFn: () => import("@tauri-apps/api/app").then((m) => m.getVersion()), enabled: isTauri() });
  if (!isTauri()) return null;
  const size = (b: number | null) => (b ? `, ${(b / 1024 / 1024).toFixed(1)} ${t("settings.mb")}` : "");
  const date = (s: string | null) => (s ? new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", year: "numeric" }).format(new Date(s)) : "");
  let hint = t("settings.updatesHint");
  if (info && !info.available) hint = t("settings.updatesLatest", { version: info.current });
  if (info?.available) hint = t("settings.updatesAvailable", { version: info.latest, date: date(info.publishedAt) }) + size(info.size);
  if (phase === "checking") hint = t("settings.updatesChecking");
  if (phase === "installing") hint = t("settings.updatesInstalling");
  if (phase === "restarting") hint = t("settings.updatesRestarting", { version: installing });
  if (phase === "error") hint = t("settings.updatesError", { error });
  return (
    <Chapter title={t("settings.about")}>
      <Row label={`PC Stats ${ver ?? ""}`} hint={hint}>
        <div className="flex flex-wrap justify-end gap-2">
          {info?.available && (
            <button onClick={() => void api.openReleasePage(info.url)} className="btn">
              <ExternalLink size={14} /> {t("settings.updatesWhatsNew")}
            </button>
          )}
          {info?.available ? (
            <button
              onClick={() => void install()}
              disabled={phase === "installing" || phase === "restarting"}
              className="btn btn-liquid"
            >
              <Download size={15} />
              {phase === "installing" ? t("settings.updatesDownloading") : t("settings.updatesInstall", { version: info.latest })}
            </button>
          ) : (
            <button onClick={() => void check()} disabled={phase === "checking" || phase === "restarting"} className="btn">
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
    </Chapter>
  );
}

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
  if (!data) return null;

  const online = data.lastSeen > 0 && now - data.lastSeen < 2 * 60_000;
  const state = data.error ? "error" : online ? "online" : data.lastSeen > 0 || data.hasData ? "idle" : "never";
  const dot = { online: "var(--liquid)", idle: "var(--near)", never: "var(--ink-3)", error: "var(--danger)" }[state];
  const ago = data.lastSeen
    ? new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }).format(-Math.max(0, Math.round((now - data.lastSeen) / 60_000)), "minute")
    : "";
  const copy = async () => {
    await navigator.clipboard.writeText(data.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <Chapter id="extension" title={t("ext.title")}>
      <div className="wide flex items-center gap-3 text-[17px]" role="status">
        <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: dot }} />
        <span className={state === "error" ? "text-danger" : ""}>
          {state === "error" && t("ext.error", { e: data.error })}
          {state === "online" && t("ext.online", { browser: data.browser })}
          {state === "idle" && (data.lastSeen ? t("ext.idle", { ago }) : t("ext.idleNoSession"))}
          {state === "never" && t("ext.never")}
        </span>
      </div>

      <Row label={t("ext.token")} hint={t("ext.tokenHint")}>
        <div className="flex items-center gap-2">
          <code className="w-36 truncate rounded-[var(--r-field)] bg-wall px-3 py-2 font-mono text-[13px]">
            {shown ? data.token : "•".repeat(24)}
          </code>
          <button className="icon-btn" title={shown ? t("ext.hide") : t("ext.show")} onClick={() => setShown(!shown)} aria-label={shown ? t("ext.hide") : t("ext.show")}>
            {shown ? <EyeOff size={15} /> : <Eye size={15} />}
          </button>
          <button className="btn" onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t("ext.copied") : t("ext.copy")}
          </button>
        </div>
      </Row>
      <Row label={t("ext.newToken")} hint={t("ext.newTokenHint")}>
        <button className="btn" onClick={() => regen.mutate()} disabled={regen.isPending}>
          <RefreshCw size={14} /> {t("ext.newTokenBtn")}
        </button>
      </Row>

      <div className="wide">
        <div className="flex items-center justify-between gap-4">
          <div className="font-semibold">{t("ext.install")}</div>
          <button className="btn" onClick={() => void api.openExtensionFolder()}>
            <FolderOpen size={15} /> {t("ext.openFolder")}
          </button>
        </div>
        <div className="mt-3 grid gap-x-14 gap-y-3 min-[1060px]:grid-cols-2">
        <ol className="list-decimal space-y-2 pl-5 text-[14px] text-ink-2">
          <li>{t("ext.step1")}</li>
          <li>{t("ext.step2")}</li>
          <li>{t("ext.step3")}</li>
        </ol>
        <div>
          <p className="text-[14px] text-ink-2">{t("ext.firefox")}</p>
          <p className="t-note mt-3">{t("ext.privacy", { port: data.port })}</p>
        </div>
        </div>
      </div>
    </Chapter>
  );
}

export default function Settings() {
  const { t } = useTranslation();
  const ui = useUi();
  // links like /settings#extension: the chapters appear once their data is read
  const { hash } = useLocation();
  const loaded = [useSettings().data, useExtensionStatus().data].every(Boolean);
  useEffect(() => {
    if (!hash || !loaded) return;
    const id = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 60);
    return () => clearTimeout(id);
  }, [hash, loaded]);
  return (
    <div className="stack">
      <Hero title={t("nav.settings")} subtitle={t("pages.settings")} />
      <LegacySwitch />
      <Chapter title={t("settings.appearance")}>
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
        <AccentPicker />
        <Row label={t("settings.reduceTransparency")} hint={t("settings.reduceTransparencyHint")}>
          <Toggle label={t("settings.reduceTransparency")} checked={ui.reduceTransparency} onChange={ui.setReduceTransparency} />
        </Row>
        <BackgroundRows />
      </Chapter>
      <TrackingSection />
      <ExtensionSection />
      <CategoryEditor />
      <DataTools />
      <DataSection />
      <UpdateSection />
    </div>
  );
}
