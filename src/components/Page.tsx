import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { isTauri } from "../lib/tauri";
import { Figure, FIGURE_PLACE } from "./Figure";
import { ScreenTitle } from "./Shell";
import { Facts, type FactList } from "./Reading";

/** Every section has its own material, in the colour of the profile: src/styles/accents.css. */
export type Art = "apps" | "calendar" | "games" | "goals" | "music" | "overview" | "reports" | "sites";

/** A block of content on its own opaque sheet. */
export function Section({
  title,
  hint,
  aside,
  className = "",
  children,
  ...rest
}: {
  title?: React.ReactNode;
  /** One line: what the numbers below mean. */
  hint?: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section className={`plate min-w-0 ${className}`} {...rest}>
      {(title || aside) && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {title && (
            <div>
              <h2 className="t-section">{title}</h2>
              {hint && <p className="t-note mt-0.5">{hint}</p>}
            </div>
          )}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** The head of a screen: what is measured and how much, on the relief of its section. Dark in both themes. */
export function Banner({
  art,
  lead,
  label,
  reading,
  note,
  figure,
}: {
  art: Art;
  /** Stands above the number: the app, the artist, the period. */
  lead?: React.ReactNode;
  /** What the big number measures. */
  label?: string;
  reading?: React.ReactNode;
  note?: React.ReactNode;
  /** Takes the place of the figure of the section at the right, over the relief. */
  figure?: React.ReactNode;
}) {
  return (
    <div className="banner dark" style={{ backgroundImage: `var(--art-${art})` }}>
      {figure ?? (art !== "overview" && <Figure name={art} className={FIGURE_PLACE} />)}
      <div className="relative flex min-w-0 flex-1 flex-col">
        {lead}
        {reading !== undefined && (
          <div className="mt-auto">
            {label && <p className="text-[15px] font-semibold text-ink-2">{label}</p>}
            <div className="t-reading mt-2 whitespace-nowrap">{reading}</div>
            {note && <div className="mt-3 flex flex-wrap gap-x-4 text-[15px] text-ink-2">{note}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

/** Main block of a screen: banner, the other numbers in one row, and the chart. */
export function Hero({
  title,
  subtitle,
  facts,
  children,
  ...banner
}: {
  title: string;
  subtitle?: string;
  facts?: FactList;
  children?: React.ReactNode;
} & Partial<React.ComponentProps<typeof Banner>>) {
  return (
    <>
      <ScreenTitle>
        <h1 data-tauri-drag-region className="t-title">
          {title}
        </h1>
        {subtitle && (
          <p data-tauri-drag-region className="truncate text-[14px] text-ink-2 max-[1099px]:hidden">
            {subtitle}
          </p>
        )}
      </ScreenTitle>
      <PreviewNote />
      {banner.art && (
        <header className="plate !p-0">
          <Banner {...banner} art={banner.art} />
          {facts && <Facts strip items={facts} />}
          {children && <div className="px-6 pt-5 pb-4 empty:hidden">{children}</div>}
        </header>
      )}
    </>
  );
}

/** Shown only when the UI is opened in a plain browser. */
function PreviewNote() {
  const { t } = useTranslation();
  if (isTauri()) return null;
  return <p className="plate text-[14px] text-ink-2">{t("overview.browserOnly")}</p>;
}

/** Way back from a detail screen; takes the place of the screen title. */
export function BackLink({ to, children }: { to: string; children: React.ReactNode }) {
  return (
    <ScreenTitle>
      <Link to={to} className="btn !pr-4 !pl-2.5">
        <ChevronLeft size={18} strokeWidth={2} /> {children}
      </Link>
    </ScreenTitle>
  );
}

/** "Running right now" mark. */
export function LiveMark() {
  const { t } = useTranslation();
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-semibold text-liquid-ink">
      <span className="h-2 w-2 rounded-full bg-liquid" /> {t("overview.nowActive")}
    </span>
  );
}
