export interface PlanoCalib {
  pxPerMm: number;
  originPx: number;
  originPy: number;
  z0: number;
  x0: number;
  rotDeg: number;
  flipH: boolean;
  flipV: boolean;
  opacity: number;
  locked: boolean;
  imgW: number;
  imgH: number;
}

export interface ImgPt {
  x: number;
  y: number;
}

export interface MachPt {
  z: number;
  x: number;
}

export const DEFAULT_CALIB: PlanoCalib = {
  pxPerMm: 2,
  originPx: 0,
  originPy: 0,
  z0: 0,
  x0: 0,
  rotDeg: 0,
  flipH: false,
  flipV: false,
  opacity: 0.55,
  locked: false,
  imgW: 0,
  imgH: 0,
};

export function distPx(a: ImgPt, b: ImgPt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function pxPerMmFromSpan(a: ImgPt, b: ImgPt, distMm: number): number | null {
  if (!isFinite(distMm) || distMm <= 0) return null;
  const d = distPx(a, b);
  if (d < 1e-6) return null;
  return d / distMm;
}

function flipped(calib: PlanoCalib, ix: number, iy: number): ImgPt {
  return {
    x: calib.flipH ? calib.imgW - ix : ix,
    y: calib.flipV ? calib.imgH - iy : iy,
  };
}

function unflip(calib: PlanoCalib, px: number, py: number): ImgPt {
  return {
    x: calib.flipH ? calib.imgW - px : px,
    y: calib.flipV ? calib.imgH - py : py,
  };
}

/** Píxel de imagen → máquina (Z mm, X diámetro). */
export function imageToMachine(calib: PlanoCalib, ix: number, iy: number): MachPt {
  const p = flipped(calib, ix, iy);
  const scale = calib.pxPerMm > 1e-9 ? calib.pxPerMm : 1;
  const dx = (p.x - calib.originPx) / scale;
  const dy = (p.y - calib.originPy) / scale;
  const mz = dx;
  const mr = -dy;
  const a = (calib.rotDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const zRel = mz * c - mr * s;
  const rRel = mz * s + mr * c;
  return { z: calib.z0 + zRel, x: calib.x0 + 2 * rRel };
}

/** Máquina (Z, X diámetro) → píxel de imagen. */
export function machineToImage(calib: PlanoCalib, z: number, xDia: number): ImgPt {
  const zRel = z - calib.z0;
  const rRel = (xDia - calib.x0) / 2;
  const a = (calib.rotDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const mz = zRel * c + rRel * s;
  const mr = -zRel * s + rRel * c;
  const scale = calib.pxPerMm > 1e-9 ? calib.pxPerMm : 1;
  const px = calib.originPx + mz * scale;
  const py = calib.originPy - mr * scale;
  return unflip(calib, px, py);
}

export function defaultCalibForImage(imgW: number, imgH: number, viewWidthMm = 400): PlanoCalib {
  return calibAlignedToPath(imgW, imgH, 0, viewWidthMm, 0, viewWidthMm);
}

/** Coloca el plano centrado sobre el recorrido NC, conservando la proporción de la imagen. */
export function calibAlignedToPath(
  imgW: number,
  imgH: number,
  zMin: number,
  zMax: number,
  xMin = 0,
  xMax = 0,
): PlanoCalib {
  const z0s = Math.min(zMin, zMax);
  const z1s = Math.max(zMin, zMax);
  const x0s = Math.min(xMin, xMax);
  const x1s = Math.max(xMin, xMax);
  const zSpan = Math.max(40, z1s - z0s || 400);
  const rSpan = Math.max(20, (x1s - x0s) / 2 || zSpan / 2);
  const pxZ = imgW > 0 ? imgW / zSpan : 2;
  const pxR = imgH > 0 ? imgH / rSpan : 2;
  const pxPerMm = Math.max(0.05, Math.min(pxZ, pxR));
  const imgZ = imgW > 0 ? imgW / pxPerMm : zSpan;
  const imgR = imgH > 0 ? imgH / pxPerMm : rSpan;
  const zCenter = (z0s + z1s) / 2;
  const rCenter = (x0s + x1s) / 4;
  return {
    ...DEFAULT_CALIB,
    pxPerMm,
    originPx: 0,
    originPy: imgH,
    z0: zCenter - imgZ / 2,
    x0: 2 * (rCenter - imgR / 2),
    locked: true,
    imgW,
    imgH,
  };
}

export function imageCorners(calib: PlanoCalib): MachPt[] {
  return [
    imageToMachine(calib, 0, 0),
    imageToMachine(calib, calib.imgW, 0),
    imageToMachine(calib, calib.imgW, calib.imgH),
    imageToMachine(calib, 0, calib.imgH),
  ];
}
