import { describe, expect, it } from "vitest";
import { lintNC } from "./lint";
import { renumberN } from "./format";
import { DEMO_ONE_TEXT } from "../demos";

describe("verificador NC", () => {
  it("el demo público de 1 cabeza no tiene errores de arco", () => {
    const issues = lintNC(DEMO_ONE_TEXT);
    expect(issues.filter((i) => i.code === "ARC_R_TOO_SMALL")).toEqual([]);
    expect(issues.some((i) => i.code === "G50_CHANGED")).toBe(true);
  });

  it("marca bloques sin N", () => {
    const issues = lintNC("O9000\nDEMO\nG00 X10. Z10.\nM30\n");
    expect(issues.some((i) => i.code === "BLOCK_MISSING_N")).toBe(true);
  });

  it("marca G02 con R menor que la mitad de la cuerda en diámetro", () => {
    const text = ["O1", "N10 G50 X100. Z50.", "N20 G00 X100. Z10.", "N30 G02 X120. Z10. R2.", "N40 M30"].join("\n");
    const issues = lintNC(text);
    expect(issues.some((i) => i.code === "ARC_R_TOO_SMALL")).toBe(true);
  });

  it("acepta G02 con R suficiente", () => {
    const text = ["O1", "N10 G50 X100. Z50.", "N20 G00 X100. Z10.", "N30 G02 X120. Z10. R6.", "N40 M30"].join("\n");
    const issues = lintNC(text);
    expect(issues.filter((i) => i.code === "ARC_R_TOO_SMALL")).toEqual([]);
  });

  it("detecta letra O dentro de un número y doble punto", () => {
    const issues = lintNC("O1\nN10 G01 Z168.O\nN20 X397.5.\n");
    expect(issues.some((i) => i.code === "LETTER_O_IN_NUMBER")).toBe(true);
    expect(issues.some((i) => i.code === "DOUBLE_DECIMAL_POINT")).toBe(true);
  });

  it("renumera N conservando el prefijo /", () => {
    const r = renumberN("       O9000\n       COPA\n/N0030 M98 P0004\nN0080  M02\n", { addMissing: false });
    expect(r.text).toMatch(/\/N0030/);
    expect(r.changed).toBeGreaterThan(0);
  });
});
