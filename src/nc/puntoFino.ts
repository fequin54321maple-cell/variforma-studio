import { chordMm, minArcRadius } from "./arc";
import { axisTok, detectNumStyle } from "./format";
import type { SimBlock, SimResult } from "./types";

export interface PfPoint {
  z: number;
  x: number;
  snapped: boolean;
  line: number;
}

export type InsertWhere = "auto" | "sel" | "end";

export interface PfPlan {
  idx: number;
  ref: string;
  lines: string[];
  approach: boolean;
  error: string;
}

const PF_TOL = 0.02;

export function pfRound(v: number): number {
  return Math.round(v * 1000) / 1000;
}

export function distMm(z0: number, x0: number, z1: number, x1: number): number {
  return Math.hypot(z1 - z0, (x1 - x0) / 2);
}

export function defaultArcR(p1: PfPoint, p2: PfPoint): number {
  return pfRound(chordMm(p1.z, p1.x, p2.z, p2.x));
}

export function lineForPoint1(sim: SimResult, p1: PfPoint): { line: number; match: boolean; d: number } | null {
  let found: { d: number; line: number } | null = null;
  let best: { d: number; line: number } | null = null;
  for (const b of sim.blocks) {
    if (b.endX == null || b.endZ == null || !b.points || b.points.length < 2) continue;
    const d = distMm(p1.z, p1.x, b.endZ, Math.abs(b.endX));
    if (!best || d < best.d - 1e-9) best = { d, line: b.line };
    if (d <= PF_TOL) found = { d, line: b.line };
  }
  if (found) return { line: found.line, match: true, d: found.d };
  if (best) return { line: best.line, match: false, d: best.d };
  return null;
}

function endBefore(sim: SimResult, idx: number): { z: number; x: number; line: number } | null {
  let b: SimBlock | null = null;
  for (const q of sim.blocks) {
    if (q.line <= idx && q.endX != null && q.endZ != null && (!b || q.line >= b.line)) b = q;
  }
  if (!b || b.endX == null || b.endZ == null) return null;
  return { z: b.endZ, x: Math.abs(b.endX), line: b.line };
}

export function lastInsertIndex(lines: string[]): number {
  let i = lines.length;
  while (i > 0 && !lines[i - 1].trim()) i--;
  while (i > 0) {
    const t = lines[i - 1].replace(/\([^)]*\)/g, "").trim().toUpperCase();
    if (!t || t === "%" || /^\/?\s*(N\d+\s*)?M(02|2|30|99|05|5)\b/.test(t)) {
      i--;
      continue;
    }
    break;
  }
  return i;
}

function nextLineAfter(line: number, n: number): number {
  if (!line) return Math.max(0, n);
  return Math.max(0, Math.min(n, line));
}

export function planInsert(opts: {
  text: string;
  sim: SimResult;
  p1: PfPoint;
  p2: PfPoint;
  g: 0 | 1 | 2 | 3;
  r: number | null;
  major: boolean;
  f: number | null;
  where: InsertWhere;
  selLine: number;
  autoNumber: boolean;
}): PfPlan {
  const lines = opts.text.split("\n");
  let idx: number;
  let ref = "";
  if (opts.where === "end") {
    idx = lastInsertIndex(lines);
    ref = "antes de M05/M99/M30";
  } else if (opts.where === "sel" && opts.selLine) {
    idx = nextLineAfter(opts.selLine, lines.length);
    ref = "después de L" + opts.selLine;
  } else {
    const hit = lineForPoint1(opts.sim, opts.p1);
    if (hit && hit.match) {
      idx = nextLineAfter(hit.line, lines.length);
      ref = "después de L" + hit.line + " (termina en P1)";
    } else if (opts.selLine) {
      idx = nextLineAfter(opts.selLine, lines.length);
      ref = "después de L" + opts.selLine;
    } else if (hit) {
      idx = nextLineAfter(hit.line, lines.length);
      ref = "después de L" + hit.line;
    } else {
      idx = lastInsertIndex(lines);
      ref = "al final";
    }
  }
  idx = Math.max(0, Math.min(lines.length, idx));
  const style = detectNumStyle(lines[Math.max(0, idx - 1)] || lines[0] || "X0. Z0.");
  const prev = endBefore(opts.sim, idx);
  const needApproach = !prev || distMm(prev.z, prev.x, opts.p1.z, opts.p1.x) > PF_TOL;
  const out: string[] = [];
  const prefix = (body: string, n: number | null) => (opts.autoNumber && n != null ? "N" + String(n).padStart(4, "0") + "  " + body : body);
  let nextN: number | null = null;
  if (opts.autoNumber) {
    const prevLine = lines[Math.max(0, idx - 1)] || "";
    const m = prevLine.match(/N(\d+)/i);
    nextN = m ? parseInt(m[1], 10) + 1 : 10;
  }
  if (needApproach) {
    out.push(prefix("G00 " + axisTok("X", opts.p1.x, style) + " " + axisTok("Z", opts.p1.z, style), nextN));
    if (nextN != null) nextN += 1;
  }
  let s = "G0" + opts.g + " " + axisTok("X", opts.p2.x, style) + " " + axisTok("Z", opts.p2.z, style);
  let err = "";
  if (opts.g === 2 || opts.g === 3) {
    let rr = opts.r;
    if (rr == null) rr = defaultArcR(opts.p1, opts.p2);
    if (opts.major) rr = -Math.abs(rr);
    const half = minArcRadius(opts.p1.z, opts.p1.x, opts.p2.z, opts.p2.x);
    if (!isFinite(rr) || Math.abs(rr) < 1e-9) err = "R no válido";
    else if (Math.abs(rr) < half - 1e-6) err = "R debe ser al menos " + pfRound(half) + " (la mitad de la distancia)";
    else s += " " + axisTok("R", rr, style);
  }
  if (opts.f != null) {
    if (!isFinite(opts.f) || opts.f <= 0) err = err || "F no válido";
    else s += " F" + String(Math.round(opts.f));
  }
  out.push(prefix(s, nextN));
  return { idx, ref, lines: out, approach: needApproach, error: err };
}

