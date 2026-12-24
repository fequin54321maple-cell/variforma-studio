import { DEFAULT_CALIB, imageToMachine, type ImgPt, type MachPt, type PlanoCalib } from "./plano";
import type { HeadIndex } from "./types";

/** Par de correspondencia: píxel del plano (u, v) ↔ máquina (z, x diámetro). */
export interface Align3Pair {
  img: ImgPt;
  mach: MachPt;
}

export interface Align3Options {
  imgW: number;
  imgH: number;
  /** true = no permite giro (foto/captura CAD recta): solo escala, traslación y volteo. */
  keepHorizontal?: boolean;
  opacity?: number;
}

export interface Align3Result {
  ok: boolean;
  /** Mensaje en español si no se pudo calcular. */
  message: string;
  calib: PlanoCalib | null;
  /** Error RMS en mm (distancia en el plano Z / radio). */
  rmsMm: number;
  maxErrMm: number;
  errorsMm: number[];
  rotDeg: number;
  flipH: boolean;
  flipV: boolean;
  /** true si el plano quedó espejado (reflejado) respecto a la imagen original. */
  mirrored: boolean;
  pxPerMm: number;
  pairs: number;
  /** true si los puntos están casi en línea recta (el volteo no se puede distinguir). */
  collinear: boolean;
  warnings: string[];
}

interface V2 {
  x: number;
  y: number;
}

interface Fit {
  a: number; // escala * cos
  b: number; // escala * sin
  tx: number;
  ty: number;
  scale: number;
  rotDeg: number;
}

const EPS = 1e-9;

function fail(message: string, pairs: number): Align3Result {
  return {
    ok: false,
    message,
    calib: null,
    rmsMm: 0,
    maxErrMm: 0,
    errorsMm: [],
    rotDeg: 0,
    flipH: false,
    flipV: false,
    mirrored: false,
    pxPerMm: 0,
    pairs,
    collinear: false,
    warnings: [],
  };
}

function finitePt(p: { x?: number; y?: number } | null | undefined): boolean {
  return !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
}

/** Umeyama 2D sin reflexión: similitud (escala uniforme + giro + traslación). */
function fitSimilarity(src: V2[], dst: V2[], lockRotation: boolean): Fit | null {
  const n = src.length;
  if (n < 2) return null;
  let msx = 0, msy = 0, mdx = 0, mdy = 0;
  for (let i = 0; i < n; i++) {
    msx += src[i].x;
    msy += src[i].y;
    mdx += dst[i].x;
    mdy += dst[i].y;
  }
  msx /= n; msy /= n; mdx /= n; mdy /= n;
  let sxx = 0, dot = 0, cross = 0;
  for (let i = 0; i < n; i++) {
    const sx = src[i].x - msx;
    const sy = src[i].y - msy;
    const dx = dst[i].x - mdx;
    const dy = dst[i].y - mdy;
    sxx += sx * sx + sy * sy;
    dot += sx * dx + sy * dy;
    cross += sx * dy - sy * dx;
  }
  if (!(sxx > EPS)) return null;
  let a: number;
  let b: number;
  if (lockRotation) {
    a = dot / sxx;
    b = 0;
    if (!(a > EPS)) return null; // escala negativa = haría falta girar 180°, no permitido en modo horizontal
  } else {
    a = dot / sxx;
    b = cross / sxx;
  }
  const scale = Math.hypot(a, b);
  if (!(scale > EPS) || !Number.isFinite(scale)) return null;
  const tx = mdx - (a * msx - b * msy);
  const ty = mdy - (b * msx + a * msy);
  if (!Number.isFinite(tx) || !Number.isFinite(ty)) return null;
  return { a, b, tx, ty, scale, rotDeg: (Math.atan2(b, a) * 180) / Math.PI };
}

function applyFit(f: Fit, p: V2): V2 {
  return { x: f.a * p.x - f.b * p.y + f.tx, y: f.b * p.x + f.a * p.y + f.ty };
}

function collinearity(pts: V2[]): number {
  if (pts.length < 3) return 0;
  let best = 0;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const len = Math.hypot(pts[j].x - pts[i].x, pts[j].y - pts[i].y);
      for (let k = 0; k < pts.length; k++) {
        if (k === i || k === j) continue;
        const area2 = Math.abs((pts[j].x - pts[i].x) * (pts[k].y - pts[i].y) - (pts[j].y - pts[i].y) * (pts[k].x - pts[i].x));
        const h = len > EPS ? area2 / len : 0;
        best = Math.max(best, len > EPS ? h / len : 0);
      }
    }
  }
  return best; // altura / base (0 = colineales)
}

/**
 * Alinea el plano con la trayectoria usando 2 o 3 pares de puntos.
 * Prueba las 4 combinaciones de volteo (normal, espejo en Z, espejo en X, ambos = giro 180°)
 * y elige la de menor error RMS. Con "keepHorizontal" no se permite giro.
 */
