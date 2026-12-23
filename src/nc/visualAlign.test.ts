import { describe, expect, it } from "vitest";
import { simulate } from "./simulate";
import { splitHeads } from "./dual";
import { DEMO_TWO_TEXT } from "../demos";
import { collectHeadBounds, fromPlot, isAlignActive, ncUnchangedByAlign, toPlot } from "./visualAlign";
import type { VisualAlign } from "./types";

describe("ajuste visual C1/C2", () => {
  const sp = splitHeads(DEMO_TWO_TEXT);
  const sim1 = simulate(sp.head1);
  const sim2 = simulate(sp.head2);
  const b1 = collectHeadBounds(sim1);
  const b2 = collectHeadBounds(sim2);

  const aligns: VisualAlign[] = [
    { preset: "real", sepX: 0, dz: 0 },
    { preset: "compact", sepX: 0, dz: 0 },
    { preset: "overlay", sepX: 0, dz: 0 },
    { preset: "compact", sepX: 40, dz: -12 },
    { preset: "overlay", sepX: -15, dz: 8 },
  ];

  it("es invertible y no altera las coordenadas reales", () => {
    const samples: Array<[0 | 1, number, number]> = [];
    for (const b of sim1.blocks) {
      if (b.endX != null && b.endZ != null) samples.push([0, b.endZ, b.endX]);
    }
    for (const b of sim2.blocks) {
      if (b.endX != null && b.endZ != null) samples.push([1, b.endZ, b.endX]);
    }
    expect(samples.length).toBeGreaterThan(10);
    for (const align of aligns) {
      for (const [head, z, x] of samples.slice(0, 40)) {
        const plot = toPlot(head, z, x, align, b1, b2);
        const back = fromPlot(head, plot.z, plot.r, align, b1, b2);
        expect(back.z).toBeCloseTo(z, 6);
        expect(back.x).toBeCloseTo(x, 6);
      }
    }
  });

  it("nunca reescribe el texto NC", () => {
    const before = DEMO_TWO_TEXT;
    for (const align of aligns) {
      expect(ncUnchangedByAlign(before, align)).toBe(before);
    }
    expect(sp.head1).toBe(splitHeads(DEMO_TWO_TEXT).head1);
    expect(sp.head2).toBe(splitHeads(DEMO_TWO_TEXT).head2);
  });

  it("compacta acerca C2 a C1 y superpuesta las pone del mismo lado", () => {
    const z = 100;
    const x = 500;
    const real1 = toPlot(0, z, x, { preset: "real", sepX: 0, dz: 0 }, b1, b2);
    const real2 = toPlot(1, z, x, { preset: "real", sepX: 0, dz: 0 }, b1, b2);
    const compact1 = toPlot(0, z, x, { preset: "compact", sepX: 0, dz: 0 }, b1, b2);
    const compact2 = toPlot(1, z, x, { preset: "compact", sepX: 0, dz: 0 }, b1, b2);
    const over2 = toPlot(1, z, x, { preset: "overlay", sepX: 0, dz: 0 }, b1, b2);
    expect(real1.r).toBeGreaterThan(0);
    expect(real2.r).toBeLessThan(0);
    expect(Math.abs(compact1.r - compact2.r)).toBeLessThan(Math.abs(real1.r - real2.r));
    expect(over2.r).toBeGreaterThan(0);
    expect(isAlignActive({ preset: "real", sepX: 0, dz: 0 })).toBe(false);
    expect(isAlignActive({ preset: "compact", sepX: 0, dz: 0 })).toBe(true);
  });
});
