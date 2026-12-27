import { assetUrl } from "../../lib/platform";
import { useState } from "react";
import { isTauri } from "../../lib/tauri";

/** App icon from the database, or a gradient monogram when there is none. */
export function AppIcon({
  id,
  name,
  color,
  hasIcon,
  size = 36,
}: {
  id: number;
  name: string;
  color?: string | null;
  hasIcon?: boolean;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const radius = Math.round(size * 0.28);
  if (hasIcon && isTauri() && !failed) {
    return (
      <img
        src={assetUrl("appicon", id)}
        alt=""
        width={size}
        height={size}
        onError={() => setFailed(true)}
        className="shrink-0 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.18)]"
        style={{ width: size, height: size }}
        draggable={false}
      />
    );
  }
  const c = color ?? "#8a93a6";
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center font-semibold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2px_6px_rgba(0,0,0,0.18)]"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        fontSize: size * 0.42,
        background: `linear-gradient(145deg, color-mix(in oklab, ${c} 70%, white), ${c} 55%, color-mix(in oklab, ${c} 75%, black))`,
      }}
    >
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}
