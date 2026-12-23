import { describe, expect, it } from "vitest";
import { chordMm } from "./arc";
import { DEFAULT_F2 } from "./f2";
import { defaultGenParams, generateNC } from "./generate";
import { lintNC } from "./lint";
import { DEMO_PROFILE, filletCorner, normalizeProfile, offsetPolyline } from "./profile";
import { simulate } from "./simulate";

const f2 = {
  ...DEFAULT_F2,
  tools: [
    { tool: "T0101", noseR: 12, offsetX: 0, offsetZ: 0 },
    { tool: "T0205", noseR: 5, offsetX: 0, offsetZ: 0 },
  ],
};

describe("Generador NC desde plano", () => {
  it("compensa un barril cilíndrico al centro de nariz +R", () => {
    const shifted = offsetPolyline(
      [
        { z: 180, x: 400 },
        { z: 120, x: 400 },
      ],
      12,
    );
    expect(shifted[0].x).toBeCloseTo(424, 3);
    expect(shifted[1].x).toBeCloseTo(424, 3);
  });

  it("calcula tangentes y cumple cuerda < 2R", () => {
    const fillet = filletCorner({ z: 40, x: 200 }, { z: 20, x: 200 }, { z: 20, x: 260 }, 10);
    expect(fillet).not.toBeNull();
    const chord = chordMm(fillet!.t1.z, fillet!.t1.x, fillet!.t2.z, fillet!.t2.x);
    expect(chord).toBeLessThan(2 * fillet!.radius);
    expect(fillet!.g === 2 || fillet!.g === 3).toBe(true);
  });

  it("emite estructura Nihon, N correlativos y 0 errores del verificador", () => {
    const params = defaultGenParams(DEMO_PROFILE);
    const gen = generateNC(DEMO_PROFILE, params, f2);
    expect(gen.error).toBeNull();
    expect(gen.text).toMatch(/O9000/);
    expect(gen.text).toMatch(/O9001/);
    expect(gen.text).toMatch(/M03 S200/);
    expect(gen.text).toMatch(/T0101/);
    expect(gen.text).toMatch(/T0205/);
    expect(gen.text).toMatch(/G00 U5\./);
    expect(gen.text).toMatch(/M05/);
    expect(gen.text).toMatch(/\/N\d+ M36/);
    expect(gen.text).toMatch(/M99/);
    expect(gen.text.trim().endsWith("%")).toBe(true);
    const nums = [...gen.text.matchAll(/N(\d+)/g)].map((m) => Number(m[1]));
    expect(nums[0]).toBe(100);
    for (let i = 1; i < nums.length; i++) expect(nums[i]).toBe(nums[i - 1] + 10);
    const issues = lintNC(gen.text, { generated: true });
    expect(issues.filter((i) => i.level === "error")).toEqual([]);
    expect(gen.summary.errors).toBe(0);
    expect(gen.summary.arcsOk).toBe(true);
  });

  it("usa G02 y G03 con arcos válidos en el simulador", () => {
    const gen = generateNC(DEMO_PROFILE, defaultGenParams(DEMO_PROFILE), f2);
    expect(gen.text).toMatch(/G02 /);
    expect(gen.text).toMatch(/G03 /);
    const sim = simulate(gen.text);
    const arcs = sim.blocks.filter((b) => b.g === 2 || b.g === 3);
    expect(arcs.length).toBeGreaterThan(1);
    for (const b of arcs) {
      expect(b.r).not.toBeNull();
      const chord = chordMm(b.startZ!, b.startX!, b.endZ!, b.endX!);
      expect(chord).toBeLessThan(2 * Math.abs(b.r!));
      expect(b.points.length).toBeGreaterThan(2);
    }
  });

  it("deja holgura no negativa frente al perfil con F2 activo", () => {
    const gen = generateNC(DEMO_PROFILE, defaultGenParams(DEMO_PROFILE), f2);
    expect(gen.summary.minClearance).toBeGreaterThan(-0.05);
  });

  it("normaliza el perfil de Z mayor a Z menor", () => {
    const pts = normalizeProfile([
      { z: 10, x: 100 },
      { z: 40, x: 120 },
    ]);
    expect(pts[0].z).toBe(40);
  });
});
