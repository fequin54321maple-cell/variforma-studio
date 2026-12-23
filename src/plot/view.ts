export interface ViewState {
  s: number;
  cz: number;
  cr: number;
  ready: boolean;
}

export const PAD_L = 52;
export const PAD_B = 36;

export function clampScale(s: number): number {
  return Math.max(0.02, Math.min(400, s));
}

export function worldToScreen(
  z: number,
  r: number,
  view: ViewState,
  cw: number,
  ch: number,
  vertical: boolean,
): [number, number] {
  if (vertical) return [cw / 2 + (r - view.cr) * view.s, ch / 2 - (z - view.cz) * view.s];
  return [cw / 2 + (view.cz - z) * view.s, ch / 2 - (r - view.cr) * view.s];
}

export function screenToWorld(
  x: number,
  y: number,
  view: ViewState,
  cw: number,
  ch: number,
  vertical: boolean,
): [number, number] {
  if (vertical) return [view.cz - (y - ch / 2) / view.s, view.cr + (x - cw / 2) / view.s];
  return [view.cz - (x - cw / 2) / view.s, view.cr - (y - ch / 2) / view.s];
}

export function fitBox(
  view: ViewState,
  z0: number,
  z1: number,
  r0: number,
  r1: number,
  cw: number,
  ch: number,
  vertical: boolean,
  pad = 30,
): void {
  const w = Math.max(50, cw - PAD_L - 2 * pad);
  const h = Math.max(50, ch - PAD_B - 2 * pad);
  const dz = Math.max(Math.abs(z1 - z0), 1e-3);
  const dr = Math.max(Math.abs(r1 - r0), 1e-3);
  view.s = clampScale(vertical ? Math.min(w / dr, h / dz) : Math.min(w / dz, h / dr));
  const zc = (z0 + z1) / 2;
  const rc = (r0 + r1) / 2;
  const px = PAD_L + (cw - PAD_L) / 2;
  const py = (ch - PAD_B) / 2;
  if (vertical) {
    view.cz = zc;
    view.cr = rc;
    const q = screenToWorld(px, py, view, cw, ch, true);
    view.cz += zc - q[0];
    view.cr += rc - q[1];
  } else {
    view.cz = zc + (px - cw / 2) / view.s;
    view.cr = rc + (py - ch / 2) / view.s;
  }
  view.ready = true;
}

export function zoomAt(
  view: ViewState,
  mx: number,
  my: number,
  f: number,
  cw: number,
  ch: number,
  vertical: boolean,
): void {
  const [z, r] = screenToWorld(mx, my, view, cw, ch, vertical);
  view.s = clampScale(view.s * f);
  if (vertical) {
    const q = screenToWorld(mx, my, view, cw, ch, true);
    view.cz += z - q[0];
    view.cr += r - q[1];
  } else {
    view.cz = z + (mx - cw / 2) / view.s;
    view.cr = r + (my - ch / 2) / view.s;
  }
}

export function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-9))));
  const n = raw / p;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * p;
}
