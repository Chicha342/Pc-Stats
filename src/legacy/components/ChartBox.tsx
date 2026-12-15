import type { ReactNode } from "react";
import { ResponsiveContainer } from "recharts";

/**
 * Holds a chart. `height` is the least height: in a `flex flex-col` card the chart grows with it,
 * so a card stretched by its neighbour has no blank strip under the axis.
 */
export function ChartBox({ height, children }: { height: number; children: ReactNode }) {
  return (
    <div className="relative w-full flex-1" style={{ minHeight: height }}>
      {/* out of the flow: the chart must follow the card, never hold it open */}
      <div className="absolute inset-0">
        <ResponsiveContainer>{children}</ResponsiveContainer>
      </div>
    </div>
  );
}
