import { describe, expect, it } from "vitest";
import { buildBlocks } from "./timelineBlocks";
import type { Segment } from "./api";

const seg = (start: number, end: number, color: string, name = color): Segment => ({ id: 0, name, detail: null, color, start, end });

describe("buildBlocks", () => {
  it("closes short gaps and keeps long ones", () => {
    // 100 buckets of 1 ms. Gap of 2 is bridged, gap of 10 is not.
    const b = buildBlocks([seg(0, 20, "a"), seg(22, 40, "a"), seg(50, 60, "a")], 0, 100, 100);
    expect(b.map((x) => [x.start, x.end])).toEqual([
      [0, 40],
      [50, 60],
    ]);
  });

  it("folds slivers of another colour into the surrounding run", () => {
    const b = buildBlocks([seg(0, 30, "a"), seg(30, 31, "b"), seg(31, 60, "a")], 0, 100, 100);
    expect(b).toHaveLength(1);
    expect(b[0].sections.map((s) => s.color)).toEqual(["a"]);
    // The folded item still shows up in the tooltip data.
    expect(b[0].sections[0].items.map(([n]) => n).sort()).toEqual(["a", "b"]);
  });

  it("keeps long runs of different colours as sections", () => {
    const b = buildBlocks([seg(0, 30, "a"), seg(30, 60, "b")], 0, 100, 100);
    expect(b[0].sections.map((s) => [s.color, s.start, s.end])).toEqual([
      ["a", 0, 30],
      ["b", 30, 60],
    ]);
    expect(b[0].sections[1].ms).toBe(30);
  });

  it("clips to the window and ignores segments outside it", () => {
    const b = buildBlocks([seg(-50, 10, "a"), seg(200, 300, "b")], 0, 100, 10);
    expect(b).toHaveLength(1);
    expect([b[0].start, b[0].end]).toEqual([0, 10]);
  });
});
