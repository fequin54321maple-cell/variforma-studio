import { describe, expect, it } from "vitest";
import { arcCenter, chordMm, minArcRadius, sampleArcDia } from "./arc";

describe("geometría de arcos en modo diámetro", () => {
  it("calcula la cuerda con X/2", () => {
    // ΔX diámetro 10 → radio 5; ΔZ 0 → cuerda 5
    expect(chordMm(0, 100, 0, 110)).toBeCloseTo(5, 6);
    expect(minArcRadius(0, 100, 0, 110)).toBeCloseTo(2.5, 6);
  });

  it("rechaza R menor que la mitad de la cuerda", () => {
    expect(arcCenter(0, 0, 0, 10, 4, true)).toBeNull();
    const bad = sampleArcDia(10, 100, 10, 120, 4, true, null, null);
    expect(bad.note).toMatch(/inválido/);
  });

  it("muestrea un G02 válido del demo y termina en el punto final", () => {
    const r = sampleArcDia(187.337, 553.75, 186.826, 553.79, 6.5, true, null, null);
    expect(r.note).toBeNull();
    const last = r.pts[r.pts.length - 1];
    expect(last[0]).toBeCloseTo(186.826, 3);
    expect(last[1]).toBeCloseTo(553.79, 3);
    expect(r.pts.length).toBeGreaterThan(4);
  });

  it("R negativo invierte el centro (arco >180°)", () => {
    const minor = sampleArcDia(0, 100, 10, 100, 20, true, null, null);
    const major = sampleArcDia(0, 100, 10, 100, -20, true, null, null);
    expect(minor.pts.length).toBeGreaterThan(2);
    expect(major.pts.length).toBeGreaterThan(minor.pts.length);
  });
});
