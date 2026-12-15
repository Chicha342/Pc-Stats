import { useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Check, Copy, FolderOpen } from "lucide-react";
import { useApps, useExtensionStatus, useGames, useMusic, useSettings, useSites, useUpdateSettings } from "../hooks/useData";
import { api } from "../lib/api";
import { rangeFor } from "../lib/period";
import { Guide, PeriodEmpty, type Step } from "./EmptyState";

/** Read only while a screen is empty: these components are mounted just then. */
const year = () => rangeFor("year");

/** Tracking needs nothing but time: the same steps on Overview, Apps, Reports and Calendar. */
export function TrackingGuide({ see }: { see: string[] }) {
  const { t } = useTranslation();
  const { data: s } = useSettings();
  const steps: Step[] = [
    {
      title: t("empty.track.runTitle"),
      text: t("empty.track.run"),
      action: (
        <Link to="/settings#tracking" className="btn">
          {t("empty.track.autostart")}
        </Link>
      ),
    },
    { title: t("empty.track.workTitle"), text: s?.afkKeepsTime ? t("empty.track.workAll") : t("empty.track.work", { n: Math.round((s?.afkThresholdSecs ?? 180) / 60) }) },
    { title: t("empty.track.backTitle"), text: t("empty.track.back") },
  ];
  return <Guide steps={steps} see={see} foot={t("empty.track.privacy")} />;
}

export function AppsEmpty() {
  const { t } = useTranslation();
  const { data } = useApps(year());
  return (
    <PeriodEmpty
      art="apps"
      title={t("empty.apps.title")}
      text={t("empty.apps.text")}
      year={data}
      facts={[{ label: t("nav.apps"), value: data?.apps.length }, { label: t("empty.most"), value: data?.apps[0]?.name ?? "—" }]}
      guide={<TrackingGuide see={[t("empty.apps.see1"), t("empty.apps.see2"), t("empty.apps.see3")]} />}
    />
  );
}

export function GamesEmpty() {
  const { t } = useTranslation();
  const { data } = useGames(year());
  return (
    <PeriodEmpty
      art="games"
      title={t("games.emptyTitle")}
      text={t("empty.games.text")}
      year={data}
      facts={[{ label: t("nav.games"), value: data?.games.length }, { label: t("empty.most"), value: data?.games[0]?.name ?? "—" }]}
      guide={
        <Guide
          steps={[
            { title: t("empty.games.playTitle"), text: t("empty.games.play") },
            { title: t("empty.games.fullTitle"), text: t("empty.games.full") },
            {
              title: t("empty.games.markTitle"),
              text: t("empty.games.mark"),
              action: (
                <Link to="/apps" className="btn">
                  {t("empty.games.openApps")}
                </Link>
              ),
            },
          ]}
          see={[t("empty.games.see1"), t("empty.games.see2"), t("empty.games.see3")]}
        />
      }
    />
  );
}

export function SitesEmpty() {
  const { t } = useTranslation();
  const { data } = useSites(year());
  const { data: ext } = useExtensionStatus();
  const [copied, setCopied] = useState(false);
  const connected = !!ext && (ext.lastSeen > 0 || ext.hasData);
  const copy = async () => {
    await navigator.clipboard.writeText(ext!.token);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <PeriodEmpty
      art="sites"
      title={t("sites.emptyTitle")}
      text={ext?.error ? t("ext.error", { e: ext.error }) : connected ? t("empty.sites.waiting") : t("sites.emptyHint")}
      actions={
        <Link to="/settings#extension" className="btn btn-liquid">
          {t("sites.connect")}
        </Link>
      }
      year={data}
      facts={[{ label: t("nav.sites"), value: data?.sites.length }, { label: t("empty.most"), value: data?.sites[0]?.domain ?? "—" }]}
      guide={
        <Guide
          steps={[
            {
              title: t("empty.sites.installTitle"),
              text: t("empty.sites.install"),
              done: connected,
              action: !connected && (
                <button className="btn" onClick={() => void api.openExtensionFolder()}>
                  <FolderOpen size={15} /> {t("ext.openFolder")}
                </button>
              ),
            },
            {
              title: t("empty.sites.tokenTitle"),
              text: t("empty.sites.token"),
              done: connected,
              action: !connected && ext && (
                <button className="btn" onClick={() => void copy()}>
                  {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? t("ext.copied") : t("empty.sites.copy")}
                </button>
              ),
            },
            { title: t("empty.sites.openTitle"), text: t("empty.sites.open") },
          ]}
          see={[t("empty.sites.see1"), t("empty.sites.see2"), t("empty.sites.see3")]}
          foot={t("sites.privacy")}
        />
      }
    />
  );
}

export function MusicEmpty() {
  const { t } = useTranslation();
  const { data } = useMusic(year());
  const { data: s } = useSettings();
  const update = useUpdateSettings();
  const off = !!s && !s.trackMusic;
  return (
    <PeriodEmpty
      art="music"
      title={t("music.emptyTitle")}
      text={off ? t("music.disabled") : t("empty.music.text")}
      actions={
        off && (
          <button className="btn btn-liquid" onClick={() => update.mutate({ ...s, trackMusic: true })}>
            {t("empty.music.enable")}
          </button>
        )
      }
      year={data}
      facts={[{ label: t("music.plays"), value: data?.plays }, { label: t("music.artists"), value: data?.artistCount }, { label: t("empty.most"), value: data?.artists[0]?.name ?? "—" }]}
      guide={
        <Guide
          ghost="covers"
          steps={[
            { title: t("empty.music.onTitle"), text: t(off ? "empty.music.off" : "empty.music.on"), done: !off },
            {
              title: t("empty.music.playTitle"),
              text: t(s?.musicBrowsers === false ? "empty.music.playNoBrowsers" : "empty.music.play"),
              action: s?.musicBrowsers === false && (
                <Link to="/settings#tracking" className="btn">
                  {t("settings.musicBrowsers")}
                </Link>
              ),
            },
            { title: t("empty.music.waitTitle"), text: t("empty.music.wait") },
          ]}
          see={[t("empty.music.see1"), t("empty.music.see2"), t("empty.music.see3")]}
          foot={t("music.privacy")}
        />
      }
    />
  );
}
