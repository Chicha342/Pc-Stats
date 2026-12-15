import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, Globe, Monitor, Pencil, Plus, Target, Trash2, X } from "lucide-react";
import { AppIcon } from "../components/AppIcon";
import { ScreenControls } from "../components/Shell";
import { GoalBar, goalColor } from "../components/GoalBar";
import { EmptyState, Guide } from "../components/EmptyState";
import { Hero } from "../components/Page";
import { ProductivityGauge } from "../components/ProductivityGauge";
import { Dur } from "../components/Reading";
import { Segmented } from "../components/Segmented";
import { Toggle } from "../components/Toggle";
import { useRise } from "../components/Chart";
import { useDeleteGoal, useGoals, useGoalTargets, useProductivity, useSaveGoal } from "../hooks/useData";
import type { GoalInput, GoalScope, GoalStatus, GoalTarget } from "../lib/api";
import { formatDuration } from "../lib/format";
import { dayKey, parseDay, rangeFor } from "../lib/period";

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

function TargetIcon({ g, size = 40 }: { g: Pick<GoalStatus, "scope" | "targetId" | "targetName" | "targetColor" | "targetHasIcon">; size?: number }) {
  if (g.scope === "app" && g.targetId != null) return <AppIcon id={g.targetId} name={g.targetName ?? "?"} color={g.targetColor} hasIcon={g.targetHasIcon} size={size} />;
  const Icon = g.scope === "site" ? Globe : g.scope === "total" ? Monitor : Target;
  return (
    <span className="grid shrink-0 place-items-center rounded-[11px] text-ink" style={{ width: size, height: size, background: `color-mix(in srgb, ${g.targetColor ?? "var(--liquid)"} 32%, var(--ground))` }}>
      <Icon size={size * 0.5} strokeWidth={1.9} />
    </span>
  );
}

const HISTORY: Record<GoalStatus["history"][number]["state"], string> = {
  met: "var(--liquid)",
  missed: "var(--over)",
  today: "transparent",
  off: "var(--wall)",
  before: "transparent",
};

