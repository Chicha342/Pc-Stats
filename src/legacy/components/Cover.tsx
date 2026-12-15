import { useState } from "react";
import { Music2 } from "lucide-react";
import { coverUrl } from "../../lib/api";
import { isTauri } from "../../lib/tauri";

const GRADIENTS = [
  ["#a855f7", "#ff4d94"],
  ["#5b6cff", "#22b8cf"],
  ["#ff7a45", "#ffb347"],
  ["#14a97c", "#5b6cff"],
  ["#ff4d94", "#ff7a45"],
  ["#22b8cf", "#a855f7"],
];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Album art from the database, or a gradient tile with a note icon. */
export function Cover({
  id,
  seed,
  hasCover,
  size = 44,
  radius = 10,
  className = "",
}: {
  id: number | null;
  seed: string;
  hasCover: boolean;
  size?: number;
  radius?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [a, b] = GRADIENTS[hash(seed) % GRADIENTS.length];
  const style = { width: size, height: size, borderRadius: radius };
  if (id !== null && hasCover && !failed && isTauri()) {
    return (
      <img
        src={coverUrl(id)}
        alt=""
        draggable={false}
        onError={() => setFailed(true)}
        className={`shrink-0 object-cover shadow-sm ring-1 ring-black/5 ${className}`}
        style={style}
      />
    );
  }
  return (
    <div
      aria-hidden
      className={`grid shrink-0 place-items-center text-white/90 shadow-sm ${className}`}
      style={{ ...style, background: `linear-gradient(135deg, ${a}, ${b})` }}
    >
      <Music2 size={Math.round(size * 0.42)} />
    </div>
  );
}
