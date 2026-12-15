import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Check } from "lucide-react";
import { Chapter, Row } from "./SettingsParts";
import { Toggle } from "./Toggle";
import { Segmented } from "./Segmented";
import { api, type BackupInfo } from "../lib/api";
import { rangeFor } from "../lib/period";
import { useSettings, useUpdateSettings } from "../hooks/useData";
import { isTauri } from "../lib/tauri";

type Msg = { ok: boolean; text: string } | null;
type Wipe = "today" | "week" | "month" | "all";

function size(n: number) {
  return n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function DataTools() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const { data: settings } = useSettings();
  const update = useUpdateSettings();
  const backups = useQuery({ queryKey: ["backups"], queryFn: api.backups, enabled: isTauri() });
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [wipe, setWipe] = useState<Wipe>("today");
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [restoreFrom, setRestoreFrom] = useState<BackupInfo | "file" | null>(null);

  const run = async <T,>(key: string, f: () => Promise<T>, done: (r: T) => string | null) => {
    setBusy(key);
    setMsg(null);
    try {
      const r = await f();
      const text = done(r);
      if (text) setMsg({ ok: true, text });
    } catch (e) {
      setMsg({ ok: false, text: t("data.error", { e: String(e) }) });
    } finally {
      setBusy(null);
    }
  };
  const fmtDate = (ms: number) => new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }).format(ms);
  const demo = settings?.demoMode;

  return (
    <Chapter title={t("data.title")}>
      {demo && <p className="wide text-[14px] text-near">{t("data.demoNote")}</p>}

      <Row label={t("data.exportJson")} hint={t("data.exportJsonHint")}>
        <button className="btn" disabled={!!busy} onClick={() => run("json", api.exportJson, (p) => (p ? t("data.saved", { p }) : null))}>
          {t("data.exportBtn")}
        </button>
      </Row>
      <Row label={t("data.exportCsv")} hint={t("data.exportCsvHint")}>
        <button className="btn" disabled={!!busy} onClick={() => run("csv", api.exportCsv, (p) => (p ? t("data.saved", { p }) : null))}>
          {t("data.exportBtn")}
        </button>
      </Row>
      <Row label={t("data.import")} hint={t("data.importHint")}>
        <button
          className="btn"
          disabled={!!busy}
          onClick={() =>
            run("import", api.importJson, (s) => {
              if (!s) return null;
              void qc.invalidateQueries();
              return t("data.imported", { s: s.sessions, w: s.siteSessions, m: s.plays, g: s.goals, k: s.skipped });
            })
          }
        >
          {t("data.importBtn")}
        </button>
      </Row>

      <Row label={t("data.backups")} hint={t("data.backupsHint")}>
          {settings && <Toggle label={t("data.auto")} checked={settings.autoBackup} onChange={(v) => update.mutate({ ...settings, autoBackup: v })} />}
      </Row>
      <div className="wide">
        <div className="flex flex-wrap gap-2">
          <button
            className="btn"
            disabled={!!busy}
            onClick={() =>
              run("backup", () => api.backupNow(false), (p) => {
                void backups.refetch();
                return p ? t("data.saved", { p }) : null;
              })
            }
          >
            {t("data.backupNow")}
          </button>
          <button className="btn" disabled={!!busy} onClick={() => run("backupAs", () => api.backupNow(true), (p) => (p ? t("data.saved", { p }) : null))}>
            {t("data.backupAs")}
          </button>
          <button className="btn" onClick={() => void api.openBackupsFolder()}>
            {t("data.openFolder")}
          </button>
          <button className="btn" disabled={!!busy} onClick={() => setRestoreFrom("file")}>
            {t("data.restoreFile")}
          </button>
        </div>
        {!!backups.data?.items.length && (
          <ul className="mt-4 grid gap-x-14 min-[1060px]:grid-cols-2">
            {backups.data.items.slice(0, 8).map((b) => (
              <li key={b.path} className="flex items-center gap-4 py-1.5 text-[14px]">
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                <span className="text-ink-2">{fmtDate(b.modifiedMs)}</span>
                <span className="t-num w-16 text-right text-ink-3">{size(b.size)}</span>
                <button className="link" onClick={() => setRestoreFrom(b)}>
                  {t("data.restore")}
                </button>
              </li>
            ))}
          </ul>
        )}
        <AnimatePresence>
          {restoreFrom && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden text-[14px]"
            >
              <div className="mt-4 flex items-start gap-3 rounded-[20px] bg-wall p-4">
                <AlertTriangle size={18} className="mt-0.5 shrink-0 text-near" />
                <div className="flex-1">
                  {t("data.restoreConfirm", { name: restoreFrom === "file" ? t("data.chosenFile") : restoreFrom.name })}
                  <div className="mt-3 flex gap-2">
                    <button
                      className="btn btn-liquid"
                      disabled={!!busy}
                      onClick={() =>
                        run("restore", () => api.restoreBackup(restoreFrom === "file" ? null : restoreFrom.path), (ok) => {
                          if (!ok) setRestoreFrom(null);
                          return ok ? t("data.restarting") : null;
                        })
                      }
                    >
                      {t("data.restoreGo")}
                    </button>
                    <button className="btn btn-bare" onClick={() => setRestoreFrom(null)}>
                      {t("goals.cancel")}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="wide">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_16rem]">
          <div className="font-semibold">{t("data.delete")}</div>
          <div className="t-note mt-0.5">{t("data.deleteHint")}</div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Segmented<Wipe>
            label={t("data.delete")}
            value={wipe}
            onChange={(v) => {
              setWipe(v);
              setConfirmWipe(false);
            }}
            options={(["today", "week", "month", "all"] as const).map((v) => ({ value: v, label: t(`data.wipe.${v}`) }))}
          />
          {confirmWipe ? (
            <>
              <button
                className="btn btn-danger"
                disabled={!!busy}
                onClick={() =>
                  run("wipe", () => api.deleteData(wipe === "all" ? null : rangeFor(wipe === "today" ? "today" : wipe)), (s) => {
                    setConfirmWipe(false);
                    void qc.invalidateQueries();
                    return t("data.deleted", { s: s.sessions, w: s.siteSessions, m: s.plays });
                  })
                }
              >
                {t("data.deleteGo")}
              </button>
              <button className="btn btn-bare" onClick={() => setConfirmWipe(false)}>
                {t("goals.cancel")}
              </button>
            </>
          ) : (
            <button className="btn !text-danger" onClick={() => setConfirmWipe(true)}>
              {t("data.deleteBtn")}
            </button>
          )}
        </div>
        </div>
        {confirmWipe && <p className="mt-3 text-[14px] text-danger">{t(wipe === "all" ? "data.confirmAll" : "data.confirmRange")}</p>}
      </div>

      <div aria-live="polite" className="wide empty:hidden">
        {msg && (
          <p className={`flex items-start gap-2 text-[14px] break-all ${msg.ok ? "" : "text-danger"}`}>
            {msg.ok ? <Check size={15} className="mt-0.5 shrink-0 text-liquid-ink" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
            {msg.text}
          </p>
        )}
      </div>
    </Chapter>
  );
}
