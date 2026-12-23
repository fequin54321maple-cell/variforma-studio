import type { PassLegendRow } from "../nc/passes";
import { PAD_B, PAD_L, screenToWorld, worldToScreen, type ViewState } from "./view";

function labelStep(scale: number): number {
  const steps = [20, 40, 100, 200, 500, 1000];
  for (const step of steps) {
    if (step * scale >= 42) return step;
  }
  return 1000;
}

export function drawCadRulers(
  ctx: CanvasRenderingContext2D,
  view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
) {
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, cw, 22);
  ctx.fillRect(0, 0, PAD_L, ch);
  ctx.strokeStyle = "#94a3b8";
  ctx.fillStyle = "#334155";
  ctx.lineWidth = 1;
  ctx.font = "10px system-ui, sans-serif";
  ctx.beginPath();
  ctx.moveTo(PAD_L, 21.5);
  ctx.lineTo(cw, 21.5);
  ctx.stroke();

  const [zA] = screenToWorld(PAD_L, 22, view, cw, ch, vert);
  const [zB] = screenToWorld(cw, ch - PAD_B, view, cw, ch, vert);
  const z0 = Math.min(zA, zB);
  const z1 = Math.max(zA, zB);
  const zLabelEvery = labelStep(view.s);
  const zTickEvery = 20 * view.s >= 5 ? 20 : zLabelEvery;
  ctx.textAlign = "center";
  for (let z = Math.ceil(z0 / zTickEvery) * zTickEvery; z <= z1 + 1e-9; z += zTickEvery) {
    const s = worldToScreen(z, 0, view, cw, ch, vert);
    const label = Math.round(z) % zLabelEvery === 0;
    if (vert) {
      if (s[1] < 24 || s[1] > ch - PAD_B) continue;
      ctx.beginPath();
      ctx.moveTo(PAD_L - 6, s[1]);
      ctx.lineTo(PAD_L, s[1]);
      ctx.stroke();
      if (label) {
        ctx.textAlign = "right";
        ctx.fillText(String(Math.round(z)), PAD_L - 8, s[1] + 3);
      }
    } else {
      if (s[0] < PAD_L || s[0] > cw - 4) continue;
      ctx.beginPath();
      ctx.moveTo(s[0], 16);
      ctx.lineTo(s[0], 22);
      ctx.stroke();
      if (label) ctx.fillText(String(Math.round(z)), s[0], 13);
    }
  }
  if (!vert) {
    ctx.textAlign = "left";
    ctx.fillText("Z mm", 6, 13);
  }

  const [, rA] = screenToWorld(PAD_L, 22, view, cw, ch, vert);
  const [, rB] = screenToWorld(cw, ch - PAD_B, view, cw, ch, vert);
  const r0 = Math.min(rA, rB);
  const r1 = Math.max(rA, rB);
  const rLabelEvery = labelStep(view.s);
  const rTickEvery = 20 * view.s >= 5 ? 20 : rLabelEvery;
  ctx.textAlign = "right";
  for (let r = Math.ceil(r0 / rTickEvery) * rTickEvery; r <= r1 + 1e-9; r += rTickEvery) {
    const s = worldToScreen(vert ? 0 : 0, r, view, cw, ch, vert);
    const label = Math.round(r) % rLabelEvery === 0;
    if (vert) {
      if (s[0] < PAD_L || s[0] > cw - 4) continue;
      ctx.beginPath();
      ctx.moveTo(s[0], ch - PAD_B);
      ctx.lineTo(s[0], ch - PAD_B + 6);
      ctx.stroke();
      if (label) {
        ctx.textAlign = "center";
        ctx.fillText(String(Math.round(r)), s[0], ch - 8);
      }
    } else {
      if (s[1] < 24 || s[1] > ch - PAD_B) continue;
      ctx.beginPath();
      ctx.moveTo(PAD_L - 6, s[1]);
      ctx.lineTo(PAD_L, s[1]);
      ctx.stroke();
      if (label) ctx.fillText(String(Math.round(r)), PAD_L - 8, s[1] + 3);
    }
  }
  if (!vert) {
    ctx.save();
    ctx.translate(12, 36);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "left";
    ctx.fillText("r mm", 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

export function drawZ0Base(
  ctx: CanvasRenderingContext2D,
  view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
) {
  const a = worldToScreen(0, 0, view, cw, ch, vert);
  ctx.save();
  ctx.strokeStyle = "#7c3aed";
  ctx.fillStyle = "#6d28d9";
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (vert) {
    ctx.moveTo(PAD_L, a[1]);
    ctx.lineTo(cw, a[1]);
  } else {
    ctx.moveTo(a[0], 22);
    ctx.lineTo(a[0], ch - PAD_B);
  }
  ctx.stroke();
  ctx.font = "700 11px system-ui, sans-serif";
  if (vert) {
    ctx.fillText("Z = 0 base del mandril", PAD_L + 8, a[1] - 6);
  } else {
    ctx.save();
    ctx.translate(a[0] + 12, 36);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("Z = 0 base del mandril", 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

export function drawPassLegend(
  ctx: CanvasRenderingContext2D,
  rows: PassLegendRow[],
  cw: number,
  ch: number,
) {
  if (!rows.length) return;
  const compact = cw < 560 || ch < 260;
  const shown = rows.slice(0, ch < 200 ? 3 : compact ? 4 : 6);
  const extra = rows.length - shown.length;
  const lineH = compact ? 22 : 13;
  const boxW = Math.min(compact ? 210 : 292, cw - PAD_L - 16);
  const boxH = (compact ? 16 : 18) + (shown.length + (extra ? 1 : 0)) * lineH;
  const x = Math.max(PAD_L + 8, cw - boxW - 8);
  const y = compact ? 26 : Math.max(26, ch - PAD_B - boxH - 8);
  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,.92)";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.fillRect(x, y, boxW, boxH);
  ctx.strokeRect(x + 0.5, y + 0.5, boxW - 1, boxH - 1);
  ctx.fillStyle = "#0f172a";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.fillText(compact ? "Pasadas" : "Pasadas · contacto continuo · centro punteado", x + 8, y + 13);
  ctx.font = "10px system-ui, sans-serif";
  shown.forEach((row, i) => {
    const yy = y + 26 + i * lineH;
    ctx.fillStyle = row.color;
    ctx.fillRect(x + 8, yy - 8, 10, 10);
    ctx.fillStyle = "#0f172a";
    const head = "P" + row.pass + " " + row.tool + " R" + row.noseR.toFixed(0);
    const detail =
      "Z " +
      row.zMin.toFixed(0) +
      "–" +
      row.zMax.toFixed(0) +
      " · X " +
      row.xMin.toFixed(0) +
      "–" +
      row.xMax.toFixed(0) +
      " · F2 " +
      row.offsetX.toFixed(2) +
      "/" +
      row.offsetZ.toFixed(2);
    if (compact) {
      ctx.fillText(head, x + 22, yy - 8);
      ctx.fillText(detail, x + 22, yy + 3);
    } else {
      ctx.fillText(head + " · " + detail, x + 22, yy);
    }
  });
  if (extra) {
    ctx.fillStyle = "#334155";
    ctx.fillText("+" + extra + " pasadas", x + 22, y + 26 + shown.length * lineH);
  }
  ctx.restore();
}

export function drawWizardPreview(
  ctx: CanvasRenderingContext2D,
  kind: "z0" | "x0",
  sx: number,
  sy: number,
  cw: number,
  ch: number,
  vert: boolean,
) {
  ctx.save();
  ctx.strokeStyle = kind === "z0" ? "#7c3aed" : "#0f766e";
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  if (kind === "z0") {
    if (vert) {
      ctx.moveTo(PAD_L, sy);
      ctx.lineTo(cw, sy);
    } else {
      ctx.moveTo(sx, 22);
      ctx.lineTo(sx, ch - PAD_B);
    }
  } else if (vert) {
    ctx.moveTo(sx, 22);
    ctx.lineTo(sx, ch - PAD_B);
  } else {
    ctx.moveTo(PAD_L, sy);
    ctx.lineTo(cw, sy);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawLoupe(
  ctx: CanvasRenderingContext2D,
  source: HTMLCanvasElement,
  sx: number,
  sy: number,
  dpr: number,
  cssW: number,
  cssH: number,
) {
  const mag = 2.6;
  const radius = 58;
  const lx = Math.max(radius + 8, Math.min(cssW - radius - 8, sx));
  const above = sy - radius - 28;
  const ly = above > radius + 8 ? above : Math.min(cssH - radius - 8, sy + radius + 36);
  const srcR = radius / mag;
  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    source,
    (sx - srcR) * dpr,
    (sy - srcR) * dpr,
    srcR * 2 * dpr,
    srcR * 2 * dpr,
    lx - radius,
    ly - radius,
    radius * 2,
    radius * 2,
  );
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = "#7c3aed";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(lx - 12, ly);
  ctx.lineTo(lx + 12, ly);
  ctx.moveTo(lx, ly - 12);
  ctx.lineTo(lx, ly + 12);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(lx, ly, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = "#7c3aed";
  ctx.fill();
  ctx.restore();
}