function GoalItem({ g, onEdit }: { g: GoalStatus; onEdit: () => void }) {
  const { t, i18n } = useTranslation();
  const { name, days } = useGoalText();
  const save = useSaveGoal();
  const del = useDeleteGoal();
  const [confirm, setConfirm] = useState(false);
  const target = g.minutes * 60_000;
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
  const color = goalColor(g);
  const fmtDay = (k: string) => new Intl.DateTimeFormat(i18n.language, { weekday: "short", day: "numeric", month: "short" }).format(parseDay(k));
  const input: GoalInput = { kind: g.kind, scope: g.scope, targetId: g.targetId, minutes: g.minutes, weekdays: g.weekdays, notify: g.notify, enabled: g.enabled };

  return (
    <motion.li layout="position" exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="plate">
      <div className="flex items-start gap-3.5">
        <TargetIcon g={g} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2.5">
            <h3 className="truncate text-[17px] font-semibold">{name(g)}</h3>
            <span className="shrink-0 text-[14px] text-ink-2">{t(`goals.kind.${g.kind}`)}</span>
          </div>
          <div className="t-note">
            {t(g.kind === "limit" ? "goals.atMost" : "goals.atLeast", { v: formatDuration(target) })}, {days(g.weekdays)}
          </div>
        </div>
        <div className="flex items-center">
          <button
            onClick={() => save.mutate({ id: g.id, goal: { ...input, notify: !g.notify } })}
            aria-label={t(g.notify ? "goals.notifyOff" : "goals.notifyOn")}
            title={t(g.notify ? "goals.notifyOff" : "goals.notifyOn")}
            className="icon-btn"
          >
            {g.notify ? <Bell size={17} strokeWidth={1.9} /> : <BellOff size={17} strokeWidth={1.9} />}
          </button>
          <button onClick={onEdit} aria-label={t("goals.edit")} title={t("goals.edit")} className="icon-btn">
            <Pencil size={17} strokeWidth={1.9} />
          </button>
          {confirm ? (
            <button onClick={() => del.mutate(g.id)} className="btn btn-danger">
              {t("goals.confirmDelete")}
            </button>
          ) : (
            <button onClick={() => setConfirm(true)} onBlur={() => setTimeout(() => setConfirm(false), 200)} aria-label={t("goals.delete")} title={t("goals.delete")} className="icon-btn">
              <Trash2 size={17} strokeWidth={1.9} />
            </button>
          )}
          <span className="ml-2">
            <Toggle label={t("goals.enabled")} checked={g.enabled} onChange={(v) => save.mutate({ id: g.id, goal: { ...input, enabled: v } })} />
          </span>
        </div>
      </div>

      <div className={g.enabled ? "" : "opacity-55"}>
        <div className="mt-4 flex items-baseline justify-between gap-3">
          <div className="t-num text-[28px] leading-none font-semibold tracking-[-0.02em]">
            <Dur ms={g.todayMs} /> <span className="text-[17px] font-normal text-ink-2">/ {formatDuration(target)}</span>
          </div>
          <div
            className="text-right text-[14px] font-semibold"
            style={{ color: g.enabled && g.activeToday ? (color === "var(--liquid)" ? "var(--liquid-ink)" : color) : "var(--ink-2)" }}
          >
            {status}
          </div>
        </div>
        <div className="mt-3" role="progressbar" aria-label={name(g)} aria-valuenow={Math.round(Math.min(1, g.todayMs / target) * 100)} aria-valuemin={0} aria-valuemax={100}>
          <GoalBar g={g} />
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px] text-ink-2">
          <span className={g.streak > 0 ? "font-semibold text-ink" : ""}>{t("goals.streak", { count: g.streak })}</span>
          <span>{t("goals.best", { count: g.bestStreak })}</span>
          {g.trackedDays > 0 && <span>{t("goals.kept", { a: g.keptDays, b: g.trackedDays })}</span>}
          <div className="basis-full">
            <div className="t-note mb-1.5">{t("goals.last14")}</div>
            <div className="flex gap-1" role="group" aria-label={t("goals.last14")}>
            {g.history.map((h) => (
              <span
                key={h.day}
                title={`${fmtDay(h.day)} — ${h.state === "before" ? "—" : formatDuration(h.ms)}`}
                className={`relative h-5 flex-1 overflow-hidden rounded-[4px] ${h.state === "today" ? "ring-[1.5px] ring-liquid-ink ring-inset" : h.state === "before" ? "ring-1 ring-etch-soft ring-inset" : ""}`}
                style={h.state === "missed" ? { boxShadow: "inset 0 0 0 1.5px var(--over)" } : { background: HISTORY[h.state] }}
              >
                {/* a missed day differs by shape too, not by colour alone */}
                {h.state === "missed" && <span className="absolute inset-x-0 bottom-0 h-1/2 bg-over" />}
              </span>
            ))}
            </div>
          </div>
        </div>
      </div>
    </motion.li>
  );
}

const PRESETS = [15, 30, 60, 90, 120, 180, 240, 360];

const choice = (on: boolean) => `rounded-[var(--r-field)] text-[14px] font-semibold transition-colors ${on ? "bg-liquid text-on-liquid" : "bg-wall text-ink-2 hover:bg-etch-soft hover:text-ink"}`;

