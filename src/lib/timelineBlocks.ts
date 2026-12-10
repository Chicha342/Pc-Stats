import type { Segment } from "./api";

/** One colour run inside a block, with what was used in it. */
export interface Section {
  start: number;
  end: number;
  color: string;
  /** Active time inside this section. */
  ms: number;
  /** name -> ms, biggest first. */
  items: [string, number][];
}

/** A continuous pill of activity. */
export interface Block {
  start: number;
  end: number;
  sections: Section[];
}

interface Bucket {
  total: number;
  byColor: Map<string, number>;
  items: Map<string, number>;
}

/**
 * Turns raw segments (often seconds long) into a few smooth blocks for drawing:
 * time is cut into `n` buckets, short gaps (≤ `bridge` buckets) are closed, each
 * bucket takes the colour that dominates it, and colour runs shorter than
 * `minRun` buckets are folded into a neighbour. Pure, so it is unit-tested.
 */
export function buildBlocks(segs: Segment[], t0: number, t1: number, n: number, bridge = 2, minRun = 3): Block[] {
  if (n <= 0 || t1 <= t0) return [];
  const w = (t1 - t0) / n;
  const b: Bucket[] = Array.from({ length: n }, () => ({ total: 0, byColor: new Map(), items: new Map() }));
  for (const s of segs) {
    const a = Math.max(s.start, t0);
    const e = Math.min(s.end, t1);
    if (e <= a) continue;
    const name = s.detail && !s.name ? s.detail : s.name;
    const i0 = Math.floor((a - t0) / w);
    const i1 = Math.min(n - 1, Math.floor((e - t0 - 1e-6) / w));
    for (let i = i0; i <= i1; i++) {
      const ov = Math.min(e, t0 + (i + 1) * w) - Math.max(a, t0 + i * w);
      if (ov <= 0) continue;
      const k = b[i];
      k.total += ov;
      k.byColor.set(s.color, (k.byColor.get(s.color) ?? 0) + ov);
      if (name) k.items.set(name, (k.items.get(name) ?? 0) + ov);
    }
  }

  // Which buckets are drawn: any activity, plus short holes between active buckets.
  const on = b.map((k) => k.total > 0);
  for (let i = 0; i < n; ) {
    if (on[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && !on[j]) j++;
    if (i > 0 && j < n && j - i <= bridge) for (let x = i; x < j; x++) on[x] = true;
    i = j;
  }

  const dominant = (k: Bucket) => [...k.byColor.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
  const blocks: Block[] = [];
  for (let i = 0; i < n; ) {
    if (!on[i]) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && on[j]) j++;
    // Colour per bucket; bridged empty buckets take the previous colour.
    const colors: string[] = [];
    for (let x = i; x < j; x++) colors.push(dominant(b[x]) ?? colors[colors.length - 1] ?? "#8a93a6");
    // Runs of equal colour, then fold short runs into the longer neighbour.
    let runs: { from: number; to: number; color: string }[] = [];
    for (let x = 0; x < colors.length; x++) {
      const last = runs[runs.length - 1];
      if (last && last.color === colors[x]) last.to = x + 1;
      else runs.push({ from: x, to: x + 1, color: colors[x] });
    }
    let changed = true;
    while (changed && runs.length > 1) {
      changed = false;
      const k = runs.findIndex((r) => r.to - r.from < minRun);
      if (k === -1) break;
      const prev = runs[k - 1];
      const next = runs[k + 1];
      const into = !prev ? next : !next ? prev : prev.to - prev.from >= next.to - next.from ? prev : next;
      into.from = Math.min(into.from, runs[k].from);
      into.to = Math.max(into.to, runs[k].to);
      runs.splice(k, 1);
      // Neighbours of the same colour become one run.
      runs = runs.reduce<typeof runs>((acc, r) => {
        const l = acc[acc.length - 1];
        if (l && l.color === r.color) l.to = r.to;
        else acc.push({ ...r });
        return acc;
      }, []);
      changed = true;
    }
    const sections: Section[] = runs.map((r) => {
      const items = new Map<string, number>();
      let ms = 0;
      for (let x = i + r.from; x < i + r.to; x++) {
        ms += b[x].total;
        for (const [name, v] of b[x].items) items.set(name, (items.get(name) ?? 0) + v);
      }
      return {
        start: t0 + (i + r.from) * w,
        end: t0 + (i + r.to) * w,
        color: r.color,
        ms,
        items: [...items.entries()].sort((x, y) => y[1] - x[1]),
      };
    });
    blocks.push({ start: t0 + i * w, end: t0 + j * w, sections });
    i = j;
  }
  return blocks;
}
