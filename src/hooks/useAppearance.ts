import { useEffect, useLayoutEffect } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { useUi } from "../store/ui";
import { isTauri } from "../lib/tauri";
import i18n from "../i18n";
import { api } from "../lib/api";

/** Applies theme / language / transparency preferences to <html> and the native window. */
export function useAppearance() {
  const theme = useUi((s) => s.theme);
  const accent = useUi((s) => s.accent);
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

  useLayoutEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);

  useEffect(() => {
    document.documentElement.lang = lang;
    void i18n.changeLanguage(lang);
    // Tray menu and notifications are rendered by the Rust side.
    if (isTauri()) api.setLanguage(lang).catch(() => {});
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle("reduce-transparency", reduceTransparency);
  }, [reduceTransparency]);

  // Pause decorative animation while nobody is looking: window unfocused/hidden or
  // no input for 20 s. Moving blobs make every glass panel re-blur each frame.
  useEffect(() => {
    let idle = false;
    let timer = 0;
    const root = document.documentElement;
    const update = () => root.classList.toggle("inactive", idle || document.hidden || !document.hasFocus());
    const poke = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        idle = true;
        update();
      }, 20_000);
      if (idle) {
        idle = false;
        update();
      }
    };
    const events = ["pointermove", "pointerdown", "keydown", "wheel"] as const;
    events.forEach((e) => window.addEventListener(e, poke, { passive: true }));
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    document.addEventListener("visibilitychange", update);
    poke();
    update();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, poke));
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
}
