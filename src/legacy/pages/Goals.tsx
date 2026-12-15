import { useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Flame, Trophy, Pencil, Trash2, Monitor, Globe, Target, ShieldAlert, Bell, BellOff, X, Check } from "lucide-react";
import { PageHeader } from "../components/PageHeader";
import { GlassPanel } from "../components/GlassPanel";
import { Segmented } from "../components/Segmented";
import { Toggle } from "../components/Toggle";
import { AppIcon } from "../components/AppIcon";
import { ProductivityCard } from "../components/ProductivityCard";
import { useDeleteGoal, useGoals, useGoalTargets, useProductivity, useSaveGoal } from "../../hooks/useData";
import type { GoalInput, GoalScope, GoalStatus, GoalTarget } from "../../lib/api";
import { formatDuration } from "../../lib/format";
import { dayKey, parseDay, rangeFor } from "../../lib/period";
import { isTauri } from "../../lib/tauri";

const ALL_DAYS = 127;
const WORKDAYS = 0b0011111;
const WEEKEND = 0b1100000;

function weekdayNames(lang: string) {
  return Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(lang, { weekday: "short" }).format(new Date(2024, 0, 1 + i)));
}

function useGoalText() {
  const { t, i18n } = useTranslation();
  const name = (g: Pick<GoalStatus, "scope" | "targetName" | "targetKey">) =>
    g.scope === "total" ? t("goals.scope.total") : g.scope === "category" ? (g.targetName && g.targetName !== g.targetKey ? g.targetName : t(`categories.${g.targetKey ?? "other"}`)) : (g.targetName ?? "?");
  const days = (mask: number) => {
    if (mask === ALL_DAYS) return t("goals.everyDay");
    if (mask === WORKDAYS) return t("goals.workdays");
    if (mask === WEEKEND) return t("goals.weekend");
    const n = weekdayNames(i18n.language);
    return n.filter((_, i) => mask & (1 << i)).join(", ");
  };
  return { name, days };
}

function progressColor(g: GoalStatus) {
  const p = g.todayMs / (g.minutes * 60_000);
  if (g.kind === "goal") return p >= 1 ? "#1fbf7a" : "var(--accent)";
  return p > 1 ? "#ff4d6d" : p >= 0.8 ? "#ff9f0a" : "#1fbf7a";
}

function TargetIcon({ g, size = 40 }: { g: Pick<GoalStatus, "scope" | "targetId" | "targetName" | "targetColor" | "targetHasIcon"> & { kind?: string }; size?: number }) {
  if (g.scope === "app" && g.targetId != null)
    return <AppIcon id={g.targetId} name={g.targetName ?? "?"} color={g.targetColor} hasIcon={g.targetHasIcon} size={size} />;
  const Icon = g.scope === "site" ? Globe : g.scope === "total" ? Monitor : Target;
  return (
    <div className="grid shrink-0 place-items-center rounded-[12px] text-white" style={{ width: size, height: size, background: g.targetColor ?? "linear-gradient(135deg,#6a5cff,#d35bf5)" }}>
      <Icon size={size * 0.48} />
    </div>
  );
}

/** One day of a goal: kept, missed, still running or not counted. */
function DaySquare({ h, className }: { h: GoalStatus["history"][number]; className: string }) {
  const { i18n } = useTranslation();
  const day = new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "short" }).format(parseDay(h.day));
  return (
    <span
      title={`${day} — ${h.state === "before" ? "—" : formatDuration(h.ms)}`}
      className={className}
      style={{
        background:
          h.state === "met" ? "#1fbf7a" : h.state === "missed" ? "#ff4d6d" : h.state === "today" ? "color-mix(in oklab, var(--accent) 45%, transparent)" : "var(--control-bg)",
        opacity: h.state === "before" ? 0.4 : 1,
        outline: h.state === "today" ? "1.5px solid var(--accent)" : undefined,
      }}
    />
  );
}

