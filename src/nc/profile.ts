import { arcCenter, chordMm, sampleArcDia } from "./arc";

export interface ProfilePt {
  z: number;
  x: number;
}

export interface Zr {
  z: number;
  r: number;
}

export interface PathSeg {
  kind: "line" | "arc";
  z0: number;
  x0: number;
  z1: number;
  x1: number;
  r: number;
  g: 1 | 2 | 3;
}

export const DEMO_PROFILE: ProfilePt[] = [
  { z: 188, x: 460 },
  { z: 150, x: 460 },
  { z: 96, x: 518 },
  { z: 78, x: 528 },
  { z: 42, x: 542 },
];

export function cloneProfile(pts: ProfilePt[]): ProfilePt[] {
  return pts.map((p) => ({ z: p.z, x: p.x }));
}

/** Ordena el perfil de Z mayor a Z menor, que es el sentido de corte del generador. */
export function normalizeProfile(pts: ProfilePt[]): ProfilePt[] {
  const clean: ProfilePt[] = [];
  for (const p of pts) {
    if (!isFinite(p.z) || !isFinite(p.x)) continue;
    const prev = clean[clean.length - 1];
    if (prev && Math.hypot(p.z - prev.z, (p.x - prev.x) / 2) < 1e-6) continue;
    clean.push({ z: p.z, x: p.x });
  }
  if (clean.length >= 2 && clean[clean.length - 1].z > clean[0].z) clean.reverse();
  return clean;
}

function toZr(pts: ProfilePt[]): Zr[] {
  return pts.map((p) => ({ z: p.z, r: p.x / 2 }));
}

function fromZr(p: Zr): ProfilePt {
  return { z: p.z, x: p.r * 2 };
}

function norm(dz: number, dr: number): Zr {
  const L = Math.hypot(dz, dr) || 1;
  return { z: dz / L, r: dr / L };
}

/** Normal exterior: al avanzar hacia Z menor, +radio se aleja del eje. */
export function outwardNormal(a: Zr, b: Zr): Zr {
  const d = norm(b.z - a.z, b.r - a.r);
  return { z: d.r, r: -d.z };
}

export function offsetPolyline(pts: ProfilePt[], dist: number): ProfilePt[] {
  const src = toZr(normalizeProfile(pts));
  if (src.length < 2) return [];
  const out: Zr[] = [];
  for (let i = 0; i < src.length; i++) {
    const nPrev = i > 0 ? outwardNormal(src[i - 1], src[i]) : outwardNormal(src[i], src[i + 1]);
    const nNext = i < src.length - 1 ? outwardNormal(src[i], src[i + 1]) : nPrev;
    let nz = nPrev.z + nNext.z;
    let nr = nPrev.r + nNext.r;
    const L = Math.hypot(nz, nr);
    if (L < 1e-8) {
      nz = nNext.z;
      nr = nNext.r;
    } else {
      nz /= L;
      nr /= L;
    }
    const align = Math.max(0.35, nz * nNext.z + nr * nNext.r);
    const miter = Math.min(2.5, 1 / align);
    out.push({ z: src[i].z + nz * dist * miter, r: src[i].r + nr * dist * miter });
  }
  return out.map(fromZr);
}

export interface Fillet {
  t1: ProfilePt;
  t2: ProfilePt;
  centerZ: number;
  centerR: number;
  radius: number;
  g: 2 | 3;
  turn: number;
}

function pickG(z0: number, x0: number, z1: number, x1: number, radius: number, cz: number, cr: number): 2 | 3 {
  const c2 = arcCenter(z0, x0 / 2, z1, x1 / 2, radius, true);
  const c3 = arcCenter(z0, x0 / 2, z1, x1 / 2, radius, false);
  const d2 = c2 ? Math.hypot(c2[0] - cz, c2[1] - cr) : Infinity;
  const d3 = c3 ? Math.hypot(c3[0] - cz, c3[1] - cr) : Infinity;
  return d2 <= d3 ? 2 : 3;
}

/**
 * Empalme tangente en una esquina. Devuelve null si el giro es casi recto.
 * Si el tramo es corto, reduce R para que la tangente quepa y la cuerda quede < 2R.
 */
