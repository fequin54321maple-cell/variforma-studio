import { chordMm } from "./arc";
import { applyF2, type F2Settings } from "./f2";
import { formatNcVal } from "./format";
import { lintCounts, lintNC } from "./lint";
import {
  compensatedPath,
  distToProfile,
  normalizeProfile,
  profileBounds,
  samplePath,
  type PathSeg,
  type ProfilePt,
} from "./profile";
import { simulate } from "./simulate";

export interface LipSpec {
  zStart: number;
  zEnd: number;
  dia: number;
  arcR: number;
}

export interface GenParams {
  oMain: number;
  oSub: number;
  name: string;
  subP0004: boolean;
  subP0000: boolean;
  subExtra: boolean;
  subExtraP: number;
  subP0010: boolean;
  useM34: boolean;
  useM36: boolean;
  spindleS: number;
  g50T0101X: number;
  g50T0101Z: number;
  g50T0205X: number;
  g50T0205Z: number;
  noseT0101: number;
  noseT0205: number;
  pass1Allow: number;
  pass1R: number;
  pass1F1: number;
  pass1F2: number;
  pass2Allow: number;
  pass2G02: number;
  pass2G03: number;
  pass2F: [number, number, number, number, number];
  pass3On: boolean;
  pass3R: number;
  pass3F1: number;
  pass3F2: number;
  pass4On: boolean;
  pass4Allow: number;
  pass4G02: number;
  pass4G03: number;
  pass4F1: number;
  pass4F2: number;
  lipManual: boolean;
  lip: LipSpec;
}

export interface GenSummary {
  errors: number;
  warnings: number;
  arcsOk: boolean;
  minClearance: number;
  blocks: number;
}

export interface GenResult {
  text: string;
  summary: GenSummary;
  error: string | null;
}

const STYLE = { hadDot: true, trailingDot: true, maxDec: 3 };

export function defaultGenParams(profile: ProfilePt[] = []): GenParams {
  const b = profileBounds(profile);
  const x = b ? b.xMax + 80 : 640;
  const z = b ? b.zMax + 20 : 210;
  const lip = deriveLip(profile, 16.8);
  return {
    oMain: 9000,
    oSub: 9001,
    name: "DEMOGEN",
    subP0004: true,
    subP0000: true,
    subExtra: false,
    subExtraP: 5,
    subP0010: true,
    useM34: false,
    useM36: true,
    spindleS: 200,
    g50T0101X: round3(x),
    g50T0101Z: round3(z),
    g50T0205X: round3(x),
    g50T0205Z: round3(lip.zStart + 16),
    noseT0101: 12,
    noseT0205: 5,
    pass1Allow: 4.5,
    pass1R: 50,
    pass1F1: 250,
    pass1F2: 800,
    pass2Allow: 0,
    pass2G02: 38.5,
    pass2G03: 24.5,
    pass2F: [350, 450, 400, 370, 1200],
    pass3On: true,
    pass3R: 16.8,
    pass3F1: 400,
    pass3F2: 600,
    pass4On: true,
    pass4Allow: 1.5,
    pass4G02: 38.5,
    pass4G03: 24.5,
    pass4F1: 400,
    pass4F2: 800,
    lipManual: false,
    lip,
  };
}

export function deriveLip(profile: ProfilePt[], arcR: number): LipSpec {
  const pts = normalizeProfile(profile);
  if (pts.length < 2) return { zStart: 78, zEnd: 42, dia: 542, arcR };
  const a = pts[pts.length - 2];
  const b = pts[pts.length - 1];
  return { zStart: a.z, zEnd: b.z, dia: Math.max(a.x, b.x), arcR };
}

function round3(v: number): number {
  return Math.round(v * 1000) / 1000;
}

function tok(letter: string, v: number): string {
  return letter + formatNcVal(v, STYLE);
}

function safeName(name: string): string {
  const s = name.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  return s || "DEMOGEN";
}

function radiusPicker(g02: number, g03: number) {
  return (_index: number, hint: 2 | 3) => (hint === 2 ? g02 : g03);
}

function nosePath(profile: ProfilePt[], noseR: number, allow: number, g02: number, g03: number): PathSeg[] {
  const contact = normalizeProfile(profile);
  return compensatedPath(contact, Math.max(0, noseR) + allow, radiusPicker(Math.max(g02, noseR + 0.4), Math.max(g03, noseR + 0.4)));
}

function lipProfile(lip: LipSpec): ProfilePt[] {
  const z0 = Math.max(lip.zStart, lip.zEnd);
  const z1 = Math.min(lip.zStart, lip.zEnd);
  const neck = Math.max(1, lip.dia - 8);
  return [
    { z: z0, x: neck },
    { z: (z0 + z1) / 2, x: lip.dia },
    { z: z1, x: lip.dia },
  ];
}

class Emitter {
  lines: string[] = [];
  n = 90;
  block(body: string, skip = false) {
    this.n += 10;
    const num = "N" + String(this.n).padStart(4, "0");
    this.lines.push((skip ? "/" : "") + num + " " + body);
  }
  raw(line: string) {
    this.lines.push(line);
  }
}

function emitPath(em: Emitter, segs: PathSeg[], feeds: number[]) {
  if (!segs.length) return;
  const start = segs[0];
  em.block("G00 " + tok("X", start.x0 + 16) + " " + tok("Z", start.z0));
  em.block("G01 " + tok("X", start.x0) + " " + tok("Z", start.z0) + " " + tok("F", feeds[0] ?? 300));
  segs.forEach((seg, i) => {
    const f = feeds[Math.min(i, feeds.length - 1)] ?? feeds[feeds.length - 1] ?? 300;
    if (seg.kind === "line") {
      em.block("G01 " + tok("X", seg.x1) + " " + tok("Z", seg.z1) + " " + tok("F", f));
    } else {
      em.block("G0" + seg.g + " " + tok("X", seg.x1) + " " + tok("Z", seg.z1) + " " + tok("R", seg.r) + " " + tok("F", f));
    }
  });
}