export function solveAlign3(pairs: Align3Pair[], opts: Align3Options): Align3Result {
  const valid = (pairs || []).filter((p) => p && finitePt(p.img) && p.mach && Number.isFinite(p.mach.z) && Number.isFinite(p.mach.x));
  const n = valid.length;
  if (n < 2) return fail("Marque al menos 2 puntos (mejor 3) en el plano y en la trayectoria.", n);
  const imgW = opts.imgW > 0 ? opts.imgW : 0;
  const imgH = opts.imgH > 0 ? opts.imgH : 0;
  const lock = !!opts.keepHorizontal;

  const dst: V2[] = valid.map((p) => ({ x: p.mach.z, y: p.mach.x / 2 }));
  const dstSpread = Math.max(...dst.map((d) => Math.hypot(d.x - dst[0].x, d.y - dst[0].y)));
  if (!(dstSpread > 1e-6)) return fail("Los puntos de la trayectoria están en el mismo lugar. Sepárelos.", n);

  type Cand = { fit: Fit; flipH: boolean; flipV: boolean; rms: number; errs: number[] };
  const cands: Cand[] = [];
  for (const flipH of [false, true]) {
    for (const flipV of [false, true]) {
      const src: V2[] = valid.map((p) => {
        const px = flipH ? imgW - p.img.x : p.img.x;
        const py = flipV ? imgH - p.img.y : p.img.y;
        return { x: px, y: -py }; // eje Y de imagen hacia abajo → radio hacia arriba
      });
      const fit = fitSimilarity(src, dst, lock);
      if (!fit) continue;
      const errs = src.map((s, i) => {
        const q = applyFit(fit, s);
        return Math.hypot(q.x - dst[i].x, q.y - dst[i].y);
      });
      const rms = Math.sqrt(errs.reduce((acc, e) => acc + e * e, 0) / errs.length);
      if (!Number.isFinite(rms)) continue;
      cands.push({ fit, flipH, flipV, rms, errs });
    }
  }
  if (!cands.length) return fail("No se pudo calcular la alineación. Revise que los puntos no estén repetidos.", n);

  const srcRaw: V2[] = valid.map((p) => ({ x: p.img.x, y: p.img.y }));
  const colImg = n >= 3 ? collinearity(srcRaw) : 1;
  const colDst = n >= 3 ? collinearity(dst) : 1;
  const collinear = n >= 3 && (colImg < 0.02 || colDst < 0.02);

  const flipCount = (c: Cand) => (c.flipH ? 1 : 0) + (c.flipV ? 1 : 0);
  cands.sort((p, q) => {
    const tol = 1e-6 + 1e-6 * Math.max(p.rms, q.rms);
    if (Math.abs(p.rms - q.rms) > tol) return p.rms - q.rms;
    // Empate (2 puntos o colineales): preferir sin espejo y con menos giro.
    if (flipCount(p) !== flipCount(q)) return flipCount(p) - flipCount(q);
    return Math.abs(p.fit.rotDeg) - Math.abs(q.fit.rotDeg);
  });
  const best = cands[0];

  // Conversión a PlanoCalib con origen en el píxel (0,0) del sistema volteado.
  const pxPerMm = 1 / best.fit.scale;
  let rot = best.fit.rotDeg;
  if (Math.abs(rot) < 1e-9) rot = 0;
  const calib: PlanoCalib = {
    ...DEFAULT_CALIB,
    pxPerMm,
    originPx: 0,
    originPy: 0,
    z0: best.fit.tx,
    x0: 2 * best.fit.ty,
    rotDeg: rot,
    flipH: best.flipH,
    flipV: best.flipV,
    opacity: opts.opacity ?? 0.85,
    locked: true,
    imgW,
    imgH,
  };

  // Verificación independiente usando la misma función que dibuja el plano.
  const errorsMm = valid.map((p) => {
    const m = imageToMachine(calib, p.img.x, p.img.y);
    return Math.hypot(m.z - p.mach.z, (m.x - p.mach.x) / 2);
  });
  const rmsMm = Math.sqrt(errorsMm.reduce((acc, e) => acc + e * e, 0) / errorsMm.length);
  const maxErrMm = Math.max(...errorsMm);
  if (!Number.isFinite(rmsMm) || !Number.isFinite(pxPerMm)) return fail("Resultado no válido. Vuelva a marcar los puntos.", n);

  const warnings: string[] = [];
  if (n === 2) warnings.push("Con solo 2 puntos no se puede detectar si el plano está volteado. Marque un tercer punto para mayor seguridad.");
  if (collinear) warnings.push("Los 3 puntos están casi en línea recta. Elija puntos que formen un triángulo para detectar volteos.");
  if (best.flipH || best.flipV) warnings.push("El plano quedó volteado para coincidir con la trayectoria.");

  return {
    ok: true,
    message: "Alineación calculada.",
    calib,
    rmsMm,
    maxErrMm,
    errorsMm,
    rotDeg: rot,
    flipH: best.flipH,
    flipV: best.flipV,
    mirrored: best.flipH !== best.flipV,
    pxPerMm,
    pairs: n,
    collinear,
    warnings,
  };
}

export function formatAlign3Summary(r: Align3Result): string {
  if (!r.ok) return r.message;
  const err = r.rmsMm < 0.05 ? r.rmsMm.toFixed(2) : r.rmsMm.toFixed(1);
  const giro = (Math.abs(r.rotDeg) < 0.05 ? 0 : r.rotDeg).toFixed(1);
  const volteo = r.flipH || r.flipV ? " · Volteado" : "";
  return "Ajuste listo · Error: " + err + " mm · Giro: " + giro + "°" + volteo;
}

/** Punto marcado sobre la trayectoria (máquina: Z mm, X diámetro) y cabeza donde se tocó. */
export interface PathPt extends MachPt {
  head: HeadIndex;
}

/** Puntos del asistente de 3 puntos, guardados en localStorage para re-abrir sin empezar de cero. */
export interface Align3Saved {
  img: Array<ImgPt | null>;
  path: Array<PathPt | null>;
  keepHorizontal: boolean;
  applied: boolean;
}

export const EMPTY_ALIGN3: Align3Saved = { img: [null, null, null], path: [null, null, null], keepHorizontal: false, applied: false };
