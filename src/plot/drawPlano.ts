import { centerPoint, contactPoint, type F2Settings } from "../nc/f2";
import { dxfToMachine, type DxfEntity, type DxfMap } from "../nc/dxf";
import { imageToMachine, type ImgPt, type PlanoCalib } from "../nc/plano";
import { cuttingPasses, passIndexByBlockId } from "../nc/passes";
import { toPlot } from "../nc/visualAlign";
import type { HeadIndex, SimResult, VisualAlign } from "../nc/types";
import { worldToScreen, type ViewState } from "./view";

export interface PlanoDrawState {
  image: HTMLImageElement | null;
  calib: PlanoCalib;
  calibA: ImgPt | null;
  calibB: ImgPt | null;
  dxf: DxfEntity[];
  dxfMap: DxfMap;
  cadLight: boolean;
}

function machineToScreen(
  z: number,
  xDia: number,
  mode: "one" | "two",
  align: VisualAlign,
  view: ViewState,
  cw: number,
  ch: number,
  b1: ReturnType<typeof toPlot> extends infer _T ? Parameters<typeof toPlot>[4] : never,
  b2: Parameters<typeof toPlot>[5],
  head: HeadIndex = 0,
): [number, number] {
  const q = mode === "two" ? toPlot(head, z, xDia, align, b1, b2) : { z, r: xDia / 2 };
  return worldToScreen(q.z, q.r, view, cw, ch, mode === "two");
}

export function drawPlanoImage(
  ctx: CanvasRenderingContext2D,
  plano: PlanoDrawState,
  mode: "one" | "two",
  align: VisualAlign,
  view: ViewState,
  cw: number,
  ch: number,
  b1: Parameters<typeof toPlot>[4],
  b2: Parameters<typeof toPlot>[5],
) {
  const img = plano.image;
  const calib = plano.calib;
  if (!img || !calib.imgW || !calib.imgH) return;
  const heads: Array<0 | 1> = mode === "two" && align.preset !== "overlay" ? [0, 1] : [0];
  for (const head of heads) {
    const p0 = machineToScreen(...pair(imageToMachine(calib, 0, 0)), mode, align, view, cw, ch, b1, b2, head);
    const p1 = machineToScreen(...pair(imageToMachine(calib, calib.imgW, 0)), mode, align, view, cw, ch, b1, b2, head);
    const p2 = machineToScreen(...pair(imageToMachine(calib, 0, calib.imgH)), mode, align, view, cw, ch, b1, b2, head);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, calib.opacity));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.transform(
      (p1[0] - p0[0]) / calib.imgW,
      (p1[1] - p0[1]) / calib.imgW,
      (p2[0] - p0[0]) / calib.imgH,
      (p2[1] - p0[1]) / calib.imgH,
      p0[0],
      p0[1],
    );
    ctx.drawImage(img, 0, 0, calib.imgW, calib.imgH);
    ctx.restore();
  }

  const mark = (pt: ImgPt | null, label: string, color: string) => {
    if (!pt) return;
    const m = imageToMachine(calib, pt.x, pt.y);
    for (const head of heads) {
      const s = machineToScreen(m.z, m.x, mode, align, view, cw, ch, b1, b2, head);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(s[0], s[1], 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = "700 11px system-ui, sans-serif";
      ctx.fillText(label, s[0] + 8, s[1] - 8);
      ctx.restore();
    }
  };
  mark(plano.calibA, "A", "#fbbf24");
  mark(plano.calibB, "B", "#fb7185");
  for (const head of heads) {
    const origin = machineToScreen(calib.z0, calib.x0, mode, align, view, cw, ch, b1, b2, head);
    ctx.save();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(origin[0] - 10, origin[1]);
    ctx.lineTo(origin[0] + 10, origin[1]);
    ctx.moveTo(origin[0], origin[1] - 10);
    ctx.lineTo(origin[0], origin[1] + 10);
    ctx.stroke();
    ctx.restore();
  }
}

function pair(m: { z: number; x: number }): [number, number] {
  return [m.z, m.x];
}

