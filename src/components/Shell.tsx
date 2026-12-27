import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { Minus, Square, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Link } from "react-router-dom";
import { Logo } from "./Logo";
import { useSettings } from "../hooks/useData";
import { isTauri } from "../lib/tauri";
import { isMac } from "../lib/platform";

/** Places in the top bar filled by the current screen. */
export interface Slots {
  title: HTMLElement | null;
  controls: HTMLElement | null;
}
const SlotContext = createContext<Slots>({ title: null, controls: null });
export const SlotProvider = SlotContext.Provider;

/** What the screen is; stays visible while its content scrolls. */
export function ScreenTitle({ children }: { children: React.ReactNode }) {
  const { title } = useContext(SlotContext);
  return title ? createPortal(children, title) : null;
}

/** Controls of the whole screen (period, year, "Add"), always at the same place. */
export function ScreenControls({ children }: { children: React.ReactNode }) {
  const { controls } = useContext(SlotContext);
  return controls ? createPortal(children, controls) : null;
}

const caption = "grid h-9 w-11 place-items-center text-ink-2 transition-colors hover:bg-etch-soft hover:text-ink";

function CaptionButtons() {
  const { t } = useTranslation();
  const win = getCurrentWindow();
  return (
    <div className="flex shrink-0 self-start">
      <button className={caption} aria-label={t("window.minimize")} title={t("window.minimize")} onClick={() => win.minimize()}>
        <Minus size={16} strokeWidth={1.5} />
      </button>
      <button className={caption} aria-label={t("window.maximize")} title={t("window.maximize")} onClick={() => win.toggleMaximize()}>
        <Square size={13} strokeWidth={1.5} />
      </button>
      <button className={`${caption} hover:!bg-[#c42b1c] hover:!text-white`} aria-label={t("window.close")} title={t("window.close")} onClick={() => win.close()}>
        <X size={17} strokeWidth={1.5} />
      </button>
    </div>
  );
}

/** Top bar: where you are on the left, for which period on the right, then the Windows buttons (macOS has its own, on the left). */
export function TopBar({ onTitle, onControls }: { onTitle: (el: HTMLElement | null) => void; onControls: (el: HTMLElement | null) => void }) {
  const { t } = useTranslation();
  const demo = useSettings().data?.demoMode;
  return (
    <div data-tauri-drag-region className="top-bar relative z-20 flex h-[60px] shrink-0 items-center gap-4">
      <span className="pointer-events-none -mr-1" title={t("app.name")}>
        <Logo />
      </span>
      <div data-tauri-drag-region ref={onTitle} className="flex min-w-0 flex-1 items-baseline gap-3" />
      {demo && (
        <Link to="/settings" title={t("settings.demoActive")} className="shrink-0 rounded-[7px] px-2 py-0.5 text-[12px] font-semibold text-near ring-1 ring-current ring-inset">
          {t("settings.demoBadge")}
        </Link>
      )}
      <div ref={onControls} className="top-controls flex shrink-0 items-center gap-1.5" />
      {isTauri() && !isMac && <CaptionButtons />}
    </div>
  );
}
