import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import ru from "./locales/ru.json";
import uk from "./locales/uk.json";
import en from "./locales/en.json";

const stored = (() => {
  try {
    return JSON.parse(localStorage.getItem("pcstats-ui") ?? "{}")?.state?.lang;
  } catch {
    return undefined;
  }
})();

void i18n.use(initReactI18next).init({
  resources: { ru: { translation: ru }, uk: { translation: uk }, en: { translation: en } },
  lng: stored ?? "ru",
  fallbackLng: "ru",
  interpolation: { escapeValue: false },
  // Re-render when category names are added at runtime.
  react: { bindI18nStore: "added" },
});

export default i18n;
