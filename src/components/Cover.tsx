import { useState } from "react";
import { coverUrl } from "../lib/api";
import { isTauri } from "../lib/tauri";

/** Depths of the liquid colour used by covers without a picture. */
const TINTS = [16, 26, 38, 50];

function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

/** Album art from the database, or a drawn record whose groove depends on the title. */
export function Cover({ id, seed, hasCover, size = 44, radius = 8 }: { id: number | null; seed: string; hasCover: boolean; size?: number; radius?: number }) {
  const [failed, setFailed] = useState(false);
  const style = { width: size, height: size, borderRadius: radius };
  if (id !== null && hasCover && !failed && isTauri()) {
    return <img src={coverUrl(id)} alt="" draggable={false} onError={() => setFailed(true)} className="shrink-0 object-cover" style={style} />;
  }
  const h = hash(seed);
  return (
    <svg aria-hidden viewBox="0 0 100 100" className="shrink-0" style={{ ...style, background: `color-mix(in srgb, var(--liquid) ${TINTS[h % TINTS.length]}%, var(--ground))` }}>
      <circle cx={50} cy={50} r={38} fill="#0e1c18" fillOpacity={0.86} />
      <circle cx={50} cy={50} r={20 + (h % 14)} fill="none" stroke="#f2f5f4" strokeOpacity={0.4} strokeWidth={1.5} />
      <circle cx={50} cy={50} r={12} fill="var(--meniscus)" />
      <circle cx={50} cy={50} r={2.5} fill="#0e1c18" />
    </svg>
  );
}
