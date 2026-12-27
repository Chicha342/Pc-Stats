import { Minus, Square, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "../../lib/tauri";
import { isMac } from "../../lib/platform";

const btn =
  "grid h-9 w-11 place-items-center rounded-lg text-[var(--text-2)] transition-colors hover:bg-[var(--control-bg)] hover:text-[var(--text-1)]";

/** Frameless window title bar: drag region + Windows-style caption buttons. */
export function TitleBar() {
  const { t } = useTranslation();
  if (!isTauri()) return null;
  // macOS: only the drag region, the system draws the buttons over its left end.
  if (isMac) return <div data-tauri-drag-region className="h-10 shrink-0" />;
  const win = getCurrentWindow();
  return (
    <div data-tauri-drag-region className="flex h-10 shrink-0 items-center justify-end gap-0.5 px-2">
      <button className={btn} aria-label={t("window.minimize")} title={t("window.minimize")} onClick={() => win.minimize()}>
        <Minus size={16} strokeWidth={1.8} />
      </button>
      <button className={btn} aria-label={t("window.maximize")} title={t("window.maximize")} onClick={() => win.toggleMaximize()}>
        <Square size={13} strokeWidth={1.8} />
      </button>
      <button
        className={`${btn} hover:!bg-[#e81123] hover:!text-white`}
        aria-label={t("window.close")}
        title={t("window.close")}
        onClick={() => win.close()}
      >
        <X size={17} strokeWidth={1.8} />
      </button>
    </div>
  );
}
