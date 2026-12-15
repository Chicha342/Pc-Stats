import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Database, FileJson, FileSpreadsheet, Upload, Archive, FolderOpen, RotateCcw, Trash2, AlertTriangle, Check } from "lucide-react";
import { GlassPanel } from "./GlassPanel";
import { Toggle } from "./Toggle";
import { Segmented } from "./Segmented";
import { api, type BackupInfo } from "../../lib/api";
import { rangeFor } from "../../lib/period";
import { useSettings, useUpdateSettings } from "../../hooks/useData";
import { isTauri } from "../../lib/tauri";

const btn =
  "inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-[var(--control-bg)] px-4 text-[14px] font-medium ring-1 ring-[var(--hairline)] transition-colors hover:bg-[var(--glass-bg-strong)] disabled:opacity-50";

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-t border-[var(--hairline)] py-4 first:border-t-0">
      <div className="min-w-0">
        <div className="text-[15px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[13px] text-[var(--text-2)]">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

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
    <GlassPanel className="mt-4 max-w-3xl p-5">
      <div className="mb-2 flex items-center gap-2 text-[17px] font-semibold">
        <Database size={18} className="text-[var(--accent)]" /> {t("data.title")}
      </div>
      {demo && <p className="mb-2 rounded-[12px] bg-[#ff9f0a]/14 px-3 py-2 text-[13px] text-[#a35400] dark:text-[#ffc069]">{t("data.demoNote")}</p>}

      <Row label={t("data.exportJson")} hint={t("data.exportJsonHint")}>
        <button className={btn} disabled={!!busy} onClick={() => run("json", api.exportJson, (p) => (p ? t("data.saved", { p }) : null))}>
          <FileJson size={15} /> {t("data.exportBtn")}
        </button>
      </Row>
      <Row label={t("data.exportCsv")} hint={t("data.exportCsvHint")}>
        <button className={btn} disabled={!!busy} onClick={() => run("csv", api.exportCsv, (p) => (p ? t("data.saved", { p }) : null))}>
          <FileSpreadsheet size={15} /> {t("data.exportBtn")}
        </button>
      </Row>
      <Row label={t("data.import")} hint={t("data.importHint")}>
        <button
          className={btn}
          disabled={!!busy}
          onClick={() =>
            run("import", api.importJson, (s) => {
              if (!s) return null;
              void qc.invalidateQueries();
              return t("data.imported", { s: s.sessions, w: s.siteSessions, m: s.plays, g: s.goals, k: s.skipped });
            })
          }
        >
          <Upload size={15} /> {t("data.importBtn")}
        </button>
      </Row>

      <div className="mt-2 border-t border-[var(--hairline)] pt-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <div className="text-[15px] font-medium">{t("data.backups")}</div>
            <div className="mt-0.5 text-[13px] text-[var(--text-2)]">{t("data.backupsHint")}</div>
          </div>
          {settings && <Toggle label={t("data.auto")} checked={settings.autoBackup} onChange={(v) => update.mutate({ ...settings, autoBackup: v })} />}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            className={btn}
            disabled={!!busy}
            onClick={() =>
              run("backup", () => api.backupNow(false), (p) => {
                void backups.refetch();
                return p ? t("data.saved", { p }) : null;
              })
            }
          >
            <Archive size={15} /> {t("data.backupNow")}
          </button>
          <button className={btn} disabled={!!busy} onClick={() => run("backupAs", () => api.backupNow(true), (p) => (p ? t("data.saved", { p }) : null))}>
            <Archive size={15} /> {t("data.backupAs")}
          </button>
          <button className={btn} onClick={() => void api.openBackupsFolder()}>
            <FolderOpen size={15} /> {t("data.openFolder")}
          </button>
          <button className={btn} disabled={!!busy} onClick={() => setRestoreFrom("file")}>
            <RotateCcw size={15} /> {t("data.restoreFile")}
          </button>
        </div>
        {!!backups.data?.items.length && (
          <ul className="mt-3 overflow-hidden rounded-[14px] ring-1 ring-[var(--hairline)]">
            {backups.data.items.slice(0, 8).map((b) => (
              <li key={b.path} className="flex items-center gap-3 border-t border-[var(--hairline)] bg-[var(--control-bg)] px-3 py-2 text-[13px] first:border-t-0">
                <span className="min-w-0 flex-1 truncate font-medium">{b.name}</span>
                <span className="text-[var(--text-2)]">{fmtDate(b.modifiedMs)}</span>
                <span className="w-16 text-right text-[var(--text-3)] tabular-nums">{size(b.size)}</span>
                <button className="rounded-full px-2 py-1 font-medium text-[var(--accent)] hover:bg-[var(--glass-bg-strong)]" onClick={() => setRestoreFrom(b)}>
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
              className="mt-3 overflow-hidden rounded-[14px] bg-[#ff9f0a]/12 p-3 text-[13px] ring-1 ring-[#ff9f0a]/30"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-[#ff9f0a]" />
                <div className="flex-1">
                  {t("data.restoreConfirm", { name: restoreFrom === "file" ? t("data.chosenFile") : restoreFrom.name })}
                  <div className="mt-2 flex gap-2">
                    <button
                      className="h-8 rounded-full bg-[#ff9f0a] px-3 font-semibold text-black"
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
                    <button className="h-8 rounded-full px-3 font-medium hover:bg-[var(--control-bg)]" onClick={() => setRestoreFrom(null)}>
                      {t("goals.cancel")}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-4 border-t border-[var(--hairline)] pt-4">
        <div className="text-[15px] font-medium">{t("data.delete")}</div>
        <div className="mt-0.5 text-[13px] text-[var(--text-2)]">{t("data.deleteHint")}</div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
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
                className="inline-flex h-9 items-center gap-2 rounded-full bg-[#ff3b30] px-4 text-[14px] font-semibold text-white"
                disabled={!!busy}
                onClick={() =>
                  run("wipe", () => api.deleteData(wipe === "all" ? null : rangeFor(wipe === "today" ? "today" : wipe)), (s) => {
                    setConfirmWipe(false);
                    void qc.invalidateQueries();
                    return t("data.deleted", { s: s.sessions, w: s.siteSessions, m: s.plays });
                  })
                }
              >
                <Trash2 size={15} /> {t("data.deleteGo")}
              </button>
              <button className="h-9 rounded-full px-3 text-[14px] font-medium hover:bg-[var(--control-bg)]" onClick={() => setConfirmWipe(false)}>
                {t("goals.cancel")}
              </button>
            </>
          ) : (
            <button className={btn + " text-[#d70015] dark:text-[#ff6961]"} onClick={() => setConfirmWipe(true)}>
              <Trash2 size={15} /> {t("data.deleteBtn")}
            </button>
          )}
        </div>
        {confirmWipe && <p className="mt-2 text-[13px] text-[#d70015] dark:text-[#ff6961]">{t(wipe === "all" ? "data.confirmAll" : "data.confirmRange")}</p>}
      </div>

      <div aria-live="polite">
        {msg && (
          <p className={`mt-4 flex items-start gap-2 rounded-[12px] px-3 py-2 text-[13px] break-all ${msg.ok ? "bg-[#34c759]/12" : "bg-[#ff3b30]/12 text-[#d70015] dark:text-[#ff6961]"}`}>
            {msg.ok ? <Check size={15} className="mt-0.5 shrink-0 text-[#34c759]" /> : <AlertTriangle size={15} className="mt-0.5 shrink-0" />}
            {msg.text}
          </p>
        )}
      </div>
    </GlassPanel>
  );
}
