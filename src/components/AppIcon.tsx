import { assetUrl } from "../lib/platform";
import { useState } from "react";
import { isTauri } from "../lib/tauri";

/** App icon from the database, or a letter on the category colour when there is none. */
export function AppIcon({ id, name, color, hasIcon, size = 36 }: { id: number; name: string; color?: string | null; hasIcon?: boolean; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (hasIcon && isTauri() && !failed) {
    return (
      <img
        src={assetUrl("appicon", id)}
        alt=""
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className="shrink-0 object-contain"
        style={{ width: size, height: size }}
        draggable={false}
      />
    );
  }
  const c = color ?? "#8a93a6";
  return (
    <span
      aria-hidden
      className="t-num grid shrink-0 place-items-center text-ink"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.28), fontSize: size * 0.48, lineHeight: 1, background: `color-mix(in srgb, ${c} 32%, var(--ground))` }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
