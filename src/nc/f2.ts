import { toolRole } from "./parse";
import type { SimResult } from "./types";

export type CoordMode = "nose" | "contact";

export interface ToolOffset {
  tool: string;
  noseR: number;
  offsetX: number;
  offsetZ: number;
}

export interface F2Settings {
  enabled: boolean;
  coordMode: CoordMode;
  xPositiveAway: boolean;
  showProgrammed: boolean;
  showContact: boolean;
  showRoller: boolean;
  showRefCircles: boolean;
  tools: ToolOffset[];
}

export interface F2Pose {
  zProg: number;
  xProg: number;
  zReal: number;
  xCenter: number;
  xContact: number;
  noseR: number;
  tool: string | null;
}

export const DEFAULT_F2: F2Settings = {
  enabled: true,
  coordMode: "nose",
  xPositiveAway: true,
  showProgrammed: true,
  showContact: true,
  showRoller: true,
  showRefCircles: false,
  tools: [],
};

export function defaultNoseR(tool: string): number {
  const key = tool.toUpperCase().replace(/\s+/g, "");
  if (key === "T0101" || key === "T01" || key === "T1") return 12;
  if (key === "T0205" || key === "T05" || key === "T5") return 5;
  const role = toolRole(tool);
  if (role === "forming") return 12;
  if (role === "flanging") return 5;
  return 0;
}

export function blankTool(tool: string): ToolOffset {
  return { tool, noseR: defaultNoseR(tool), offsetX: 0, offsetZ: 0 };
}

export function toolsInSims(sims: Array<SimResult | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const sim of sims) {
    if (!sim) continue;
    for (const b of sim.blocks) {
      const t = (b.tool || "").trim();
      if (!t || seen.has(t)) continue;
      seen.add(t);
      out.push(t);
    }
  }
  return out;
}

export function mergeToolRows(existing: ToolOffset[], tools: string[]): ToolOffset[] {
  const byName = new Map(existing.map((r) => [r.tool, r]));
  const names = tools.length ? tools : existing.map((r) => r.tool);
  const out: ToolOffset[] = [];
  const used = new Set<string>();
  for (const tool of names) {
    if (used.has(tool)) continue;
    used.add(tool);
    out.push(byName.get(tool) ? { ...byName.get(tool)! } : blankTool(tool));
  }
  for (const row of existing) {
    if (!used.has(row.tool)) out.push({ ...row });
  }
  return out;
}

export function toolRow(settings: F2Settings, tool: string | null | undefined): ToolOffset {
  if (!tool) return { tool: "", noseR: 0, offsetX: 0, offsetZ: 0 };
  return settings.tools.find((r) => r.tool === tool) || blankTool(tool);
}

/** Aplica radio de nariz y offsets F2. X está en diámetro. */
export function applyF2(
  z: number,
  xDia: number,
  tool: string | null | undefined,
  settings: F2Settings,
): F2Pose {
  const row = toolRow(settings, tool);
  const r = settings.enabled ? Math.max(0, row.noseR) : 0;
  const sign = settings.xPositiveAway ? 1 : -1;
  const xOff = settings.enabled ? sign * row.offsetX : 0;
  const zOff = settings.enabled ? row.offsetZ : 0;
  const zReal = z + zOff;
  const xShifted = xDia + xOff;
  let xCenter: number;
  let xContact: number;
  if (!settings.enabled || settings.coordMode === "contact") {
    xContact = xShifted;
    xCenter = xShifted + 2 * r;
  } else {
    xCenter = xShifted;
    xContact = xShifted - 2 * r;
  }
  return {
    zProg: z,
    xProg: xDia,
    zReal,
    xCenter,
    xContact,
    noseR: r,
    tool: tool || null,
  };
}

export function contactPoint(z: number, xDia: number, tool: string | null | undefined, settings: F2Settings): [number, number] {
  const p = applyF2(z, xDia, tool, settings);
  return [p.zReal, p.xContact];
}

export function centerPoint(z: number, xDia: number, tool: string | null | undefined, settings: F2Settings): [number, number] {
  const p = applyF2(z, xDia, tool, settings);
  return [p.zReal, p.xCenter];
}
