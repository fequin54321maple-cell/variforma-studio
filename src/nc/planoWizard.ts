import { imageToMachine, pxPerMmFromSpan, type ImgPt, type PlanoCalib } from "./plano";

export function applyWizardScale(calib: PlanoCalib, a: ImgPt, b: ImgPt, distMm: number): PlanoCalib | null {
  const pxPerMm = pxPerMmFromSpan(a, b, distMm);
  if (pxPerMm == null) return null;
  return { ...calib, pxPerMm };
}

function flippedX(calib: PlanoCalib, ix: number): number {
  return calib.flipH ? calib.imgW - ix : ix;
}

function flippedY(calib: PlanoCalib, iy: number): number {
  return calib.flipV ? calib.imgH - iy : iy;
}

/** La línea vertical tocada queda en Z=0. */
export function applyWizardZ0(calib: PlanoCalib, tap: ImgPt): PlanoCalib {
  return { ...calib, originPx: flippedX(calib, tap.x), z0: 0 };
}

/** La línea horizontal tocada queda en el eje X=0. */
export function applyWizardX0(calib: PlanoCalib, tap: ImgPt): PlanoCalib {
  return { ...calib, originPy: flippedY(calib, tap.y), x0: 0 };
}

export interface AxisGuess {
  basePx: number;
  axisPy: number;
}

/** Busca una vertical larga (base) y una horizontal larga (eje) en una imagen clara de plano. */
export function detectBaseAndAxis(data: Uint8ClampedArray, w: number, h: number): AxisGuess | null {
  if (w < 8 || h < 8) return null;
  const col = new Array<number>(w).fill(0);
  const row = new Array<number>(h).fill(0);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      if (lum < 90) {
        col[x]++;
        row[y]++;
      }
    }
  }
  let basePx = 0;
  let axisPy = 0;
  let bestCol = 0;
  let bestRow = 0;
  for (let x = 0; x < w; x++) {
    if (col[x] > bestCol) {
      bestCol = col[x];
      basePx = x;
    }
  }
  for (let y = 0; y < h; y++) {
    if (row[y] > bestRow) {
      bestRow = row[y];
      axisPy = y;
    }
  }
  if (bestCol < h * 0.25 || bestRow < w * 0.25) return null;
  return { basePx, axisPy };
}

export function machineZOfTap(calib: PlanoCalib, tap: ImgPt): number {
  return imageToMachine(calib, tap.x, tap.y).z;
}
