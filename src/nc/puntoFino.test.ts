import { describe, expect, it } from "vitest";
import { simulate } from "./simulate";
import { applyInsert, defaultArcR, planInsert, snapPath, touchSnapRadiusPx } from "./puntoFino";

describe("Punto fino", () => {
  const text = ["O1", "N10 G50 X100. Z50.", "N20 G00 X80. Z20.", "N30 G01 X60. Z10. F200", "N40 M05", "N50 M99"].join("\n");
  const sim = simulate(text);

  it("sugiere un R válido respecto a la cuerda", () => {
    const r = defaultArcR({ z: 20, x: 80, snapped: true, line: 3 }, { z: 10, x: 60, snapped: true, line: 4 });
    expect(r).toBeGreaterThan(5);
  });

  it("antepone G00 si la herramienta no está en P1 e inserta antes de M05", () => {
    const plan = planInsert({
      text,
      sim,
      p1: { z: 12, x: 70, snapped: false, line: 0 },
      p2: { z: 8, x: 50, snapped: false, line: 0 },
      g: 1,
      r: null,
      major: false,
      f: 300,
      where: "end",
      selLine: 0,
      autoNumber: false,
    });
    expect(plan.error).toBe("");
    expect(plan.lines[0]).toMatch(/^G00 /);
    expect(plan.lines[1]).toMatch(/^G01 /);
    const next = applyInsert(text, plan);
    const idxM05 = next.split("\n").findIndex((l) => /M05/.test(l));
    const idxG01 = next.split("\n").findIndex((l) => /G01 X50/.test(l) || /G01 X50\./.test(l));
    expect(idxG01).toBeGreaterThan(-1);
    expect(idxG01).toBeLessThan(idxM05);
  });

  it("rechaza un arco con R demasiado pequeño", () => {
    const plan = planInsert({
      text,
      sim,
      p1: { z: 20, x: 80, snapped: true, line: 3 },
      p2: { z: 10, x: 60, snapped: true, line: 4 },
      g: 2,
      r: 0.2,
      major: false,
      f: null,
      where: "auto",
      selLine: 0,
      autoNumber: false,
    });
    expect(plan.error).toMatch(/R debe ser al menos/);
  });

  it("el imán táctil cubre extremos, medios y tramos dentro de ~20 px", () => {
    expect(touchSnapRadiusPx()).toBeGreaterThanOrEqual(18);
    expect(touchSnapRadiusPx()).toBeLessThanOrEqual(22);
    const screenOf = (z: number, x: number): [number, number] => [z * 2, x];
    const move = sim.blocks.find((b) => b.kind === "move" && b.points.length >= 2 && b.g === 1);
    expect(move).toBeTruthy();
    const a = move!.points[0];
    const b = move!.points[move!.points.length - 1];
    const midZ = (a[0] + b[0]) / 2;
    const midX = (a[1] + b[1]) / 2;
    const [sx, sy] = screenOf(midZ, midX);
    const hit = snapPath(sim, screenOf, sx + 12, sy - 8, touchSnapRadiusPx());
    expect(hit).toBeTruthy();
    const onPath = sim.blocks.some((b) => {
      const pts = b.points || [];
      for (let i = 1; i < pts.length; i++) {
        const z0 = pts[i - 1][0];
        const x0 = pts[i - 1][1];
        const z1 = pts[i][0];
        const x1 = pts[i][1];
        const vz = z1 - z0;
        const vx = x1 - x0;
        const ll = vz * vz + vx * vx;
        const u = ll < 1e-12 ? 0 : Math.max(0, Math.min(1, ((hit!.z - z0) * vz + (hit!.x - x0) * vx) / ll));
        if (Math.hypot(hit!.z - (z0 + vz * u), hit!.x - (x0 + vx * u)) < 0.05) return true;
      }
      return false;
    });
    expect(onPath).toBe(true);
  });
});