export function generateNC(profile: ProfilePt[], params: GenParams, f2: F2Settings): GenResult {
  const contact = normalizeProfile(profile);
  if (contact.length < 2) {
    return {
      text: "",
      error: "Marque al menos 2 puntos del perfil.",
      summary: { errors: 1, warnings: 0, arcsOk: false, minClearance: 0, blocks: 0 },
    };
  }
  const lip = params.lipManual ? params.lip : deriveLip(contact, params.pass3R);
  const em = new Emitter();
  const name = safeName(params.name);
  em.raw("       O" + String(Math.max(1, Math.round(params.oMain))));
  em.raw("       " + name);
  if (params.subP0004) em.block("M98 P0004", true);
  if (params.subP0000) em.block("M98 P0000", true);
  if (params.subExtra) em.block("M98 P" + String(Math.max(0, Math.round(params.subExtraP))).padStart(4, "0"), true);
  if (params.subP0010) em.block("M98 P0010");
  em.block("M98 P" + String(Math.max(1, Math.round(params.oSub))).padStart(4, "0"));
  em.block("M02");
  em.raw("       O" + String(Math.max(1, Math.round(params.oSub))));
  em.raw("       " + name + "S");
  em.block("M03 " + tok("S", params.spindleS));
  em.block("G30 U0. W0. P1");
  em.block("G50 " + tok("X", params.g50T0101X) + " " + tok("Z", params.g50T0101Z) + " P1");
  em.block("T0101");
  if (params.useM34) em.block("M34", true);
  em.block("G04 X0.5");

  const p1 = nosePath(contact, params.noseT0101, params.pass1Allow, params.pass1R, params.pass1R);
  emitPath(em, p1, [params.pass1F1, params.pass1F1, params.pass1F2]);
  em.block("G00 U20.");
  em.block("G00 " + tok("Z", params.g50T0101Z));

  const p2 = nosePath(contact, params.noseT0101, params.pass2Allow, params.pass2G02, params.pass2G03);
  emitPath(em, p2, params.pass2F);
  em.block("G00 U20.");

  if (params.pass3On) {
    em.block("G30 U0. W0. P1");
    em.block("G50 " + tok("X", params.g50T0205X) + " " + tok("Z", params.g50T0205Z) + " P1");
    em.block("T0205");
    const lipPts = lipProfile({ ...lip, arcR: params.pass3R });
    const p3 = nosePath(lipPts, params.noseT0205, 0, params.pass3R, params.pass3R);
    emitPath(em, p3, [params.pass3F1, params.pass3F2]);
    em.block("G00 U20.");
    if (params.useM34) em.block("M35");
  }

  if (params.pass4On) {
    em.block("G30 U0. W0. P1");
    em.block("G50 " + tok("X", params.g50T0101X) + " " + tok("Z", params.g50T0101Z) + " P1");
    em.block("T0101");
    const p4 = nosePath(contact, params.noseT0101, params.pass2Allow + params.pass4Allow, params.pass4G02, params.pass4G03);
    emitPath(em, p4, [params.pass4F1, params.pass4F2]);
  }

  em.block("G00 U5.");
  em.block("M05");
  if (params.useM36) em.block("M36", true);
  em.block("M99");
  em.raw("%");

  const text = em.lines.join("\n") + "\n";
  const summary = verifyGenerated(text, contact, params, f2);
  return { text, summary, error: null };
}

export function verifyGenerated(text: string, profile: ProfilePt[], params: GenParams, f2: F2Settings): GenSummary {
  const issues = lintNC(text, { generated: true });
  const counts = lintCounts(issues);
  const sim = simulate(text, { skipBlockDelete: false });
  let arcsOk = true;
  let minClearance = Infinity;
  const contact = normalizeProfile(profile);
  for (const b of sim.blocks) {
    if ((b.g === 2 || b.g === 3) && b.startX != null && b.startZ != null && b.endX != null && b.endZ != null) {
      const chord = chordMm(b.startZ, b.startX, b.endZ, b.endX);
      if (b.r == null || Math.abs(b.r) + 1e-6 < chord / 2) arcsOk = false;
      if (b.points.length < 3) arcsOk = false;
    }
    if (b.g !== 1 && b.g !== 2 && b.g !== 3) continue;
    const nose = b.tool === "T0205" ? params.noseT0205 : params.noseT0101;
    const target =
      b.tool === "T0205"
        ? samplePath(compensatedPath(contact, 0, () => params.pass3R))
        : samplePath(compensatedPath(contact, 0, (_i, hint) => (hint === 2 ? params.pass2G02 : params.pass2G03)));
    for (const pt of b.points || []) {
      const pose = applyF2(pt[0], pt[1], b.tool, f2);
      const dist = distToProfile(pose.zReal, pose.xCenter, target.length ? target : contact);
      const clearance = dist - (f2.enabled ? pose.noseR : nose);
      if (clearance < minClearance) minClearance = clearance;
    }
  }
  if (!isFinite(minClearance)) minClearance = 0;
  const blocks = text.split("\n").filter((ln) => /N\d+/.test(ln)).length;
  return {
    errors: counts.errors,
    warnings: counts.warnings,
    arcsOk,
    minClearance,
    blocks,
  };
}