export function applyInsert(text: string, plan: PfPlan): string {
  if (plan.error) return text;
  const lines = text.split("\n");
  lines.splice(plan.idx, 0, ...plan.lines);
  return lines.join("\n");
}

export type SnapKind = "endpoint" | "midpoint" | "segment";

export interface SnapHit {
  z: number;
  x: number;
  line: number;
  kind: SnapKind;
  dpx: number;
}

function screenOfPoint(
  screenOf: (pz: number, px: number) => [number, number],
  z: number,
  x: number,
): [number, number] {
  return screenOf(z, x);
}

/** Imán de Punto fino: extremos, puntos medios y el propio tramo. */
export function snapPath(
  sim: SimResult,
  screenOf: (pz: number, px: number) => [number, number],
  tapSx: number,
  tapSy: number,
  limitPx: number,
): SnapHit | null {
  let bestEnd: SnapHit | null = null;
  let bestMid: SnapHit | null = null;
  let bestSeg: SnapHit | null = null;

  const consider = (bucket: "end" | "mid" | "seg", z: number, x: number, line: number, kind: SnapKind) => {
    const [sx, sy] = screenOfPoint(screenOf, z, x);
    const d = Math.hypot(sx - tapSx, sy - tapSy);
    if (d > limitPx) return;
    const hit: SnapHit = { z, x, line, kind, dpx: d };
    if (bucket === "end") {
      if (!bestEnd || d < bestEnd.dpx) bestEnd = hit;
    } else if (bucket === "mid") {
      if (!bestMid || d < bestMid.dpx) bestMid = hit;
    } else if (!bestSeg || d < bestSeg.dpx) bestSeg = hit;
  };

  for (const b of sim.blocks) {
    const pts = b.points || [];
    if (pts.length < 2) continue;
    consider("end", pts[0][0], pts[0][1], b.line, "endpoint");
    consider("end", pts[pts.length - 1][0], pts[pts.length - 1][1], b.line, "endpoint");
    for (let i = 1; i < pts.length; i++) {
      const z0 = pts[i - 1][0];
      const x0 = pts[i - 1][1];
      const z1 = pts[i][0];
      const x1 = pts[i][1];
      consider("mid", (z0 + z1) / 2, (x0 + x1) / 2, b.line, "midpoint");
      const a = screenOf(z0, x0);
      const c = screenOf(z1, x1);
      const vx = c[0] - a[0];
      const vy = c[1] - a[1];
      const ll = vx * vx + vy * vy;
      const u = ll < 1e-12 ? 0 : Math.max(0, Math.min(1, ((tapSx - a[0]) * vx + (tapSy - a[1]) * vy) / ll));
      consider("seg", z0 + (z1 - z0) * u, x0 + (x1 - x0) * u, b.line, "segment");
    }
  }

  return bestEnd || bestMid || bestSeg;
}

export function touchSnapRadiusPx(): number {
  return 20;
}

export function mouseSnapRadiusPx(): number {
  return 10;
}
