import { useEffect, useState } from "react";

/**
 * True only for the first `ms` after mount. Charts animate in once; the 5-second live
 * refreshes then update them in place instead of replaying the animation (which costs
 * a re-render and a glass re-blur on every frame).
 */
export function useEntryAnimation(ms = 1200) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const id = setTimeout(() => setOn(false), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return on;
}
