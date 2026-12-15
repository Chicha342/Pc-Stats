import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2, RotateCcw } from "lucide-react";
import { Chapter } from "./SettingsParts";
import { useCategories } from "../hooks/useData";
import { api, type Category, type CategoryPatch } from "../lib/api";
import { BUILTIN } from "../hooks/useCategoryNames";

const SWATCHES = ["#5b6cff", "#22b8cf", "#1fbf7a", "#ff7a45", "#ff4d94", "#a855f7", "#ffb020", "#8a93a6", "#e5484d", "#0ea5e9"];
const WEIGHTS = [-2, -1, 0, 1, 2];

function Weight({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  const { t } = useTranslation();
  return (
    <div role="radiogroup" aria-label={label} className="flex">
      {WEIGHTS.map((w) => (
        <button
          key={w}
          role="radio"
          aria-checked={value === w}
          title={t(`cats.weight.${w}`)}
          onClick={() => onChange(w)}
          className={`t-num h-8 w-9 rounded-[10px] text-[15px] transition-colors ${
            value === w ? (w > 0 ? "bg-liquid text-on-liquid" : w < 0 ? "bg-over text-ground" : "bg-ink text-ground") : "text-ink-2 hover:bg-etch-soft hover:text-ink"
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
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1">
      <label className="relative h-7 w-7 shrink-0 cursor-pointer rounded-full ring-1 ring-etch ring-inset focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-liquid-ink" style={{ background: color }} title={t("cats.color")}>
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
        className="field min-w-28 flex-1 !bg-transparent !px-2 font-semibold placeholder:!text-ink [&:not(:focus)]:!shadow-none hover:!bg-wall"
      />
      <span className="t-note">{t("cats.items", { count: c.items })}</span>
      <Weight value={c.productivity} onChange={(w) => void save({ productivity: w })} label={t("cats.weightLabel")} />
      {!custom && c.name && (
        <button
          className="icon-btn"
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
            className="btn btn-danger"
            onClick={async () => {
              await api.deleteCategory(c.id);
              onSaved();
            }}
          >
            {t("cats.confirmDelete")}
          </button>
        ) : (
          <button
            className="icon-btn"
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
    <Chapter title={t("cats.title")} note={t("cats.hint")}>
      <ul className="wide grid gap-x-14 gap-y-1.5 min-[1060px]:grid-cols-2">
        {data.map((c) => (
          <CategoryRow key={`${c.id}-${c.name}`} c={c} onSaved={refresh} />
        ))}
      </ul>
      <div className="wide flex items-center gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void add()}
          maxLength={40}
          placeholder={t("cats.newPlaceholder")}
          aria-label={t("cats.newPlaceholder")}
          className="field flex-1"
        />
        <button
          onClick={() => void add()}
          disabled={!name.trim()}
          className="btn"
        >
          <Plus size={15} /> {t("cats.add")}
        </button>
      </div>
      {error && <p role="alert" className="wide text-[14px] text-danger">{error}</p>}
    </Chapter>
  );
}
