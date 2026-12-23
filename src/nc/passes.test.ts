import { describe, expect, it } from "vitest";
import { cuttingPasses, passLegend, workZoneBounds } from "./passes";
import { DEFAULT_F2 } from "./f2";
import type { SimBlock, SimResult } from "./types";

function block(partial: Partial<SimBlock> & Pick<SimBlock, "id" | "g" | "points">): SimBlock {
  return {
    line: partial.id,
    oNumber: 1,
    n: null,
    text: "",
    raw: "",
    blockDelete: false,
    kind: "move",
    r: null,
    comment: null,
    startX: partial.points[0]?.[1] ?? null,
    startZ: partial.points[0]?.[0] ?? null,
    endX: partial.points[partial.points.length - 1]?.[1] ?? null,
    endZ: partial.points[partial.points.length - 1]?.[0] ?? null,
    dt: 1,
    t0: 0,
    t1: 1,
    events: [],
    skipped: false,
    unknown: false,
    f: 200,
    s: 200,
    tool: "T0101",
    g50X: null,
    g50Z: null,
    burner: false,
    diecoat: false,
    spindle: true,
    ...partial,
  };
}

function simOf(blocks: SimBlock[]): SimResult {
  return {
    filename: "DEMO.NCD",
    text: "",
    blocks,
    cycle: { feedS: 1, rapidS: 1, zrnS: 0, dwellS: 0, totalS: 2 },
    notes: [],
    programs: [],
    skipBlockDelete: false,
  };
}

describe("pasadas de corte", () => {
  it("separa pasadas en cada rápido y asigna colores 1 a 4", () => {
    const sim = simOf([
      block({ id: 1, g: 0, points: [[200, 600], [180, 560]] }),
      block({ id: 2, g: 1, points: [[180, 560], [90, 540]], tool: "T0101" }),
      block({ id: 3, g: 2, points: [[90, 540], [80, 530]], tool: "T0101" }),
      block({ id: 4, g: 0, points: [[80, 530], [200, 600]] }),
      block({ id: 5, g: 1, points: [[180, 520], [90, 500]], tool: "T0101" }),
      block({ id: 6, g: 0, points: [[90, 500], [200, 600]] }),
      block({ id: 7, g: 1, points: [[90, 500], [40, 520]], tool: "T0205" }),
      block({ id: 8, g: 0, points: [[40, 520], [200, 600]] }),
      block({ id: 9, g: 1, points: [[180, 500], [90, 490]], tool: "T0101" }),
    ]);
    const passes = cuttingPasses(sim);
    expect(passes).toHaveLength(4);
    expect(passes.map((p) => p.color)).toEqual(["#ea580c", "#dc2626", "#16a34a", "#2563eb"]);
    expect(passes[0].blocks).toHaveLength(2);
    expect(passes[2].tool).toBe("T0205");
    const zone = workZoneBounds(sim);
    expect(zone?.zMin).toBeLessThan(40);
    expect(zone?.zMax).toBeGreaterThan(180);
  });

  it("la leyenda incluye herramienta, radio y offsets F2", () => {
    const sim = simOf([block({ id: 1, g: 1, points: [[100, 400], [40, 380]], tool: "T0101" })]);
    const rows = passLegend(sim, {
      ...DEFAULT_F2,
      tools: [{ tool: "T0101", noseR: 12, offsetX: 0.2, offsetZ: -0.1 }],
    });
    expect(rows[0].noseR).toBe(12);
    expect(rows[0].offsetX).toBe(0.2);
    expect(rows[0].zMin).toBe(40);
    expect(rows[0].xMax).toBe(400);
  });
});
