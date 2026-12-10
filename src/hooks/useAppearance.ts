import { useEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useUi } from "../store/ui";
import { isTauri } from "../lib/tauri";
import i18n from "../i18n";
import { api } from "../lib/api";

/** Applies theme / language / transparency preferences to <html> and the native window. */
export function useAppearance() {
  const theme = useUi((s) => s.theme);
  const lang = useUi((s) => s.lang);
  const reduceTransparency = useUi((s) => s.reduceTransparency);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("tauri", isTauri());
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "auto" && mq.matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    if (isTauri()) {
      // Native frame + Mica follow the window theme; null = follow system.
      getCurrentWindow()
        .setTheme(theme === "auto" ? null : theme)
        .catch(() => {});
    }
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    void i18n.changeLanguage(lang);
    // Tray menu and notifications are rendered by the Rust side.
    if (isTauri()) api.setLanguage(lang).catch(() => {});
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-transparency", reduceTransparency);
  }, [reduceTransparency]);
}
