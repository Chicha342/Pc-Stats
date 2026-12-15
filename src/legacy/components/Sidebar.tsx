import { Link, NavLink } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  LayoutDashboard,
  AppWindow,
  Gamepad2,
  Globe,
  Music2,
  ChartNoAxesColumn,
  CalendarDays,
  Target,
  Settings,
  Activity,
  FlaskConical,
  Download,
  LoaderCircle,
  type LucideIcon,
} from "lucide-react";
import { GlassPanel } from "./GlassPanel";
import { useSettings } from "../../hooks/useData";
import { startUpdateWatch, useUpdate } from "../../store/update";

export const NAV: { to: string; key: string; icon: LucideIcon }[] = [
  { to: "/", key: "overview", icon: LayoutDashboard },
  { to: "/apps", key: "apps", icon: AppWindow },
  { to: "/games", key: "games", icon: Gamepad2 },
  { to: "/sites", key: "sites", icon: Globe },
  { to: "/music", key: "music", icon: Music2 },
  { to: "/reports", key: "reports", icon: ChartNoAxesColumn },
  { to: "/calendar", key: "calendar", icon: CalendarDays },
  { to: "/goals", key: "goals", icon: Target },
];

function Item({ to, label, Icon }: { to: string; label: string; Icon: LucideIcon }) {
  return (
    <NavLink to={to} end={to === "/"} title={label} className="group relative block outline-none">
      {({ isActive }) => (
        <div
          className={`relative flex h-11 items-center gap-3 rounded-[16px] px-3 transition-colors ${
            isActive ? "text-[var(--text-1)]" : "text-[var(--text-2)] hover:text-[var(--text-1)]"
          } group-focus-visible:ring-2 group-focus-visible:ring-[var(--accent)]`}
        >
          {isActive && (
            <motion.span
              layoutId="nav-pill"
              className="absolute inset-0 rounded-[16px] bg-[var(--glass-bg-strong)] shadow-[0_2px_10px_-2px_rgba(0,0,0,0.15)] ring-1 ring-[var(--hairline)]"
              transition={{ type: "spring", stiffness: 420, damping: 34 }}
            />
          )}
          <Icon size={20} strokeWidth={isActive ? 2.2 : 1.8} className="relative shrink-0" />
          <span className="relative hidden truncate text-[15px] font-medium tracking-[-0.01em] lg:block">
            {label}
          </span>
        </div>
      )}
    </NavLink>
  );
}

/** Shown above Settings when GitHub has a newer version; one click updates and restarts. */
function UpdateButton() {
  const { t } = useTranslation();
  const { info, phase, installing, error, install } = useUpdate();
  useEffect(startUpdateWatch, []);
  const busy = phase === "installing" || phase === "restarting";
  const show = !!info?.available || busy;
  const version = installing ?? info?.latest ?? "";
  const sub =
    phase === "installing" ? t("sidebar.updating") : phase === "restarting" ? t("sidebar.restarting") : phase === "error" ? t("sidebar.updateFailed") : t("sidebar.updateTo", { version });
  return (
    <AnimatePresence>
      {show && (
        <motion.button
          key="update"
          onClick={() => void install()}
          disabled={busy}
          title={phase === "error" && error ? error : `${t("sidebar.update")} ${t("sidebar.updateTo", { version })}`}
          aria-label={`${t("sidebar.update")} ${t("sidebar.updateTo", { version })}`}
          initial={{ opacity: 0, y: 8, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.96 }}
          whileHover={busy ? undefined : { y: -2 }}
          whileTap={busy ? undefined : { scale: 0.97 }}
          transition={{ type: "spring", stiffness: 380, damping: 28 }}
          className="update-btn relative mb-2 flex h-11 w-full items-center justify-center overflow-hidden rounded-[16px] bg-gradient-to-br from-[#6d6bff] via-[#8b5cf6] to-[#c255f5] text-white shadow-[0_8px_24px_-8px_#8b5cf6,inset_0_1px_0_rgba(255,255,255,0.35)] outline-none focus-visible:ring-2 focus-visible:ring-white/70 disabled:cursor-default lg:h-14 lg:justify-start lg:gap-3 lg:px-2.5"
        >
          <span aria-hidden className="update-shine pointer-events-none absolute inset-0" />
          <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-white/20 ring-1 ring-white/30">
            {busy ? <LoaderCircle size={17} strokeWidth={2.4} className="animate-spin" /> : <Download size={17} strokeWidth={2.4} />}
          </span>
          <span className="relative hidden min-w-0 text-left leading-tight lg:block">
            <span className="block text-[15px] font-semibold tracking-[-0.01em]">{t("sidebar.update")}</span>
            <span className="block truncate text-[12px] text-white/80">{sub}</span>
          </span>
          {phase !== "error" && !busy && <span aria-hidden className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-white shadow-[0_0_8px_white] lg:hidden" />}
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/** Glass "capsule" navigation. Collapses to icons on narrow windows. */
export function Sidebar() {
  const { t } = useTranslation();
  const demo = useSettings().data?.demoMode;
  return (
    <GlassPanel noGlare className="flex h-full w-[68px] shrink-0 flex-col rounded-[28px] p-3 lg:w-[220px]">
      <div className="mb-5 flex items-center gap-2.5 px-1.5 pt-1">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[12px] bg-gradient-to-br from-[#6d6bff] to-[#c255f5] text-white shadow-md">
          <Activity size={19} strokeWidth={2.4} />
        </div>
        <span className="hidden text-[17px] font-semibold tracking-[-0.02em] lg:block">{t("app.name")}</span>
      </div>
      {demo && (
        <Link
          to="/settings"
          title={t("settings.demoActive")}
          className="mx-1 mb-3 flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#ff9f0a] to-[#ff5f6d] px-2 py-1 text-[12px] font-semibold text-white shadow-sm"
        >
          <FlaskConical size={13} strokeWidth={2.4} /> <span className="hidden lg:inline">{t("settings.demoBadge")}</span>
        </Link>
      )}
      <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
        {NAV.map((n) => (
          <Item key={n.to} to={n.to} label={t(`nav.${n.key}`)} Icon={n.icon} />
        ))}
      </nav>
      <UpdateButton />
      <Item to="/settings" label={t("nav.settings")} Icon={Settings} />
    </GlassPanel>
  );
}
