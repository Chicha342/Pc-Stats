import { useEffect } from "react";
import i18n from "../i18n";
import ru from "../locales/ru.json";
import uk from "../locales/uk.json";
import en from "../locales/en.json";
import { useCategories } from "./useData";

export const BUILTIN: Record<string, Record<string, string>> = { ru: ru.categories, uk: uk.categories, en: en.categories };

/**
 * User-defined category names (renamed built-ins and custom categories) go into
 * the i18n store, so every `t("categories.<key>")` shows them.
 */
export function useCategoryNames() {
  const { data } = useCategories();
  useEffect(() => {
    if (!data) return;
    for (const lng of Object.keys(BUILTIN)) {
      for (const c of data) {
        const name = c.name ?? BUILTIN[lng][c.key] ?? c.key;
        if (i18n.getResource(lng, "translation", `categories.${c.key}`) !== name) {
          i18n.addResource(lng, "translation", `categories.${c.key}`, name);
        }
      }
    }
  }, [data]);
}
