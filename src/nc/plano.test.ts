import { describe, expect, it } from "vitest";
import { calibAlignedToPath, defaultCalibForImage, imageToMachine, machineToImage, pxPerMmFromSpan } from "./plano";
import { applyWizardScale, applyWizardX0, applyWizardZ0, detectBaseAndAxis } from "./planoWizard";
import { isQuotaError } from "../store/plano";

describe("Calibración de plano", () => {
  it("calcula px/mm con dos puntos y una cota real", () => {
    expect(pxPerMmFromSpan({ x: 10, y: 10 }, { x: 110, y: 10 }, 50)).toBeCloseTo(2);
    expect(pxPerMmFromSpan({ x: 0, y: 0 }, { x: 0, y: 0 }, 10)).toBeNull();
  });

  it("el origen marcado queda en Z=0 X=0 y el ida/vuelta cierra", () => {
    const calib = defaultCalibForImage(400, 200, 200);
    calib.originPx = 80;
    calib.originPy = 150;
    calib.z0 = 0;
    calib.x0 = 0;
    const origin = imageToMachine(calib, 80, 150);
    expect(origin.z).toBeCloseTo(0);
    expect(origin.x).toBeCloseTo(0);
    const mach = imageToMachine(calib, 180, 50);
    const back = machineToImage(calib, mach.z, mach.x);
    expect(back.x).toBeCloseTo(180);
    expect(back.y).toBeCloseTo(50);
  });

  it("voltear horizontal invierte +Z y voltear vertical invierte el radio", () => {
    const calib = defaultCalibForImage(100, 100, 100);
    calib.originPx = 50;
    calib.originPy = 50;
    calib.pxPerMm = 1;
    calib.z0 = 0;
    calib.x0 = 0;
    const right = imageToMachine(calib, 60, 50);
    expect(right.z).toBeGreaterThan(0);
    calib.flipH = true;
    const flipped = imageToMachine(calib, 60, 50);
    expect(flipped.z).toBeLessThan(0);
    calib.flipH = false;
    const up = imageToMachine(calib, 50, 40);
    expect(up.x).toBeGreaterThan(0);
    calib.flipV = true;
    const down = imageToMachine(calib, 50, 40);
    expect(down.x).toBeLessThan(0);
  });

  it("centra el plano sobre el recorrido Z/X y deja el origen bloqueado", () => {
    const calib = calibAlignedToPath(400, 200, 20, 220, 0, 400);
    const left = imageToMachine(calib, 0, 200);
    const right = imageToMachine(calib, 400, 200);
    const top = imageToMachine(calib, 0, 0);
    expect(left.z).toBeLessThanOrEqual(20);
    expect(right.z).toBeGreaterThanOrEqual(220);
    expect(left.x).toBeLessThanOrEqual(0);
    expect(top.x).toBeGreaterThanOrEqual(400);
    expect((left.z + right.z) / 2).toBeCloseTo(120);
    expect((left.x + top.x) / 2).toBeCloseTo(200);
    expect(calib.locked).toBe(true);
  });

  it("el asistente de 3 pasos calcula px/mm y deja Z=0 y X=0 en las líneas tocadas", () => {
    const calib = defaultCalibForImage(200, 100, 200);
    const scaled = applyWizardScale(calib, { x: 10, y: 10 }, { x: 110, y: 10 }, 50);
    expect(scaled?.pxPerMm).toBeCloseTo(2);
    const withZ = applyWizardZ0(scaled!, { x: 20, y: 40 });
    const withX = applyWizardX0(withZ, { x: 20, y: 80 });
    const base = imageToMachine(withX, 20, 10);
    const axis = imageToMachine(withX, 60, 80);
    expect(base.z).toBeCloseTo(0);
    expect(axis.x).toBeCloseTo(0);
  });

  it("auto-detecta una base vertical y un eje horizontal", () => {
    const w = 40;
    const h = 30;
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 0; y < h; y++) {
      const i = (y * w + 6) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    for (let x = 0; x < w; x++) {
      const i = (22 * w + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 0;
    }
    const guess = detectBaseAndAxis(data, w, h);
    expect(guess?.basePx).toBe(6);
    expect(guess?.axisPy).toBe(22);
  });

  it("reconoce QuotaExceededError", () => {
    expect(isQuotaError({ name: "QuotaExceededError" })).toBe(true);
    expect(isQuotaError(new Error("otro"))).toBe(false);
  });
});