export function filletCorner(prev: ProfilePt, corner: ProfilePt, next: ProfilePt, radius: number): Fillet | null {
  const a = { z: prev.z, r: prev.x / 2 };
  const c = { z: corner.z, r: corner.x / 2 };
  const b = { z: next.z, r: next.x / 2 };
  const v1 = norm(c.z - a.z, c.r - a.r);
  const v2 = norm(b.z - c.z, b.r - c.r);
  const dot = Math.max(-1, Math.min(1, v1.z * v2.z + v1.r * v2.r));
  const turn = Math.acos(dot);
  if (turn < 0.02 || turn > Math.PI - 0.05) return null;
  const len1 = Math.hypot(c.z - a.z, c.r - a.r);
  const len2 = Math.hypot(b.z - c.z, b.r - c.r);
  const tanHalf = Math.tan(turn / 2);
  if (tanHalf < 1e-6) return null;
  let R = Math.max(0.2, radius);
  const maxL = Math.max(0.2, Math.min(len1, len2) * 0.45);
  if (R * tanHalf > maxL) R = maxL / tanHalf;
  if (R < 0.2) return null;
  const L = R * tanHalf;
  const t1 = { z: c.z - v1.z * L, r: c.r - v1.r * L };
  const t2 = { z: c.z + v2.z * L, r: c.r + v2.r * L };
  const cross = v1.z * v2.r - v1.r * v2.z;
  const side = cross >= 0 ? 1 : -1;
  const n1 = { z: -v1.r, r: v1.z };
  const center = { z: t1.z + n1.z * R * side, r: t1.r + n1.r * R * side };
  const p1 = fromZr(t1);
  const p2 = fromZr(t2);
  const chord = chordMm(p1.z, p1.x, p2.z, p2.x);
  if (chord >= 2 * R - 1e-6) R = chord / 2 + 0.05;
  const g = pickG(p1.z, p1.x, p2.z, p2.x, R, center.z, center.r);
  return { t1: p1, t2: p2, centerZ: center.z, centerR: center.r, radius: R, g, turn };
}

/** Perfil de contacto con empalmes, desplazado al centro de nariz sin invadir el perfil. */
export function compensatedPath(
  pts: ProfilePt[],
  dist: number,
  radiusForCorner: (index: number, gHint: 2 | 3) => number,
): PathSeg[] {
  const profile = normalizeProfile(pts);
  if (profile.length < 2) return [];
  const fillets: Array<Fillet | null> = profile.map(() => null);
  for (let i = 1; i < profile.length - 1; i++) {
    const probe = filletCorner(profile[i - 1], profile[i], profile[i + 1], 1);
    const hint: 2 | 3 = probe ? probe.g : 2;
    const programmed = Math.max(0.4, radiusForCorner(i, hint));
    const contactR = hint === 3 ? Math.max(0.4, programmed - dist) : programmed + dist;
    fillets[i] = filletCorner(profile[i - 1], profile[i], profile[i + 1], contactR);
  }
  const contactSegs: PathSeg[] = [];
  let cursor = profile[0];
  for (let i = 1; i < profile.length; i++) {
    const fillet = i < profile.length - 1 ? fillets[i] : null;
    const end = fillet ? fillet.t1 : profile[i];
    if (Math.hypot(end.z - cursor.z, (end.x - cursor.x) / 2) > 1e-4) {
      contactSegs.push({ kind: "line", z0: cursor.z, x0: cursor.x, z1: end.z, x1: end.x, r: 0, g: 1 });
    }
    if (fillet) {
      contactSegs.push({
        kind: "arc",
        z0: fillet.t1.z,
        x0: fillet.t1.x,
        z1: fillet.t2.z,
        x1: fillet.t2.x,
        r: fillet.radius,
        g: fillet.g,
      });
      cursor = fillet.t2;
    } else cursor = profile[i];
  }
  const out: PathSeg[] = [];
  for (const seg of contactSegs) {
    if (seg.kind === "line") {
      const a = offsetPoint(seg.z0, seg.x0, seg.z1, seg.x1, dist, true);
      const b = offsetPoint(seg.z0, seg.x0, seg.z1, seg.x1, dist, false);
      out.push({ kind: "line", z0: a.z, x0: a.x, z1: b.z, x1: b.x, r: 0, g: 1 });
      continue;
    }
    const fillet = fillets.find((f) => f && Math.abs(f.t1.z - seg.z0) < 1e-6 && Math.abs(f.t1.x - seg.x0) < 1e-6);
    if (!fillet) continue;
    const midR = (seg.x0 + seg.x1) / 4;
    const outward = fillet.centerR < midR ? 1 : -1;
    const noseR = Math.max(0.3, fillet.radius + outward * dist);
    const p0 = offsetFromCenter(fillet.centerZ, fillet.centerR, seg.z0, seg.x0 / 2, noseR);
    const p1 = offsetFromCenter(fillet.centerZ, fillet.centerR, seg.z1, seg.x1 / 2, noseR);
    const g = pickG(p0.z, p0.x, p1.z, p1.x, noseR, fillet.centerZ, fillet.centerR);
    out.push({ kind: "arc", z0: p0.z, x0: p0.x, z1: p1.z, x1: p1.x, r: noseR, g });
  }
  return out;
}

