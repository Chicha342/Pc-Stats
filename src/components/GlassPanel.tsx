import { forwardRef, type HTMLAttributes } from "react";
import { useGlare } from "../hooks/useGlare";

type Props = HTMLAttributes<HTMLDivElement> & {
  strong?: boolean;
  /** Disable the cursor glare (e.g. for large scroll containers). */
  noGlare?: boolean;
};

/** Liquid-glass surface: blur + saturate, 1px gradient rim, cursor-following glare. */
export const GlassPanel = forwardRef<HTMLDivElement, Props>(function GlassPanel(
  { strong, noGlare, className = "", children, ...rest },
  _forwarded,
) {
  const glare = useGlare<HTMLDivElement>();
  const handlers = noGlare
    ? {}
    : {
        onPointerMove: glare.onPointerMove,
        onPointerEnter: glare.onPointerEnter,
        onPointerLeave: glare.onPointerLeave,
      };
  return (
    <div
      ref={glare.ref}
      className={`glass ${strong ? "glass-strong" : ""} ${className}`}
      {...handlers}
      {...rest}
    >
      {children}
    </div>
  );
});
