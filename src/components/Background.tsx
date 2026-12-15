import { useEffect, useState } from "react";
import { useUi } from "../store/ui";
import { backgroundUrl } from "../lib/api";
import { isTauri } from "../lib/tauri";

/** The user's own picture behind everything (blurred and toned), or still folds of the ground. */
export function Background() {
  const { bgVersion, bgBlur, bgDim } = useUi();
  const [broken, setBroken] = useState<number | null>(null);
  const photo = isTauri() && bgVersion !== null && broken !== bgVersion;
  // Content blocks get an opaque plate only while a photo is shown.
  useEffect(() => {
    document.documentElement.classList.toggle("has-photo", photo);
  }, [photo]);
  if (!photo) return <div aria-hidden className="ground" />;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* Oversized so the blur never shows soft transparent edges. */}
      <img
        src={backgroundUrl(bgVersion)}
        alt=""
        onError={() => setBroken(bgVersion)}
        className="absolute h-[calc(100%+160px)] w-[calc(100%+160px)] max-w-none object-cover"
        style={{ left: -80, top: -80, filter: `blur(${bgBlur}px)` }}
      />
      <div className="absolute inset-0 bg-ground" style={{ opacity: bgDim }} />
    </div>
  );
}
