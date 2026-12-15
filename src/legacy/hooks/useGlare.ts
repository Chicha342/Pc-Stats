import { useCallback, useRef } from "react";

/**
 * Cursor-following glare for `.glass` elements.
 * Writes CSS variables directly (no React re-render), batched with rAF.
 */
export function useGlare<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const frame = useRef(0);

  const onPointerMove = useCallback((e: React.PointerEvent<T>) => {
    const el = ref.current;
    if (!el) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${clientX - r.left}px`);
      el.style.setProperty("--my", `${clientY - r.top}px`);
    });
  }, []);

  const onPointerEnter = useCallback(() => {
    ref.current?.style.setProperty("--glare-o", "1");
  }, []);

  const onPointerLeave = useCallback(() => {
    ref.current?.style.setProperty("--glare-o", "0");
  }, []);

  return { ref, onPointerMove, onPointerEnter, onPointerLeave };
}