function Group({ label, value, children }: { label: string; value?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between text-[14px] text-ink-2">
        <span>{label}</span>
        {value}
      </div>
      {children}
    </div>
  );
}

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
    <motion.div
      className="fixed inset-0 z-50 grid place-items-center bg-[var(--scrim)] p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label={t(id ? "goals.editTitle" : "goals.newTitle")}
        className="glass sheet flex max-h-[calc(100vh-3rem)] w-full max-w-xl flex-col p-7"
        initial={{ y: 24 }}
        animate={{ y: 0 }}
        exit={{ y: 12 }}
        transition={{ type: "spring", stiffness: 420, damping: 36 }}
        onKeyDown={(e) => e.key === "Escape" && onClose()}
      >
        <div className="mb-5 flex shrink-0 items-center justify-between">
          <h2 className="t-value">{t(id ? "goals.editTitle" : "goals.newTitle")}</h2>
          <button onClick={onClose} aria-label={t("wrapped.close")} title={t("wrapped.close")} className="icon-btn -mr-2">
            <X size={19} />
          </button>
        </div>

        {/* Only the form scrolls; title and buttons stay visible on small windows. */}
        <div className="scroll-area -mx-7 flex min-h-0 flex-1 flex-col gap-6 px-7 pb-1">
          <div>
            <Segmented<GoalInput["kind"]>
              label={t("goals.type")}
              value={g.kind}
              onChange={(kind) => set({ kind })}
              options={[
                { value: "limit", label: t("goals.kind.limit") },
                { value: "goal", label: t("goals.kind.goal") },
              ]}
            />
            <p className="t-note mt-2">{t(g.kind === "limit" ? "goals.limitHint" : "goals.goalHint")}</p>
          </div>

          <Group label={t("goals.what")}>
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
                {g.scope !== "category" && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("goals.search")} aria-label={t("goals.search")} className="field mb-2 w-full" />}
                <div className="scroll-area flex max-h-44 flex-wrap gap-1.5 p-0.5">
                  {shown.map((x) => {
                    const sel = g.targetId === x.id;
                    return (
                      <button key={x.id} onClick={() => set({ targetId: x.id })} aria-pressed={sel} className={`inline-flex h-9 items-center gap-2 px-3 ${choice(sel)}`}>
                        {g.scope === "app" ? (
                          <AppIcon id={x.id} name={x.name} color={x.color} hasIcon={x.hasIcon} size={20} />
                        ) : (
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: x.color ?? "var(--ink-3)" }} />
                        )}
                        <span className="max-w-48 truncate">{g.scope === "category" ? t(`categories.${x.key}`) : x.name}</span>
                      </button>
                    );
                  })}
                  {targets && shown.length === 0 && <p className="max-w-[60ch] py-2 text-[14px] text-ink-2">{t(list.length ? "empty.goals.noMatch" : "empty.goals.noTargets")}</p>}
                </div>
              </div>
            )}
          </Group>

          <Group
            label={t("goals.perDay")}
            value={
              <span className="t-value text-ink">
                <Dur ms={g.minutes * 60_000} />
              </span>
            }
          >
            <div className="flex flex-wrap items-center gap-2 text-[14px] text-ink-2">
              <input
                type="number"
                min={0}
                max={24}
                value={hours}
                aria-label={t("goals.hours")}
                onChange={(e) => set({ minutes: Math.min(1440, Math.max(0, Number(e.target.value) || 0) * 60 + mins) })}
                className="field t-num w-20"
              />
              {t("units.h")}
              <input
                type="number"
                min={0}
                max={59}
                step={5}
                value={mins}
                aria-label={t("goals.minutes")}
                onChange={(e) => set({ minutes: Math.min(1440, hours * 60 + Math.min(59, Math.max(0, Number(e.target.value) || 0))) })}
                className="field t-num w-20"
              />
              {t("units.m")}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {PRESETS.map((m) => (
                <button key={m} onClick={() => set({ minutes: m })} className={`t-num h-8 px-2.5 ${choice(g.minutes === m)}`}>
                  {formatDuration(m * 60_000)}
                </button>
              ))}
            </div>
          </Group>

          <Group label={t("goals.days")}>
            <div className="flex flex-wrap items-center gap-1.5">
              {names.map((n, i) => {
                const on = (g.weekdays & (1 << i)) !== 0;
                return (
                  <button key={i} aria-pressed={on} onClick={() => set({ weekdays: g.weekdays ^ (1 << i) })} className={`h-9 w-11 ${choice(on)}`}>
                    {n}
                  </button>
                );
              })}
            </div>
            <div className="mt-2.5 flex gap-5">
              {[
                [ALL_DAYS, "goals.everyDay"],
                [WORKDAYS, "goals.workdays"],
                [WEEKEND, "goals.weekend"],
              ].map(([m, k]) => (
                <button key={k} onClick={() => set({ weekdays: m as number })} className="link text-[14px]">
                  {t(k as string)}
                </button>
              ))}
            </div>
          </Group>

          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="font-semibold">{t("goals.notify")}</div>
              <div className="t-note">{t(g.kind === "limit" ? "goals.notifyLimitHint" : "goals.notifyGoalHint")}</div>
            </div>
            <Toggle label={t("goals.notify")} checked={g.notify} onChange={(notify) => set({ notify })} />
          </div>
        </div>

        {save.error && (
          <p role="alert" className="mt-3 shrink-0 text-[14px] text-danger">
            {String(save.error)}
          </p>
        )}
        <div className="mt-6 flex shrink-0 justify-end gap-2">
          <button onClick={onClose} className="btn btn-bare">
            {t("goals.cancel")}
          </button>
          <button disabled={!valid || save.isPending} onClick={() => save.mutate({ id, goal: g }, { onSuccess: onClose })} className="btn btn-liquid">
            {t("goals.save")}
          </button>
        </div>
      </motion.div>
    </motion.div>,
    document.body,
  );
}