export function drawDxfLayer(
  ctx: CanvasRenderingContext2D,
  plano: PlanoDrawState,
  mode: "one" | "two",
  align: VisualAlign,
  view: ViewState,
  cw: number,
  ch: number,
  b1: Parameters<typeof toPlot>[4],
  b2: Parameters<typeof toPlot>[5],
) {
  if (!plano.dxf.length) return;
  const heads: Array<0 | 1> = mode === "two" && align.preset !== "overlay" ? [0, 1] : [0];
  ctx.save();
  ctx.globalAlpha = Math.max(0.15, Math.min(1, plano.calib.opacity));
  ctx.strokeStyle = plano.cadLight ? "#111827" : "#e2e8f0";
  ctx.lineWidth = plano.cadLight ? 1.7 : 1.15;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const head of heads) {
    for (const ent of plano.dxf) {
      if (ent.pts.length < 2) continue;
      ctx.beginPath();
      ent.pts.forEach((pt, i) => {
        const m = dxfToMachine(pt, plano.dxfMap);
        const s = machineToScreen(m.z, m.x, mode, align, view, cw, ch, b1, b2, head);
        if (i === 0) ctx.moveTo(s[0], s[1]);
        else ctx.lineTo(s[0], s[1]);
      });
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawF2Head(
  ctx: CanvasRenderingContext2D,
  sim: SimResult,
  head: HeadIndex,
  f2: F2Settings,
  mode: "one" | "two",
  align: VisualAlign,
  view: ViewState,
  cw: number,
  ch: number,
  b1: Parameters<typeof toPlot>[4],
  b2: Parameters<typeof toPlot>[5],
  pathWidth: number,
  cadLight = false,
) {
  if (!f2.enabled && !cadLight) return;
  const toScr = (z: number, x: number) => machineToScreen(z, x, mode, align, view, cw, ch, b1, b2, head);
  const passes = passIndexByBlockId(sim);
  const showProgrammed = cadLight || f2.showProgrammed;
  const showContact = cadLight || f2.showContact;
  const showCircles = cadLight || f2.showRefCircles;
  const drawSettings = f2.enabled ? f2 : { ...f2, enabled: true };

  if (showProgrammed) {
    ctx.save();
    ctx.lineWidth = cadLight ? 1.15 : Math.max(1, pathWidth - 1);
    ctx.setLineDash(cadLight ? [4, 3] : [5, 4]);
    for (const b of sim.blocks) {
      if (!b.points || b.points.length < 2) continue;
      const pass = passes.get(b.id);
      ctx.strokeStyle = cadLight ? pass?.color || "#64748b" : "rgba(226,232,240,.85)";
      ctx.beginPath();
      b.points.forEach((pt, i) => {
        const s = toScr(pt[0], pt[1]);
        if (i === 0) ctx.moveTo(s[0], s[1]);
        else ctx.lineTo(s[0], s[1]);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  if (showContact) {
    ctx.save();
    ctx.lineWidth = cadLight ? Math.max(2.4, pathWidth + 0.6) : Math.max(1.4, pathWidth * 0.85);
    ctx.setLineDash([]);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const b of sim.blocks) {
      if (!b.points || b.points.length < 2) continue;
      if (b.g !== 1 && b.g !== 2 && b.g !== 3) continue;
      const pass = passes.get(b.id);
      ctx.strokeStyle = cadLight ? pass?.color || "#ea580c" : "#f97316";
      ctx.beginPath();
      b.points.forEach((pt, i) => {
        const c = contactPoint(pt[0], pt[1], b.tool, drawSettings);
        const s = toScr(c[0], c[1]);
        if (i === 0) ctx.moveTo(s[0], s[1]);
        else ctx.lineTo(s[0], s[1]);
      });
      ctx.stroke();
    }
    ctx.restore();
  }

  if (showCircles) {
    ctx.save();
    ctx.lineWidth = 1.2;
    for (const pass of cuttingPasses(sim)) {
      ctx.strokeStyle = cadLight ? pass.color : "rgba(249,115,22,.55)";
      const first = pass.blocks[0];
      const last = pass.blocks[pass.blocks.length - 1];
      const marks: Array<{ pt: [number, number]; tool: string | null }> = [
        { pt: first.points[0], tool: first.tool },
        { pt: last.points[last.points.length - 1], tool: last.tool },
      ];
      for (const b of pass.blocks) {
        if ((b.g === 2 || b.g === 3) && b.points.length) {
          marks.push({ pt: b.points[Math.floor(b.points.length / 2)], tool: b.tool });
        }
      }
      for (const mark of marks) {
        drawRoller(ctx, mark.pt[0], mark.pt[1], mark.tool, { ...drawSettings, showRoller: true }, toScr, view.s, cadLight, false);
      }
    }
    ctx.restore();
  }
}

export function drawRoller(
  ctx: CanvasRenderingContext2D,
  z: number,
  xDia: number,
  tool: string | null,
  f2: F2Settings,
  toScr: (z: number, x: number) => [number, number],
  scale: number,
  cadLight = false,
  label = true,
) {
  if (!f2.enabled || !f2.showRoller) return;
  const c = centerPoint(z, xDia, tool, f2);
  const poseR = contactPoint(z, xDia, tool, f2);
  const nose = Math.abs(c[1] - poseR[1]) / 2;
  if (nose < 0.05) return;
  const s = toScr(c[0], c[1]);
  ctx.save();
  ctx.strokeStyle = cadLight ? "#9a3412" : "#fdba74";
  ctx.fillStyle = cadLight ? "rgba(154,52,18,.08)" : "transparent";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(s[0], s[1], Math.max(2, nose * scale), 0, Math.PI * 2);
  if (cadLight) ctx.fill();
  ctx.stroke();
  if (cadLight && label) {
    ctx.fillStyle = "#9a3412";
    ctx.font = "700 10px system-ui, sans-serif";
    ctx.fillText("R" + nose.toFixed(0), s[0] + 4, s[1] - 4);
  }
  ctx.restore();
}

