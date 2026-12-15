import { Fragment, useEffect } from "react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LayoutDashboard, AppWindow, Gamepad2, Globe, Music2, ChartNoAxesColumn, CalendarDays, Target, Settings, Download, LoaderCircle, type LucideIcon } from "lucide-react";
import { startUpdateWatch, useUpdate } from "../store/update";

/** Sections grouped by the question they answer: today, what, when. */
const NAV: { to: string; key: string; icon: LucideIcon }[][] = [
  [{ to: "/", key: "overview", icon: LayoutDashboard }],
  [
    { to: "/apps", key: "apps", icon: AppWindow },
    { to: "/games", key: "games", icon: Gamepad2 },
    { to: "/sites", key: "sites", icon: Globe },
    { to: "/music", key: "music", icon: Music2 },
  ],
  [
    { to: "/reports", key: "reports", icon: ChartNoAxesColumn },
    { to: "/calendar", key: "calendar", icon: CalendarDays },
    { to: "/goals", key: "goals", icon: Target },
  ],
];

function Item({ to, label, Icon }: { to: string; label: string; Icon: LucideIcon }) {
  return (
    <NavLink to={to} end={to === "/"} title={label} className="nav-item">
      <Icon size={20} strokeWidth={1.9} className="shrink-0" />
      <span>{label}</span>
    </NavLink>
  );
}

/** Shown when GitHub has a newer version; one click updates and restarts. */
function UpdateButton() {
  const { t } = useTranslation();
  const { info, phase, installing, error, install } = useUpdate();
  useEffect(startUpdateWatch, []);
  const busy = phase === "installing" || phase === "restarting";
  if (!info?.available && !busy) return null;
  const version = installing ?? info?.latest ?? "";
  const full = `${t("sidebar.update")} ${t("sidebar.updateTo", { version })}`;
  const text = phase === "installing" ? t("sidebar.updating") : phase === "restarting" ? t("sidebar.restarting") : phase === "error" ? t("sidebar.updateFailed") : full;
  return (
    <button onClick={() => void install()} disabled={busy} title={phase === "error" && error ? error : full} aria-label={full} className="btn btn-liquid ml-1 !h-12 !px-3 !whitespace-normal disabled:opacity-100">
      {busy ? <LoaderCircle size={17} strokeWidth={2.2} className="shrink-0 animate-spin" /> : <Download size={17} strokeWidth={2.2} className="shrink-0" />}
      <span className="max-w-[82px] text-left text-[12px] leading-tight">{text}</span>
    </button>
  );
}

/** Sections of the app: one compact bar over the bottom edge, every icon with its name. */
export function Dock() {
  const { t } = useTranslation();
  return (
    <div className="dock-area">
      <nav className="dock" aria-label="Main">
        {NAV.map((group, i) => (
          <Fragment key={i}>
            {i > 0 && <span aria-hidden className="dock-gap" />}
            {group.map((n) => (
              <Item key={n.to} to={n.to} label={t(`nav.${n.key}`)} Icon={n.icon} />
            ))}
          </Fragment>
        ))}
        <span aria-hidden className="dock-gap" />
        <Item to="/settings" label={t("nav.settings")} Icon={Settings} />
        <UpdateButton />
      </nav>
    </div>
  );
}