const NEW: GoalInput = { kind: "limit", scope: "category", targetId: null, minutes: 60, weekdays: ALL_DAYS, notify: true, enabled: true };

/** Ready-made goals: each opens the editor already filled in, nothing is saved by the click. */
const EXAMPLES: { kind: GoalInput["kind"]; category?: string; minutes: number; weekdays: number }[] = [
  { kind: "limit", category: "games", minutes: 90, weekdays: WORKDAYS },
  { kind: "limit", category: "social", minutes: 60, weekdays: ALL_DAYS },
  { kind: "goal", category: "work", minutes: 240, weekdays: WORKDAYS },
  { kind: "limit", minutes: 480, weekdays: ALL_DAYS },
];

function GoalsEmpty({ onPick }: { onPick: (g: GoalInput) => void }) {
  const { t } = useTranslation();
  const { days } = useGoalText();
  const { data: targets } = useGoalTargets(true);
  const ready = EXAMPLES.flatMap((e) => {
    const target = e.category ? targets?.categories.find((c) => c.key === e.category) : undefined;
    if (e.category && !target) return [];
    const g: GoalInput = { ...NEW, kind: e.kind, scope: e.category ? "category" : "total", targetId: target?.id ?? null, minutes: e.minutes, weekdays: e.weekdays };
    return [{ g, color: target?.color ?? "var(--liquid)", name: t(e.category ? `categories.${e.category}` : "goals.scope.total") }];
  });
  return (
    <EmptyState
      art="goals"
      title={t("empty.goals.title")}
      text={t("empty.goals.text")}
      actions={
        <button onClick={() => onPick(NEW)} className="btn btn-liquid">
          <Plus size={17} strokeWidth={2.2} /> {t("goals.add")}
        </button>
      }
    >
      <div className="border-b border-etch-soft p-[26px]">
        <h3 className="t-section">{t("empty.goals.examples")}</h3>
        <ul className="mt-3 grid gap-x-12 min-[760px]:grid-cols-2">
          {ready.map(({ g, color, name }) => (
            <li key={`${g.kind}${name}`}>
              <button onClick={() => onPick(g)} className="-mx-3 flex w-[calc(100%+1.5rem)] items-center gap-3.5 rounded-[14px] px-3 py-3 text-left transition-colors hover:bg-wall">
                <span aria-hidden className="h-9 w-1.5 shrink-0 rounded-[3px]" style={{ background: color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{name}</span>
                  <span className="t-note block">
                    {t(`goals.kind.${g.kind}`)}, {days(g.weekdays)}
                  </span>
                </span>
                <span className="t-num shrink-0 text-[19px]">{formatDuration(g.minutes * 60_000)}</span>
                <Plus size={17} strokeWidth={2} className="shrink-0 text-ink-3" />
              </button>
            </li>
          ))}
        </ul>
      </div>
      <Guide
        title={t("empty.goals.how")}
        ghost="goals"
        steps={[
          { title: t("empty.goals.kindTitle"), text: t("empty.goals.kind") },
          { title: t("empty.goals.whatTitle"), text: t("empty.goals.what") },
          { title: t("empty.goals.timeTitle"), text: t("empty.goals.time") },
        ]}
        see={[t("empty.goals.see1"), t("empty.goals.see2"), t("empty.goals.see3")]}
      />
    </EmptyState>
  );
}

export default function Goals() {
  const { t } = useTranslation();
  const rise = useRise();
  const { data: goals } = useGoals();
  const todayKey = dayKey(new Date());
  const week = useMemo(() => rangeFor("week"), [todayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: prod } = useProductivity(week);
  const [editing, setEditing] = useState<{ id?: number; g: GoalInput } | null>(null);

  const active = goals?.filter((g) => g.enabled && g.activeToday) ?? [];
  const keptToday = active.filter((g) => (g.kind === "goal" ? g.reachedToday : g.todayMs <= g.minutes * 60_000)).length;
  const sum = (f: (g: GoalStatus) => number) => goals?.reduce((s, g) => s + f(g), 0) ?? 0;
  const kept = sum((g) => g.keptDays);
  const tracked = sum((g) => g.trackedDays);
  const bestEver = Math.max(0, ...(goals?.map((g) => g.bestStreak) ?? []));
  const bestStreak = Math.max(0, ...(goals?.map((g) => g.streak) ?? []));

  return (
    <div className="stack">
      <ScreenControls>
        <button onClick={() => setEditing({ g: NEW })} className="btn">
          <Plus size={17} strokeWidth={2.2} /> {t("goals.add")}
        </button>
      </ScreenControls>

      <Hero
        title={t("nav.goals")}
        subtitle={t("pages.goals")}
        art={goals?.length === 0 ? undefined : "goals"}
        label={t("goals.today")}
        reading={
          <>
            {keptToday}
            <span className="text-ink-3"> / {active.length}</span>
          </>
        }
        note={<span>{t("goals.todayHint")}</span>}
        facts={[
          { label: t("goals.bestNow"), value: bestStreak, hint: t("goals.daysInRow", { count: bestStreak }) },
          { label: t("goals.bestEver"), value: bestEver, hint: t("goals.bestEverHint") },
          { label: t("goals.keptDays"), value: kept, hint: t("goals.keptOf", { n: tracked }) },
        ]}
      />

      {goals && goals.length === 0 ? (
        <GoalsEmpty onPick={(g) => setEditing({ g })} />
      ) : (
        <ul className={`grid grid-cols-1 gap-[var(--section-gap)] min-[1000px]:grid-cols-2 min-[1000px]:[&>li:last-child:nth-child(odd)]:col-span-2 ${rise}`}>
          <AnimatePresence initial={false}>
            {goals?.map((g) => (
              <GoalItem
                key={g.id}
                g={g}
                onEdit={() => setEditing({ id: g.id, g: { kind: g.kind, scope: g.scope, targetId: g.targetId, minutes: g.minutes, weekdays: g.weekdays, notify: g.notify, enabled: g.enabled } })}
              />
            ))}
          </AnimatePresence>
        </ul>
      )}

      <ProductivityGauge data={prod} />

      <AnimatePresence>{editing && <Editor key={editing.id ?? "new"} id={editing.id} initial={editing.g} onClose={() => setEditing(null)} />}</AnimatePresence>
    </div>
  );
}
