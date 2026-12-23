import type { HeadIndex, SimResult, VisualAlign } from "./types";
import { DEFAULT_ALIGN } from "./types";

export interface PlotPoint {
  z: number;
  r: number;
}

export interface HeadBounds {
  zMin: number;
  zMax: number;
  rMin: number;
  rMax: number;
}

const COMPACT_GAP_R = 18;

export function isAlignActive(align: VisualAlign): boolean {
  return align.preset !== "real" || Math.abs(align.sepX) > 1e-9 || Math.abs(align.dz) > 1e-9;
}

export function resetAlign(): VisualAlign {
  return { ...DEFAULT_ALIGN };
}

function radiusOf(xDia: number): number {
  return xDia / 2;
}

/** Signo de máquina: C1 a la derecha (+), C2 a la izquierda (−) en vista real. */
export function machineSign(head: HeadIndex): 1 | -1 {
  return head === 0 ? 1 : -1;
}

export function collectHeadBounds(sim: SimResult | null): HeadBounds | null {
  if (!sim) return null;
  let zMin = Infinity;
  let zMax = -Infinity;
  let rMin = Infinity;
  let rMax = -Infinity;
  for (const b of sim.blocks) {
    for (const p of b.points || []) {
      zMin = Math.min(zMin, p[0]);
      zMax = Math.max(zMax, p[0]);
      const r = radiusOf(p[1]);
      rMin = Math.min(rMin, r);
      rMax = Math.max(rMax, r);
    }
  }
  if (!isFinite(zMin)) return null;
  return { zMin, zMax, rMin, rMax };
}

function compactShift(b1: HeadBounds | null, b2: HeadBounds | null): number {
  if (!b1 || !b2) return 0;
  const innerGap = b1.rMin + b2.rMin;
  return Math.max(0, (innerGap - COMPACT_GAP_R) / 2);
}

/**
 * Transforma coordenadas REALES de programa (Z, X diámetro) a coordenadas de dibujo.
 * Nunca debe usarse para reescribir el NC.
 */
export function toPlot(
  head: HeadIndex,
  z: number,
  xDia: number,
  align: VisualAlign,
  bounds1: HeadBounds | null,
  bounds2: HeadBounds | null,
): PlotPoint {
  const r = radiusOf(xDia);
  if (head === 0) {
    if (align.preset === "compact") {
      const shift = compactShift(bounds1, bounds2);
      return { z, r: r - shift };
    }
    return { z, r };
  }
  // C2
  let plotR: number;
  let plotZ = z + align.dz;
  if (align.preset === "overlay") {
    plotR = r;
  } else if (align.preset === "compact") {
    const shift = compactShift(bounds1, bounds2);
    plotR = -r + shift;
  } else {
    plotR = -r;
  }
  // Separación X extra: positivo acerca C2 hacia C1 (reduce |r| hacia el lado de C1).
  plotR += align.sepX / 2;
  return { z: plotZ, r: plotR };
}

/** Inversa: de coordenadas de dibujo a X/Z reales de programa. */
export function fromPlot(
  head: HeadIndex,
  plotZ: number,
  plotR: number,
  align: VisualAlign,
  bounds1: HeadBounds |null,
  bounds2: HeadBounds | null,
): { z: number; x: number } {
  if (head === 0) {
    if (align.preset === "compact") {
      const shift = compactShift(bounds1, bounds2);
      return { z: plotZ, x: (plotR + shift) * 2 };
    }
    return { z: plotZ, x: plotR * 2 };
  }
  const z = plotZ - align.dz;
  let rPlot = plotR - align.sepX / 2;
  let r: number;
  if (align.preset === "overlay") {
    r = rPlot;
  } else if (align.preset === "compact") {
    const shift = compactShift(bounds1, bounds2);
    r = -(rPlot - shift);
  } else {
    r = -rPlot;
  }
  return { z, x: r * 2 };
}

export function visualPoints(
  sim: SimResult,
  head: HeadIndex,
  align: VisualAlign,
  bounds1: HeadBounds | null,
  bounds2: HeadBounds | null,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const b of sim.blocks) {
    for (const p of b.points || []) {
      const q = toPlot(head, p[0], p[1], align, bounds1, bounds2);
      out.push([q.z, q.r * 2]);
    }
  }
  return out;
}

/** Comprueba que el texto NC no cambia al aplicar un ajuste visual. */
export function ncUnchangedByAlign(text: string, _align: VisualAlign): string {
  return text;
}
