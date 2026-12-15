import { useState } from "react";
import { useUi } from "../../store/ui";
import { backgroundUrl } from "../../lib/api";
import { isTauri } from "../../lib/tauri";

/**
 * Behind all glass: the user's own picture (stretched, blurred, toned) or,
 * by default, slowly drifting colour blobs.
 */
export function Background() {
  const { bgVersion, bgBlur, bgDim } = useUi();
  const [broken, setBroken] = useState<number | null>(null);
  const photo = isTauri() && bgVersion !== null && broken !== bgVersion;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {photo ? (
        <>
          {/* Oversized so the blur never shows soft transparent edges. */}
          <img
            src={backgroundUrl(bgVersion)}
            alt=""
            onError={() => setBroken(bgVersion)}
            className="absolute h-[calc(100%+160px)] w-[calc(100%+160px)] max-w-none object-cover"
            style={{ left: -80, top: -80, filter: `blur(${bgBlur}px) saturate(1.15)` }}
          />
          <div className="absolute inset-0" style={{ background: "var(--page-bg)", opacity: bgDim }} />
        </>
      ) : (
        <>
          <div className="blob blob-a" style={{ background: "var(--blob-1)", width: "46vw", height: "46vw", left: "-8vw", top: "-14vw" }} />
          <div className="blob blob-b" style={{ background: "var(--blob-2)", width: "38vw", height: "38vw", right: "-6vw", top: "10vh" }} />
          <div className="blob blob-c" style={{ background: "var(--blob-3)", width: "40vw", height: "40vw", left: "22vw", bottom: "-18vw" }} />
          <div className="blob blob-a" style={{ background: "var(--blob-4)", width: "26vw", height: "26vw", right: "18vw", bottom: "-6vw", animationDelay: "-12s" }} />
        </>
      )}
    </div>
  );
}
