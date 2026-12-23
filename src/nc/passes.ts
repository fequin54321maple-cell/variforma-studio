import { toolRow, type F2Settings } from "./f2";
import type { SimBlock, SimResult } from "./types";

export const PASS_COLORS = ["#ea580c", "#dc2626", "#16a34a", "#2563eb"] as const;

export interface CutPass {
  pass: number;
  color: string;
  tool: string;
  blocks: SimBlock[];
  zMin: number;
  zMax: number;
  xMin: number;
  xMax: number;
}

export interface PassLegendRow {
  pass: number;
  color: string;
  tool: string;
  noseR: number;
  zMin: number;
  zMax: number;
  xMin: number;
  xMax: number;
  offsetX: number;
  offsetZ: number;
}

function isCut(block: SimBlock): boolean {
  return !!block.points && block.points.length >= 2 && (block.g === 1 || block.g === 2 || block.g === 3);
}

/** Agrupa tramos G01/G02/G03 consecutivos. Un rápido, un G30 o un cambio de herramienta cierra la pasada. */
export function cuttingPasses(sim: SimResult | null | undefined): CutPass[] {
  if (!sim) return [];
  const groups: SimBlock[][] = [];
  let current: SimBlock[] = [];
  const flush = () => {
    if (!current.length) return;
    groups.push(current);
    current = [];
  };
  for (const block of sim.blocks) {
    if (isCut(block)) current.push(block);
    else flush();
  }
  flush();
  return groups.map((blocks, i) => {
    let zMin = Infinity;
    let zMax = -Infinity;
    let xMin = Infinity;
    let xMax = -Infinity;
    let tool = "";
    for (const block of blocks) {
      if (!tool && block.tool) tool = block.tool;
      for (const pt of block.points) {
        zMin = Math.min(zMin, pt[0]);
        zMax = Math.max(zMax, pt[0]);
        xMin = Math.min(xMin, pt[1]);
        xMax = Math.max(xMax, pt[1]);
      }
    }
    const pass = i + 1;
    return {
      pass,
      color: PASS_COLORS[(pass - 1) % PASS_COLORS.length],
      tool: tool || "—",
      blocks,
      zMin: isFinite(zMin) ? zMin : 0,
      zMax: isFinite(zMax) ? zMax : 0,
      xMin: isFinite(xMin) ? xMin : 0,
      xMax: isFinite(xMax) ? xMax : 0,
    };
  });
}

export function passIndexByBlockId(sim: SimResult | null | undefined): Map<number, CutPass> {
  const map = new Map<number, CutPass>();
  for (const pass of cuttingPasses(sim)) {
    for (const block of pass.blocks) map.set(block.id, pass);
  }
  return map;
}

export function passLegend(sim: SimResult | null | undefined, f2: F2Settings): PassLegendRow[] {
  return cuttingPasses(sim).map((pass) => {
    const row = toolRow(f2, pass.tool === "—" ? null : pass.tool);
    return {
      pass: pass.pass,
      color: pass.color,
      tool: pass.tool,
      noseR: row.noseR,
      zMin: pass.zMin,
      zMax: pass.zMax,
      xMin: pass.xMin,
      xMax: pass.xMax,
      offsetX: row.offsetX,
      offsetZ: row.offsetZ,
    };
  });
}

export function workZoneBounds(sim: SimResult | null | undefined): { zMin: number; zMax: number; xMin: number; xMax: number } | null {
  const passes = cuttingPasses(sim);
  if (!passes.length) return null;
  let zMin = Infinity;
  let zMax = -Infinity;
  let xMin = Infinity;
  let xMax = -Infinity;
  for (const pass of passes) {
    zMin = Math.min(zMin, pass.zMin);
    zMax = Math.max(zMax, pass.zMax);
    xMin = Math.min(xMin, pass.xMin);
    xMax = Math.max(xMax, pass.xMax);
  }
  if (!isFinite(zMin)) return null;
  const zPad = Math.max(8, (zMax - zMin) * 0.08);
  const xPad = Math.max(8, (xMax - xMin) * 0.08);
  return { zMin: zMin - zPad, zMax: zMax + zPad, xMin: Math.max(0, xMin - xPad), xMax: xMax + xPad };
}
