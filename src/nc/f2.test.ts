import { describe, expect, it } from "vitest";
import { simulate } from "./simulate";
import { applyF2, defaultNoseR, mergeToolRows, toolsInSims, DEFAULT_F2 } from "./f2";

describe("Offsets F2 y radio de nariz", () => {
  it("detecta T0101 y T0205 del demo público", () => {
    const sim = simulate(["N10 T0101", "N20 G01 X10 Z10", "N30 T0205", "N40 G01 X8 Z8"].join("\n"));
    expect(toolsInSims([sim])).toEqual(["T0101", "T0205"]);
    expect(defaultNoseR("T0101")).toBe(12);
    expect(defaultNoseR("T0205")).toBe(5);
  });

  it("en centro de nariz resta R del radio y +0.5 en X diámetro suma 0.25 en radio", () => {
    const settings = {
      ...DEFAULT_F2,
      tools: [{ tool: "T0101", noseR: 12, offsetX: 0.5, offsetZ: 1.5 }],
    };
    const p = applyF2(100, 200, "T0101", settings);
    expect(p.zReal).toBeCloseTo(101.5);
    expect(p.xCenter).toBeCloseTo(200.5);
    expect(p.xContact).toBeCloseTo(200.5 - 24);
  });

  it("invierte el signo de X cuando +X acerca al eje", () => {
    const settings = {
      ...DEFAULT_F2,
      xPositiveAway: false,
      tools: [{ tool: "T0205", noseR: 5, offsetX: 0.5, offsetZ: 0 }],
    };
    const p = applyF2(10, 80, "T0205", settings);
    expect(p.xCenter).toBeCloseTo(79.5);
    expect(p.xContact).toBeCloseTo(79.5 - 10);
  });

  it("en modo contacto el NC ya es el punto de contacto", () => {
    const settings = {
      ...DEFAULT_F2,
      coordMode: "contact" as const,
      tools: [{ tool: "T0101", noseR: 12, offsetX: 0, offsetZ: 0 }],
    };
    const p = applyF2(20, 100, "T0101", settings);
    expect(p.xContact).toBeCloseTo(100);
    expect(p.xCenter).toBeCloseTo(124);
  });

  it("conserva offsets editados al fusionar herramientas nuevas", () => {
    const rows = mergeToolRows([{ tool: "T0101", noseR: 11, offsetX: 0.2, offsetZ: -1 }], ["T0101", "T0205"]);
    expect(rows[0].noseR).toBe(11);
    expect(rows[1].tool).toBe("T0205");
    expect(rows[1].noseR).toBe(5);
  });
});