function GoalCard({ g, onEdit }: { g: GoalStatus; onEdit: () => void }) {
  const { t } = useTranslation();
  const { name, days } = useGoalText();
  const save = useSaveGoal();
  const del = useDeleteGoal();
  const [confirm, setConfirm] = useState(false);
  const target = g.minutes * 60_000;
  const pct = Math.min(1, g.todayMs / target);
  const color = progressColor(g);
  const left = target - g.todayMs;
  const status = !g.enabled
    ? t("goals.disabled")
    : !g.activeToday
      ? t("goals.restDay")
      : g.kind === "limit"
        ? left >= 0
          ? t("goals.leftLimit", { v: formatDuration(left) })
          : t("goals.over", { v: formatDuration(-left) })
        : left > 0
          ? t("goals.leftGoal", { v: formatDuration(left) })
          : t("goals.done");
  const input: GoalInput = { kind: g.kind, scope: g.scope, targetId: g.targetId, minutes: g.minutes, weekdays: g.weekdays, notify: g.notify, enabled: g.enabled };

  return (
    <motion.div layout initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }}>
      <GlassPanel className={`p-5 ${g.enabled ? "" : "opacity-60"}`}>
        <div className="flex items-start gap-3">
          <TargetIcon g={g} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase ${
                  g.kind === "limit" ? "bg-[#ff4d6d]/14 text-[#c81e45] dark:text-[#ff8aa0]" : "bg-[#1fbf7a]/14 text-[#0c7a4c] dark:text-[#6ee7b0]"
                }`}
              >
                {g.kind === "limit" ? <ShieldAlert size={11} /> : <Target size={11} />} {t(`goals.kind.${g.kind}`)}
              </span>
              <span className="truncate text-[16px] font-semibold">{name(g)}</span>
            </div>
            <div className="mt-0.5 text-[13px] text-[var(--text-2)]">
              {t(g.kind === "limit" ? "goals.atMost" : "goals.atLeast", { v: formatDuration(target) })} · {days(g.weekdays)}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => save.mutate({ id: g.id, goal: { ...input, notify: !g.notify } })}
              aria-label={t(g.notify ? "goals.notifyOff" : "goals.notifyOn")}
              title={t(g.notify ? "goals.notifyOff" : "goals.notifyOn")}
              className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-2)] hover:bg-[var(--control-bg)]"
            >
              {g.notify ? <Bell size={16} /> : <BellOff size={16} />}
            </button>
            <button onClick={onEdit} aria-label={t("goals.edit")} title={t("goals.edit")} className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-2)] hover:bg-[var(--control-bg)]">
              <Pencil size={16} />
            </button>
            {confirm ? (
              <button onClick={() => del.mutate(g.id)} className="h-8 rounded-full bg-[#ff4d6d] px-3 text-[13px] font-semibold text-white">
                {t("goals.confirmDelete")}
              </button>
            ) : (
              <button onClick={() => setConfirm(true)} onBlur={() => setTimeout(() => setConfirm(false), 200)} aria-label={t("goals.delete")} title={t("goals.delete")} className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-2)] hover:bg-[var(--control-bg)]">
                <Trash2 size={16} />
              </button>
            )}
            <Toggle label={t("goals.enabled")} checked={g.enabled} onChange={(v) => save.mutate({ id: g.id, goal: { ...input, enabled: v } })} />
          </div>
        </div>

        <div className="mt-4 flex items-baseline justify-between gap-3">
          <div className="text-[22px] font-bold tracking-[-0.02em] tabular-nums">
            {formatDuration(g.todayMs)} <span className="text-[14px] font-medium text-[var(--text-3)]">/ {formatDuration(target)}</span>
          </div>
          <div className="text-[13px] font-medium" style={{ color: g.enabled && g.activeToday ? color : "var(--text-2)" }}>
            {status}
          </div>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--control-bg)]" role="progressbar" aria-valuenow={Math.round(pct * 100)} aria-valuemin={0} aria-valuemax={100}>
          <motion.div className="h-full rounded-full" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ type: "spring", stiffness: 120, damping: 22 }} />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2">
          <div className="flex items-center gap-1.5 text-[14px] font-semibold">
            <Flame size={16} className={g.streak > 0 ? "text-[#ff7a45]" : "text-[var(--text-3)]"} />
            {t("goals.streak", { count: g.streak })}
          </div>
          <div className="flex items-center gap-1.5 text-[13px] text-[var(--text-2)]">
            <Trophy size={14} /> {t("goals.best", { count: g.bestStreak })}
          </div>
          {g.trackedDays > 0 && <div className="text-[13px] text-[var(--text-2)]">{t("goals.kept", { a: g.keptDays, b: g.trackedDays })}</div>}
          <div className="ml-auto flex gap-1" aria-label={t("goals.last14")}>
            {g.history.map((h) => (
              <DaySquare key={h.day} h={h} className="h-4 w-4 rounded-[5px]" />
            ))}
          </div>
        </div>
      </GlassPanel>
    </motion.div>
  );
}

const PRESETS = [15, 30, 60, 90, 120, 180, 240, 360];

function Editor({ initial, id, onClose }: { initial: GoalInput; id?: number; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [g, setG] = useState<GoalInput>(initial);
  const [q, setQ] = useState("");
  const { data: targets } = useGoalTargets(true);
  const save = useSaveGoal();
  const names = weekdayNames(i18n.language);
  const list: GoalTarget[] = g.scope === "category" ? (targets?.categories ?? []) : g.scope === "app" ? (targets?.apps ?? []) : g.scope === "site" ? (targets?.sites ?? []) : [];
  const shown = list.filter((x) => (g.scope === "category" ? t(`categories.${x.key}`) : x.name).toLowerCase().includes(q.toLowerCase())).slice(0, 60);
  const valid = g.minutes >= 1 && g.minutes <= 1440 && g.weekdays > 0 && (g.scope === "total" || g.targetId != null);
  const set = (p: Partial<GoalInput>) => setG((x) => ({ ...x, ...p }));
  const hours = Math.floor(g.minutes / 60);
  const mins = g.minutes % 60;

  return createPortal(
    <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/35 p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={t(id ? "goals.editTitle" : "goals.newTitle")}
        className="glass glass-strong flex max-h-[calc(100vh-3rem)] w-full max-w-xl flex-col p-6"
        initial={{ opacity: 0, y: 18, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98 }}
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <div className="mb-4 flex shrink-0 items-center justify-between">
          <div className="text-[20px] font-bold tracking-[-0.02em]">{t(id ? "goals.editTitle" : "goals.newTitle")}</div>
          <button onClick={onClose} aria-label={t("wrapped.close")} className="grid h-8 w-8 place-items-center rounded-full hover:bg-[var(--control-bg)]">
            <X size={18} />
          </button>
        </div>

        {/* Only the form scrolls; title and buttons stay visible on small windows. */}
        <div className="scroll-area -mx-6 min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-1">
          <Segmented<GoalInput["kind"]>
            label={t("goals.type")}
            value={g.kind}
            onChange={(kind) => set({ kind })}
            options={[
              { value: "limit", label: t("goals.kind.limit") },
              { value: "goal", label: t("goals.kind.goal") },
            ]}
          />
          <p className="-mt-2 text-[13px] text-[var(--text-2)]">{t(g.kind === "limit" ? "goals.limitHint" : "goals.goalHint")}</p>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-[var(--text-2)]">{t("goals.what")}</div>
            <Segmented<GoalScope>
              label={t("goals.what")}
              value={g.scope}
              onChange={(scope) => {
                set({ scope, targetId: null });
                setQ("");
              }}
              options={(["total", "category", "app", "site"] as const).map((s) => ({ value: s, label: t(`goals.scope.${s}`) }))}
            />
            {g.scope !== "total" && (
              <div className="mt-3">
                {g.scope !== "category" && (
                  <input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t("goals.search")}
                    className="mb-2 h-9 w-full rounded-[10px] bg-[var(--control-bg)] px-3 text-[14px] ring-1 ring-[var(--hairline)] outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                )}
                <div className="scroll-area flex max-h-44 flex-wrap gap-2 overflow-y-auto p-0.5">
                  {shown.map((x) => {
                    const sel = g.targetId === x.id;
                    return (
                      <button
                        key={x.id}
                        onClick={() => set({ targetId: x.id })}
                        aria-pressed={sel}
                        className={`inline-flex h-9 items-center gap-2 rounded-full px-3 text-[14px] ring-1 transition-colors ${
                          sel ? "bg-[var(--accent)] text-white ring-transparent" : "bg-[var(--control-bg)] ring-[var(--hairline)] hover:bg-[var(--glass-bg-strong)]"
                        }`}
                      >
                        {g.scope === "app" ? (
                          <AppIcon id={x.id} name={x.name} color={x.color} hasIcon={x.hasIcon} size={20} />
                        ) : (
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color ?? "var(--text-3)" }} />
                        )}
                        <span className="max-w-48 truncate">{g.scope === "category" ? t(`categories.${x.key}`) : x.name}</span>
                      </button>
                    );
                  })}
                  {targets && shown.length === 0 && <div className="py-2 text-[13px] text-[var(--text-3)]">{t("goals.nothing")}</div>}
                </div>
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-[13px] font-semibold text-[var(--text-2)]">{t("goals.perDay")}</span>
              <span className="text-[17px] font-bold tabular-nums">{formatDuration(g.minutes * 60_000)}</span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={24}
                value={hours}
                aria-label={t("goals.hours")}
                onChange={(e) => set({ minutes: Math.min(1440, Math.max(0, Number(e.target.value) || 0) * 60 + mins) })}
                className="h-9 w-20 rounded-[10px] bg-[var(--control-bg)] px-3 text-[14px] tabular-nums ring-1 ring-[var(--hairline)] outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              <span className="text-[13px] text-[var(--text-2)]">{t("units.h")}</span>
              <input
                type="number"
                min={0}
                max={59}
                step={5}
                value={mins}
                aria-label={t("goals.minutes")}
                onChange={(e) => set({ minutes: Math.min(1440, hours * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0))) })}
                className="h-9 w-20 rounded-[10px] bg-[var(--control-bg)] px-3 text-[14px] tabular-nums ring-1 ring-[var(--hairline)] outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              <span className="text-[13px] text-[var(--text-2)]">{t("units.m")}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PRESETS.map((m) => (
                <button
                  key={m}
                  onClick={() => set({ minutes: m })}
                  className={`h-7 rounded-full px-2.5 text-[12px] font-medium ring-1 ${g.minutes === m ? "bg-[var(--accent)] text-white ring-transparent" : "bg-[var(--control-bg)] ring-[var(--hairline)]"}`}
                >
                  {formatDuration(m * 60_000)}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-[var(--text-2)]">{t("goals.days")}</div>
            <div className="flex flex-wrap items-center gap-1.5">
              {names.map((n, i) => {
                const on = (g.weekdays & (1 << i)) !== 0;
                return (
                  <button
                    key={i}
                    aria-pressed={on}
                    onClick={() => set({ weekdays: g.weekdays ^ (1 << i) })}
                    className={`h-9 w-11 rounded-[10px] text-[13px] font-semibold capitalize ring-1 ${on ? "bg-[var(--accent)] text-white ring-transparent" : "bg-[var(--control-bg)] text-[var(--text-2)] ring-[var(--hairline)]"}`}
                  >
                    {n}
                  </button>
                );
              })}
              <span className="mx-1 h-5 w-px bg-[var(--hairline)]" />
              {[
                [ALL_DAYS, "goals.everyDay"],
                [WORKDAYS, "goals.workdays"],
                [WEEKEND, "goals.weekend"],
              ].map(([m, k]) => (
                <button key={k} onClick={() => set({ weekdays: m as number })} className="h-7 rounded-full px-2.5 text-[12px] font-medium text-[var(--accent)] hover:bg-[var(--control-bg)]">
                  {t(k as string)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-[15px] font-medium">{t("goals.notify")}</div>
              <div className="text-[13px] text-[var(--text-2)]">{t(g.kind === "limit" ? "goals.notifyLimitHint" : "goals.notifyGoalHint")}</div>
            </div>
            <Toggle label={t("goals.notify")} checked={g.notify} onChange={(notify) => set({ notify })} />
          </div>
        </div>

        {save.error && <p className="mt-3 shrink-0 text-[13px] text-[#ff4d6d]">{String(save.error)}</p>}
        <div className="mt-6 flex shrink-0 justify-end gap-2">
          <button onClick={onClose} className="h-10 rounded-full px-5 text-[15px] font-medium hover:bg-[var(--control-bg)]">
            {t("goals.cancel")}
          </button>
          <button
            disabled={!valid || save.isPending}
            onClick={() => save.mutate({ id, goal: g }, { onSuccess: onClose })}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-[15px] font-semibold text-white shadow-md disabled:opacity-40"
          >
            <Check size={16} /> {t("goals.save")}
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

/** A number on the left, what it is made of on the right. */
function Summary({ label, value, hint, children }: { label: string; value: ReactNode; hint: string; children: ReactNode }) {
  return (
    <GlassPanel className="flex items-center gap-6 p-5">
      <div className="w-[38%] max-w-56 shrink-0">
        <div className="text-[13px] font-medium text-[var(--text-2)]">{label}</div>
        <div className="mt-2 text-[34px] leading-none font-bold tracking-[-0.03em] tabular-nums">{value}</div>
        <div className="mt-2 text-[13px] text-[var(--text-2)]">{hint}</div>
      </div>
      <div className="min-w-0 flex-1 border-l border-[var(--hairline)] pl-6">{children}</div>
    </GlassPanel>
  );
}

/** Today's progress of every active goal. */
function TodayBars({ goals }: { goals: GoalStatus[] }) {
  const { name } = useGoalText();
  return (
    <ul className={`grid gap-x-5 gap-y-3 ${goals.length > 2 ? "grid-cols-2 [&>li:last-child:nth-child(odd)]:col-span-2" : "grid-cols-1"}`}>
      {goals.map((g) => {
        const target = g.minutes * 60_000;
        return (
          <li key={g.id} className="min-w-0">
            <div className="flex items-baseline justify-between gap-2 text-[13px]">
              <span className="truncate font-medium">{name(g)}</span>
              <span className="shrink-0 text-[12px] text-[var(--text-2)] tabular-nums">{Math.round((g.todayMs / target) * 100)}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-[var(--control-bg)]">
              <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.min(1, g.todayMs / target) * 100}%`, background: progressColor(g) }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** The last 14 days of one goal, large. */
