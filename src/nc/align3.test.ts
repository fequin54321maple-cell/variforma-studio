import { describe, expect, it } from "vitest";
import { formatAlign3Summary, solveAlign3, type Align3Pair } from "./align3";
import { imageToMachine, machineToImage, type PlanoCalib, DEFAULT_CALIB } from "./plano";

const W = 1000;
const H = 700;

const IMG = [
  { x: 120, y: 520 },
  { x: 860, y: 480 },
  { x: 300, y: 140 },
];

function baseCalib(patch: Partial<PlanoCalib>): PlanoCalib {
  return { ...DEFAULT_CALIB, pxPerMm: 2.5, originPx: 40, originPy: 650, z0: 75, x0: 410, imgW: W, imgH: H, ...patch };
}

function pairsFrom(calib: PlanoCalib, img = IMG): Align3Pair[] {
  return img.map((p) => ({ img: p, mach: imageToMachine(calib, p.x, p.y) }));
}

function expectMaps(calib: PlanoCalib, pairs: Align3Pair[], tol = 1e-6) {
  for (const p of pairs) {
    const m = imageToMachine(calib, p.img.x, p.img.y);
    expect(Math.abs(m.z - p.mach.z)).toBeLessThan(tol);
    expect(Math.abs(m.x - p.mach.x)).toBeLessThan(tol);
    const back = machineToImage(calib, p.mach.z, p.mach.x);
    expect(Math.hypot(back.x - p.img.x, back.y - p.img.y)).toBeLessThan(tol * 10);
  }
}

describe("solveAlign3", () => {
  it("traslación + escala exacta", () => {
    const pairs = pairsFrom(baseCalib({}));
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rmsMm).toBeLessThan(1e-6);
    expect(r.pxPerMm).toBeCloseTo(2.5, 6);
    expect(r.rotDeg).toBeCloseTo(0, 6);
    expect(r.flipH).toBe(false);
    expect(r.flipV).toBe(false);
    expectMaps(r.calib!, pairs);
  });

  it("foto girada 7°", () => {
    const pairs = pairsFrom(baseCalib({ rotDeg: 7 }));
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rmsMm).toBeLessThan(1e-6);
    expect(r.rotDeg).toBeCloseTo(7, 5);
    expectMaps(r.calib!, pairs);
  });

  it("foto girada -32° con otra escala", () => {
    const pairs = pairsFrom(baseCalib({ rotDeg: -32, pxPerMm: 0.8 }));
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rotDeg).toBeCloseTo(-32, 5);
    expect(r.pxPerMm).toBeCloseTo(0.8, 6);
    expectMaps(r.calib!, pairs);
  });

  it("flip horizontal", () => {
    const pairs = pairsFrom(baseCalib({ flipH: true, rotDeg: 3 }));
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rmsMm).toBeLessThan(1e-6);
    expect(r.flipH).toBe(true);
    expect(r.flipV).toBe(false);
    expect(r.mirrored).toBe(true);
    expectMaps(r.calib!, pairs);
  });

  it("flip vertical", () => {
    const pairs = pairsFrom(baseCalib({ flipV: true, rotDeg: -4 }));
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rmsMm).toBeLessThan(1e-6);
    expect(r.flipV).toBe(true);
    expect(r.flipH).toBe(false);
    expectMaps(r.calib!, pairs);
  });

  it("ambos flips equivalen a giro de 180°", () => {
    const pairs = pairsFrom(baseCalib({ flipV: true, flipH: true }));
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rmsMm).toBeLessThan(1e-6);
    expectMaps(r.calib!, pairs);
  });

  it("modo horizontal 0° ignora giro pequeño y mantiene rotDeg 0", () => {
    const pairs = pairsFrom(baseCalib({}));
    const r = solveAlign3(pairs, { imgW: W, imgH: H, keepHorizontal: true });
    expect(r.ok).toBe(true);
    expect(r.rotDeg).toBe(0);
    expect(r.rmsMm).toBeLessThan(1e-6);
  });

  it("modo horizontal 0° con volteo vertical", () => {
    const pairs = pairsFrom(baseCalib({ flipV: true }));
    const r = solveAlign3(pairs, { imgW: W, imgH: H, keepHorizontal: true });
    expect(r.ok).toBe(true);
    expect(r.rotDeg).toBe(0);
    expect(r.flipV).toBe(true);
    expect(r.rmsMm).toBeLessThan(1e-6);
    expectMaps(r.calib!, pairs);
  });

  it("modo horizontal 0° con foto girada 7° da error pequeño pero no cero", () => {
    const pairs = pairsFrom(baseCalib({ rotDeg: 7 }));
    const r = solveAlign3(pairs, { imgW: W, imgH: H, keepHorizontal: true });
    expect(r.ok).toBe(true);
    expect(r.rotDeg).toBe(0);
    expect(r.rmsMm).toBeGreaterThan(1);
    expect(Number.isFinite(r.rmsMm)).toBe(true);
  });

  it("reporta RMS cuando los toques tienen error", () => {
    const pairs = pairsFrom(baseCalib({}));
    pairs[2] = { ...pairs[2], mach: { z: pairs[2].mach.z + 1.2, x: pairs[2].mach.x } };
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rmsMm).toBeGreaterThan(0.1);
    expect(r.rmsMm).toBeLessThan(1.2);
    expect(formatAlign3Summary(r)).toMatch(/Ajuste listo · Error: .* mm · Giro: /);
  });

  it("puntos colineales: sin NaN", () => {
    const line = [
      { x: 100, y: 100 },
      { x: 300, y: 200 },
      { x: 500, y: 300 },
    ];
    const pairs = pairsFrom(baseCalib({ rotDeg: 5 }), line);
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(Number.isFinite(r.rmsMm)).toBe(true);
    expect(r.collinear).toBe(true);
    expect(r.flipH).toBe(false);
    expect(r.flipV).toBe(false);
    expectMaps(r.calib!, pairs, 1e-5);
  });

  it("puntos degenerados repetidos: falla segura sin NaN", () => {
    const same = { x: 10, y: 10 };
    const r = solveAlign3(
      [
        { img: same, mach: { z: 1, x: 2 } },
        { img: same, mach: { z: 5, x: 2 } },
        { img: same, mach: { z: 9, x: 8 } },
      ],
      { imgW: W, imgH: H },
    );
    expect(r.ok).toBe(false);
    expect(r.calib).toBeNull();
    expect(Number.isNaN(r.rmsMm)).toBe(false);
  });

  it("menos de 2 puntos o valores no finitos: falla segura", () => {
    expect(solveAlign3([], { imgW: W, imgH: H }).ok).toBe(false);
    expect(solveAlign3([{ img: { x: 1, y: 1 }, mach: { z: 1, x: 1 } }], { imgW: W, imgH: H }).ok).toBe(false);
    const r = solveAlign3(
      [
        { img: { x: NaN, y: 1 }, mach: { z: 1, x: 1 } },
        { img: { x: 5, y: 1 }, mach: { z: Infinity, x: 1 } },
      ],
      { imgW: W, imgH: H },
    );
    expect(r.ok).toBe(false);
  });

  it("2 puntos: resuelve similitud sin espejo", () => {
    const pairs = pairsFrom(baseCalib({ rotDeg: 12 })).slice(0, 2);
    const r = solveAlign3(pairs, { imgW: W, imgH: H });
    expect(r.ok).toBe(true);
    expect(r.rmsMm).toBeLessThan(1e-6);
    expect(r.rotDeg).toBeCloseTo(12, 5);
    expect(r.warnings.length).toBeGreaterThan(0);
  });
});