function offsetPoint(z0: number, x0: number, z1: number, x1: number, dist: number, start: boolean): ProfilePt {
  const n = outwardNormal({ z: z0, r: x0 / 2 }, { z: z1, r: x1 / 2 });
  const z = start ? z0 : z1;
  const r = (start ? x0 : x1) / 2;
  return { z: z + n.z * dist, x: 2 * (r + n.r * dist) };
}

function offsetFromCenter(cz: number, cr: number, z: number, r: number, noseR: number): ProfilePt {
  const dz = z - cz;
  const dr = r - cr;
  const L = Math.hypot(dz, dr) || 1;
  return { z: cz + (dz / L) * noseR, x: 2 * (cr + (dr / L) * noseR) };
}

export function buildPath(pts: ProfilePt[], radiusForCorner: (index: number, gHint: 2 | 3) => number): PathSeg[] {
  const profile = normalizeProfile(pts);
  if (profile.length < 2) return [];
  const fillets: Array<Fillet | null> = profile.map(() => null);
  for (let i = 1; i < profile.length - 1; i++) {
    const probe = filletCorner(profile[i - 1], profile[i], profile[i + 1], 1);
    const hint: 2 | 3 = probe ? probe.g : 2;
    fillets[i] = filletCorner(profile[i - 1], profile[i], profile[i + 1], radiusForCorner(i, hint));
  }
  const segs: PathSeg[] = [];
  let cursor = profile[0];
  for (let i = 1; i < profile.length; i++) {
    const fillet = i < profile.length - 1 ? fillets[i] : null;
    const end = fillet ? fillet.t1 : profile[i];
    if (Math.hypot(end.z - cursor.z, (end.x - cursor.x) / 2) > 1e-4) {
      segs.push({ kind: "line", z0: cursor.z, x0: cursor.x, z1: end.z, x1: end.x, r: 0, g: 1 });
    }
    if (fillet) {
      segs.push({
        kind: "arc",
        z0: fillet.t1.z,
        x0: fillet.t1.x,
        z1: fillet.t2.z,
        x1: fillet.t2.x,
        r: fillet.radius,
        g: fillet.g,
      });
      cursor = fillet.t2;
    } else {
      cursor = profile[i];
    }
  }
  return segs;
}

export function samplePath(segs: PathSeg[]): ProfilePt[] {
  const pts: ProfilePt[] = [];
  for (const seg of segs) {
    if (!pts.length) pts.push({ z: seg.z0, x: seg.x0 });
    if (seg.kind === "line") {
      pts.push({ z: seg.z1, x: seg.x1 });
      continue;
    }
    const sampled = sampleArcDia(seg.z0, seg.x0, seg.z1, seg.x1, seg.r, seg.g === 2, null, null, 16);
    for (let i = 1; i < sampled.pts.length; i++) pts.push({ z: sampled.pts[i][0], x: sampled.pts[i][1] });
  }
  return pts;
}

export function distToProfile(z: number, xDia: number, profile: ProfilePt[]): number {
  const pts = normalizeProfile(profile);
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(z - pts[0].z, (xDia - pts[0].x) / 2);
  let best = Infinity;
  const r = xDia / 2;
  for (let i = 1; i < pts.length; i++) {
    const z0 = pts[i - 1].z;
    const r0 = pts[i - 1].x / 2;
    const z1 = pts[i].z;
    const r1 = pts[i].x / 2;
    const vz = z1 - z0;
    const vr = r1 - r0;
    const ll = vz * vz + vr * vr;
    const u = ll < 1e-12 ? 0 : Math.max(0, Math.min(1, ((z - z0) * vz + (r - r0) * vr) / ll));
    best = Math.min(best, Math.hypot(z - (z0 + u * vz), r - (r0 + u * vr)));
  }
  return best;
}

export function profileBounds(pts: ProfilePt[]): { zMin: number; zMax: number; xMin: number; xMax: number } | null {
  const profile = normalizeProfile(pts);
  if (!profile.length) return null;
  let zMin = Infinity;
  let zMax = -Infinity;
  let xMin = Infinity;
  let xMax = -Infinity;
  for (const p of profile) {
    zMin = Math.min(zMin, p.z);
    zMax = Math.max(zMax, p.z);
    xMin = Math.min(xMin, p.x);
    xMax = Math.max(xMax, p.x);
  }
  return { zMin, zMax, xMin, xMax };
}
