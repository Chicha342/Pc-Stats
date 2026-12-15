import { useEffect, useState } from "react";
import { useUi } from "../store/ui";
import { backgroundUrl } from "../lib/api";
import { isTauri } from "../lib/tauri";

/** The user's own picture behind everything (toned, blurred only on request), or still folds of the ground. */
export function Background() {
  const { bgVersion, bgSoft, bgDim } = useUi();
  const [broken, setBroken] = useState<number | null>(null);
  const photo = isTauri() && bgVersion !== null && broken !== bgVersion;
  // Content blocks get an opaque plate only while a photo is shown.
  useEffect(() => {
    document.documentElement.classList.toggle("has-photo", photo);
  }, [photo]);
  const edge = bgSoft * 2;
  if (!photo) return <div aria-hidden className="ground" />;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* With blur it is oversized, so soft transparent edges never show. */}
      <img
        src={backgroundUrl(bgVersion)}
        alt=""
        onError={() => setBroken(bgVersion)}
        className="absolute max-w-none object-cover"
        style={{ inset: -edge, width: `calc(100% + ${2 * edge}px)`, height: `calc(100% + ${2 * edge}px)`, filter: bgSoft ? `blur(${bgSoft}px)` : undefined }}
      />
      <div className="absolute inset-0 bg-ground" style={{ opacity: bgDim }} />
    </div>
  );
}
