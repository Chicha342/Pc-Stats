import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Tags, Plus, Trash2, RotateCcw } from "lucide-react";
import { GlassPanel } from "./GlassPanel";
import { useCategories } from "../../hooks/useData";
import { api, type Category, type CategoryPatch } from "../../lib/api";
import { BUILTIN } from "../../hooks/useCategoryNames";

const SWATCHES = ["#5b6cff", "#22b8cf", "#1fbf7a", "#ff7a45", "#ff4d94", "#a855f7", "#ffb020", "#8a93a6", "#e5484d", "#0ea5e9"];
const WEIGHTS = [-2, -1, 0, 1, 2];

function Weight({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-full bg-[var(--control-bg)] p-0.5 ring-1 ring-[var(--hairline)]">
      {WEIGHTS.map((w) => (
        <button
          key={w}
          role="radio"
          aria-checked={value === w}
          title={t(`cats.weight.${w}`)}
          onClick={() => onChange(w)}
          className={`h-7 w-8 rounded-full text-[12px] font-semibold tabular-nums transition-colors ${
            value === w ? (w > 0 ? "bg-[#1fbf7a] text-white" : w < 0 ? "bg-[#ff4d6d] text-white" : "bg-[var(--glass-bg-strong)]") : "text-[var(--text-2)]"
          }`}
        >
          {w > 0 ? `+${w}` : w}
        </button>
      ))}
    </div>
  );
}

function CategoryRow({ c, onSaved }: { c: Category; onSaved: () => void }) {
  const { t, i18n } = useTranslation();
  const custom = c.key.startsWith("custom-");
  const [name, setName] = useState(c.name ?? "");
  const [color, setColor] = useState(c.color);
  const [confirm, setConfirm] = useState(false);
  const builtinName = custom ? "" : (BUILTIN[i18n.language]?.[c.key] ?? c.key);
  const save = async (p: Partial<CategoryPatch>) => {
    await api.updateCategory(c.id, { name: c.name, color: c.color, productivity: c.productivity, ...p });
    onSaved();
  };
  // The colour picker fires on every drag step: save once it settles.
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    if (color === c.color) return;
    const id = setTimeout(() => void saveRef.current({ color }), 400);
    return () => clearTimeout(id);
  }, [color, c.color]);
  return (
    <li className="flex flex-wrap items-center gap-3 border-t border-[var(--hairline)] py-3 first:border-t-0">
      <label className="relative h-7 w-7 shrink-0 cursor-pointer rounded-full ring-2 ring-white/40" style={{ background: color }} title={t("cats.color")}>
        <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={t("cats.color")} />
      </label>
      <input
        value={name}
        placeholder={builtinName}
        maxLength={40}
        aria-label={t("cats.name")}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== (c.name ?? "") && void save({ name: name.trim() || null })}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="h-9 min-w-40 flex-1 rounded-[10px] bg-transparent px-2 text-[15px] font-medium outline-none hover:bg-[var(--control-bg)] focus:bg-[var(--control-bg)] focus:ring-2 focus:ring-[var(--accent)]"
      />
      <span className="text-[12px] text-[var(--text-3)] tabular-nums">{t("cats.items", { count: c.items })}</span>
      <Weight value={c.productivity} onChange={(w) => void save({ productivity: w })} label={t("cats.weightLabel")} />
      {!custom && c.name && (
        <button
          className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-2)] hover:bg-[var(--control-bg)]"
          title={t("cats.resetName")}
          aria-label={t("cats.resetName")}
          onClick={() => {
            setName("");
            void save({ name: null });
          }}
        >
          <RotateCcw size={15} />
        </button>
      )}
      {custom &&
        (confirm ? (
          <button
            className="h-8 rounded-full bg-[#ff3b30] px-3 text-[13px] font-semibold text-white"
            onClick={async () => {
              await api.deleteCategory(c.id);
              onSaved();
            }}
          >
            {t("cats.confirmDelete")}
          </button>
        ) : (
          <button
            className="grid h-8 w-8 place-items-center rounded-full text-[var(--text-2)] hover:bg-[var(--control-bg)]"
            title={t("goals.delete")}
            aria-label={t("goals.delete")}
            onClick={() => setConfirm(true)}
            onBlur={() => setTimeout(() => setConfirm(false), 200)}
          >
            <Trash2 size={15} />
          </button>
        ))}
    </li>
  );
}

export function CategoryEditor() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data } = useCategories();
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const refresh = () => void qc.invalidateQueries();
  const add = async () => {
    if (!name.trim()) return;
    try {
      await api.createCategory({ name: name.trim(), color: SWATCHES[(data?.length ?? 0) % SWATCHES.length], productivity: 0 });
      setName("");
      setError(null);
      refresh();
    } catch (e) {
      setError(String(e));
    }
  };
  if (!data) return null;
  return (
    <GlassPanel className="mt-4 max-w-3xl p-5">
      <div className="mb-1 flex items-center gap-2 text-[17px] font-semibold">
        <Tags size={18} className="text-[var(--accent)]" /> {t("cats.title")}
      </div>
      <p className="mb-2 text-[13px] text-[var(--text-2)]">{t("cats.hint")}</p>
      <ul>
        {data.map((c) => (
          <CategoryRow key={`${c.id}-${c.name}`} c={c} onSaved={refresh} />
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-2 border-t border-[var(--hairline)] pt-4">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void add()}
          maxLength={40}
          placeholder={t("cats.newPlaceholder")}
          className="h-9 flex-1 rounded-[10px] bg-[var(--control-bg)] px-3 text-[14px] ring-1 ring-[var(--hairline)] outline-none focus:ring-2 focus:ring-[var(--accent)]"
        />
        <button
          onClick={() => void add()}
          disabled={!name.trim()}
          className="inline-flex h-9 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-[14px] font-semibold text-white disabled:opacity-40"
        >
          <Plus size={15} /> {t("cats.add")}
        </button>
      </div>
      {error && <p className="mt-2 text-[13px] text-[#ff3b30]">{error}</p>}
    </GlassPanel>
  );
}