function LastDays({ g }: { g: GoalStatus | undefined }) {
  const { t } = useTranslation();
  const { name } = useGoalText();
  if (!g) return null;
  return (
    <>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="truncate font-medium">{name(g)}</span>
        <span className="shrink-0 text-[12px] text-[var(--text-2)]">{t("goals.best", { count: g.bestStreak })}</span>
      </div>
      <div className="mt-2 flex gap-1" aria-label={t("goals.last14")}>
        {g.history.map((h) => (
          <DaySquare key={h.day} h={h} className="h-7 min-w-0 flex-1 rounded-[6px]" />
        ))}
      </div>
      <div className="mt-1.5 text-[12px] text-[var(--text-3)]">{t("goals.last14")}</div>
    </>
  );
}

const NEW: GoalInput = { kind: "limit", scope: "category", targetId: null, minutes: 60, weekdays: ALL_DAYS, notify: true, enabled: true };

export default function Goals() {
  const { t } = useTranslation();
  const { data: goals } = useGoals();
  const todayKey = dayKey(new Date());
  const week = useMemo(() => rangeFor("week"), [todayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: prod } = useProductivity(week);
  const [editing, setEditing] = useState<{ id?: number; g: GoalInput } | null>(null);

  const active = goals?.filter((g) => g.enabled && g.activeToday) ?? [];
  const keptToday = active.filter((g) => (g.kind === "goal" ? g.reachedToday : g.todayMs <= g.minutes * 60_000)).length;
  const bestStreak = Math.max(0, ...(goals?.map((g) => g.streak) ?? []));
  // whose days to show next to the streak: the goal that holds it, an enabled one when there is none
  const leader = goals?.find((g) => g.streak > 0 && g.streak === bestStreak) ?? active[0] ?? goals?.[0];

  return (
    <>
      <PageHeader
        title={t("nav.goals")}
        subtitle={t("pages.goals")}
        right={
          <button onClick={() => setEditing({ g: NEW })} className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[14px] font-semibold text-white shadow-md">
            <Plus size={16} /> {t("goals.add")}
          </button>
        }
      />
      {!isTauri() && <p className="mb-4 text-[14px] text-[var(--text-2)]">{t("overview.browserOnly")}</p>}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-5">
        {!!goals?.length && (
          <div className="grid auto-rows-fr grid-cols-1 gap-4 xl:col-span-3">
            <Summary
              label={t("goals.today")}
              value={
                <>
                  {keptToday}
                  <span className="text-[20px] text-[var(--text-3)]"> / {active.length}</span>
                </>
              }
              hint={t("goals.todayHint")}
            >
              {active.length > 0 ? <TodayBars goals={active} /> : <p className="text-[14px] text-[var(--text-2)]">{t("goals.restDay")}</p>}
            </Summary>
            <Summary
              label={t("goals.bestNow")}
              value={
                <span className="flex items-center gap-2">
                  <Flame size={28} className={bestStreak > 0 ? "text-[#ff7a45]" : "text-[var(--text-3)]"} /> {bestStreak}
                </span>
              }
              hint={t("goals.daysInRow", { count: bestStreak })}
            >
              <LastDays g={leader} />
            </Summary>
          </div>
        )}
        <ProductivityCard data={prod} className={goals?.length ? "xl:col-span-2" : "xl:col-span-5"} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2 xl:[&>*:last-child:nth-child(odd)]:col-span-2">
        <AnimatePresence initial={false}>
          {goals?.map((g) => (
            <GoalCard
              key={g.id}
              g={g}
              onEdit={() => setEditing({ id: g.id, g: { kind: g.kind, scope: g.scope, targetId: g.targetId, minutes: g.minutes, weekdays: g.weekdays, notify: g.notify, enabled: g.enabled } })}
            />
          ))}
        </AnimatePresence>
      </div>
      {goals && goals.length === 0 && (
        <GlassPanel className="mt-4 flex flex-col items-center gap-3 p-10 text-center">
          <Target size={36} className="text-[var(--accent)]" />
          <div className="text-[18px] font-semibold">{t("goals.emptyTitle")}</div>
          <p className="max-w-md text-[14px] text-[var(--text-2)]">{t("goals.emptyText")}</p>
          <button onClick={() => setEditing({ g: NEW })} className="mt-1 inline-flex h-10 items-center gap-2 rounded-full bg-[var(--accent)] px-5 text-[15px] font-semibold text-white">
            <Plus size={16} /> {t("goals.add")}
          </button>
        </GlassPanel>
      )}

      <AnimatePresence>{editing && <Editor key={editing.id ?? "new"} id={editing.id} initial={editing.g} onClose={() => setEditing(null)} />}</AnimatePresence>
    </>
  );
}
