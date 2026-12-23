import { useEffect, useRef, useState } from "react";
import { arcGeometry } from "../nc/arc";
import { collectHeadBounds, fromPlot, toPlot } from "../nc/visualAlign";
import { isSprayBlock, stateAt } from "../nc/simulate";
import { syncLocalTime, type SyncResult } from "../nc/dual";
import type { HeadIndex, SimResult, VisualAlign } from "../nc/types";
import type { PfPoint } from "../nc/puntoFino";
import { mouseSnapRadiusPx, snapPath, touchSnapRadiusPx } from "../nc/puntoFino";
import { formatXZ } from "../nc/format";
import { type F2Settings } from "../nc/f2";
import { dxfBounds } from "../nc/dxf";
import { imageToMachine, machineToImage, type ImgPt } from "../nc/plano";
import { passLegend, workZoneBounds } from "../nc/passes";
import { drawDxfLayer, drawF2Head, drawPlanoImage, drawRoller, type PlanoDrawState } from "../plot/drawPlano";
import { drawCadRulers, drawLoupe, drawPassLegend, drawWizardPreview, drawZ0Base } from "../plot/cadSheet";
import type { PlanoMode } from "./PlanoPanel";
import type { ProfilePt } from "../nc/profile";
import {
  PAD_B,
  PAD_L,
  fitBox,
  niceStep,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type ViewState,
} from "../plot/view";

interface Props {
  mode: "one" | "two";
  sim1: SimResult | null;
  sim2: SimResult | null;
  sync: SyncResult | null;
  time: number;
  align: VisualAlign;
  theme: "dark" | "light";
  pathWidth: number;
  gColors: Record<0 | 1 | 2 | 3, string>;
  headColors: [string, string];
  selectedLine: number;
  activeHead: HeadIndex;
  puntoFino: boolean;
  pfPts: PfPoint[];
  pfG: 0 | 1 | 2 | 3;
  pfR: number | null;
  onSelectLine: (line: number, head: HeadIndex) => void;
  onPfPoint: (pt: PfPoint) => void;
  fitNonce: number;
  plano: PlanoDrawState;
  f2: F2Settings;
  planoMode: PlanoMode;
  onPlanoTap: (pt: ImgPt) => void;
  onPlanoNudge: (dz: number, dx: number) => void;
  profile: ProfilePt[];
  traceMode: boolean;
  onTraceAdd: (pt: ProfilePt) => void;
  onTraceMove: (index: number, pt: ProfilePt) => void;
  fitProgramNonce: number;
  exportNonce: number;
  onPng: (dataUrl: string) => void;
}

interface LivePf {
  z: number;
  x: number;
  sx: number;
  sy: number;
  fingerX: number;
  fingerY: number;
  touch: boolean;
  snapped: boolean;
  line: number;
}

export function PlotCanvas(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<ViewState>({ s: 1, cz: 200, cr: 200, ready: false });
  const lastSizeRef = useRef({ cw: 0, ch: 0 });
  const dragRef = useRef<{ x: number; y: number; cz: number; cr: number; moved: boolean } | null>(null);
  const pinchRef = useRef<{ d: number; s: number } | null>(null);
  const pfDragRef = useRef(false);
  const planoDragRef = useRef<{ z: number; x: number } | null>(null);
  const profileDragRef = useRef<number | null>(null);
  const hoverRef = useRef<{ z: number; x: number; tool: string | null } | null>(null);
  const loupeRef = useRef<{ x: number; y: number } | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const [livePf, setLivePf] = useState<LivePf | null>(null);
  const livePfRef = useRef<LivePf | null>(null);
  livePfRef.current = livePf;

  const fit = (programOnly = false) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const p = propsRef.current;
    const b1 = collectHeadBounds(p.sim1);
    const b2 = collectHeadBounds(p.sim2);
    let zMin = Infinity, zMax = -Infinity, rMin = Infinity, rMax = -Infinity;
    const add = (sim: SimResult | null, head: HeadIndex) => {
      if (!sim) return;
      for (const b of sim.blocks) {
        for (const pt of b.points || []) {
          const q = p.mode === "two" ? toPlot(head, pt[0], pt[1], p.align, b1, b2) : { z: pt[0], r: pt[1] / 2 };
          zMin = Math.min(zMin, q.z);
          zMax = Math.max(zMax, q.z);
          rMin = Math.min(rMin, q.r);
          rMax = Math.max(rMax, q.r);
        }
      }
    };
    add(p.sim1, 0);
    if (p.mode === "two") add(p.sim2, 1);
    const simBox = isFinite(zMin) ? { zMin, zMax, rMin, rMax } : null;
    if (programOnly) {
      const zones = [workZoneBounds(p.sim1), p.mode === "two" ? workZoneBounds(p.sim2) : null];
      let any = false;
      zones.forEach((zone, idx) => {
        if (!zone) return;
        const head: HeadIndex = idx === 1 ? 1 : 0;
        const q0 = p.mode === "two" ? toPlot(head, zone.zMin, zone.xMin, p.align, b1, b2) : { z: zone.zMin, r: zone.xMin / 2 };
        const q1 = p.mode === "two" ? toPlot(head, zone.zMax, zone.xMax, p.align, b1, b2) : { z: zone.zMax, r: zone.xMax / 2 };
        if (!any) {
          zMin = Math.min(q0.z, q1.z);
          zMax = Math.max(q0.z, q1.z);
          rMin = Math.min(q0.r, q1.r);
          rMax = Math.max(q0.r, q1.r);
          any = true;
        } else {
          zMin = Math.min(zMin, q0.z, q1.z);
          zMax = Math.max(zMax, q0.z, q1.z);
          rMin = Math.min(rMin, q0.r, q1.r);
          rMax = Math.max(rMax, q0.r, q1.r);
        }
      });
    }
    for (const pt of programOnly ? [] : p.profile) {
      const q = p.mode === "two" ? toPlot(p.activeHead, pt.z, pt.x, p.align, b1, b2) : { z: pt.z, r: pt.x / 2 };
      zMin = Math.min(zMin, q.z);
      zMax = Math.max(zMax, q.z);
      rMin = Math.min(rMin, q.r);
      rMax = Math.max(rMax, q.r);
    }
    if (!programOnly && p.plano.image && p.plano.calib.imgW) {
      const corners = [
        imageToMachine(p.plano.calib, 0, 0),
        imageToMachine(p.plano.calib, p.plano.calib.imgW, 0),
        imageToMachine(p.plano.calib, p.plano.calib.imgW, p.plano.calib.imgH),
        imageToMachine(p.plano.calib, 0, p.plano.calib.imgH),
      ];
      const heads: HeadIndex[] = p.mode === "two" && p.align.preset !== "overlay" ? [0, 1] : [0];
      for (const c of corners) {
        for (const head of heads) {
          const q = p.mode === "two" ? toPlot(head, c.z, c.x, p.align, b1, b2) : { z: c.z, r: c.x / 2 };
          zMin = Math.min(zMin, q.z);
          zMax = Math.max(zMax, q.z);
          rMin = Math.min(rMin, q.r);
          rMax = Math.max(rMax, q.r);
        }
      }
    }
    if (!programOnly && p.plano.dxf.length) {
      const box = dxfBounds(p.plano.dxf, p.plano.dxfMap);
      if (box) {
        const heads: HeadIndex[] = p.mode === "two" && p.align.preset !== "overlay" ? [0, 1] : [0];
        const corners = [
          { z: box.zMin, x: box.xMin },
          { z: box.zMin, x: box.xMax },
          { z: box.zMax, x: box.xMin },
          { z: box.zMax, x: box.xMax },
        ];
        let dz0 = Infinity, dz1 = -Infinity, dr0 = Infinity, dr1 = -Infinity;
        for (const c of corners) {
          for (const head of heads) {
            const q = p.mode === "two" ? toPlot(head, c.z, c.x, p.align, b1, b2) : { z: c.z, r: c.x / 2 };
            dz0 = Math.min(dz0, q.z);
            dz1 = Math.max(dz1, q.z);
            dr0 = Math.min(dr0, q.r);
            dr1 = Math.max(dr1, q.r);
          }
        }
        const overlap = !!simBox && dz0 <= simBox.zMax && dz1 >= simBox.zMin && dr0 <= simBox.rMax && dr1 >= simBox.rMin;
        if (!overlap) {
          zMin = dz0;
          zMax = dz1;
          rMin = dr0;
          rMax = dr1;
        } else {
          zMin = Math.min(zMin, dz0);
          zMax = Math.max(zMax, dz1);
          rMin = Math.min(rMin, dr0);
          rMax = Math.max(rMax, dr1);
        }
      }
    }
    const view = viewRef.current;
    if (!isFinite(zMin)) {
      view.s = 1;
      view.cz = 200;
      view.cr = p.mode === "two" ? 0 : 200;
      view.ready = true;
    } else {
      fitBox(view, zMin, zMax, rMin, rMax, cw, ch, p.mode === "two");
    }
    draw();
  };

  const draw = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const p = propsRef.current;
    const view = viewRef.current;
    if (!view.ready) fit();
    const prev = lastSizeRef.current;
    if (cw < 2 || ch < 2) return;
    if (view.ready && prev.cw > 0 && prev.ch > 0 && (prev.cw !== cw || prev.ch !== ch) && view.s > 0) {
      if (p.mode === "two") {
        view.cr -= (prev.cw - cw) / (2 * view.s);
        view.cz += (prev.ch - ch) / (2 * view.s);
      } else {
        view.cz += (prev.cw - cw) / (2 * view.s);
        view.cr += (prev.ch - ch) / (2 * view.s);
      }
    }
    lastSizeRef.current = { cw, ch };
    const cad = p.plano.cadLight;
    const dark = !cad && p.theme === "dark";
    ctx.fillStyle = cad ? "#ffffff" : dark ? "#0e1116" : "#f4f6f9";
    ctx.fillRect(0, 0, cw, ch);
    const vert = p.mode === "two";
    const b1 = collectHeadBounds(p.sim1);
    const b2 = collectHeadBounds(p.sim2);
    drawPlanoImage(ctx, p.plano, p.mode, p.align, view, cw, ch, b1, b2);
    drawDxfLayer(ctx, p.plano, p.mode, p.align, view, cw, ch, b1, b2);
    drawGrid(ctx, view, cw, ch, vert, dark, cad);
    if (cad) drawZ0Base(ctx, view, cw, ch, vert);
    const t1 = p.mode === "two" && p.sync ? syncLocalTime(p.sync, 0, p.time) : p.time;
    const t2 = p.mode === "two" && p.sync ? syncLocalTime(p.sync, 1, p.time) : 0;
    if (p.sim1) drawHead(ctx, p.sim1, 0, t1, p, view, cw, ch, vert, b1, b2, p.mode === "one" ? p.gColors[1] : p.headColors[0]);
    if (p.mode === "two" && p.sim2) drawHead(ctx, p.sim2, 1, t2, p, view, cw, ch, vert, b1, b2, p.headColors[1]);
    if (p.sim1) drawF2Head(ctx, p.sim1, 0, p.f2, p.mode, p.align, view, cw, ch, b1, b2, p.pathWidth, cad);
    if (p.mode === "two" && p.sim2) drawF2Head(ctx, p.sim2, 1, p.f2, p.mode, p.align, view, cw, ch, b1, b2, p.pathWidth, cad);
    drawProfile(ctx, p, view, cw, ch, vert, b1, b2);
    drawLiveRoller(ctx, p, view, cw, ch, vert, b1, b2, livePfRef.current, hoverRef.current);
    drawAxes(ctx, view, cw, ch, vert, dark, p);
    if (cad) {
      drawCadRulers(ctx, view, cw, ch, vert);
      drawPassLegend(ctx, passLegend(p.sim1, p.f2), cw, ch);
    }
    const preview = loupeRef.current;
    if (preview && (p.planoMode === "z0" || p.planoMode === "x0")) {
      drawWizardPreview(ctx, p.planoMode, preview.x, preview.y, cw, ch, vert);
    }
    drawPf(ctx, p, view, cw, ch, vert, b1, b2);
    const live = livePfRef.current;
    if (p.puntoFino && live) {
      const q = p.mode === "two" ? toPlot(p.activeHead, live.z, live.x, p.align, b1, b2) : { z: live.z, r: live.x / 2 };
      const s = worldToScreen(q.z, q.r, view, cw, ch, vert);
      ctx.save();
      ctx.strokeStyle = "#f8fafc";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(s[0] - 12, s[1]);
      ctx.lineTo(s[0] + 12, s[1]);
      ctx.moveTo(s[0], s[1] - 12);
      ctx.lineTo(s[0], s[1] + 12);
      ctx.stroke();
      ctx.restore();
    }
    const loupe = loupeRef.current;
    if (loupe && wizardTapMode(p.planoMode)) {
      const snap = document.createElement("canvas");
      snap.width = canvas.width;
      snap.height = canvas.height;
      const snapCtx = snap.getContext("2d");
      if (snapCtx) {
        snapCtx.drawImage(canvas, 0, 0);
        drawLoupe(ctx, snap, loupe.x, loupe.y, dpr, cw, ch);
      }
    }
    publishDebug(canvas, p, view, cw, ch, b1, b2);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(canvas);
    draw();
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    draw();
    // redraw on visual props; view stays put
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    props.sim1,
    props.sim2,
    props.time,
    props.align,
    props.theme,
    props.pathWidth,
    props.gColors,
    props.headColors,
    props.selectedLine,
    props.puntoFino,
    props.pfPts,
    props.pfG,
    props.pfR,
    props.mode,
    props.activeHead,
    props.plano,
    props.f2,
    props.planoMode,
    props.profile,
    props.traceMode,
    props.fitProgramNonce,
    props.exportNonce,
    livePf,
  ]);

  useEffect(() => {
    if (!props.puntoFino) {
      setLivePf(null);
      pfDragRef.current = false;
    }
  }, [props.puntoFino]);

  useEffect(() => {
    if (props.fitNonce > 0) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fitNonce]);

  useEffect(() => {
    if (props.fitProgramNonce > 0) fit(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.fitProgramNonce]);

  useEffect(() => {
    if (props.exportNonce <= 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    draw();
    propsRef.current.onPng(canvas.toDataURL("image/png"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.exportNonce]);

  useEffect(() => {
    viewRef.current.ready = false;
    fit();
    // fit when switching 1/2 heads
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.mode]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const { x, y } = localXY(ev);
      const vert = propsRef.current.mode === "two";
      zoomAt(viewRef.current, x, y, ev.deltaY < 0 ? 1.12 : 1 / 1.12, canvas.clientWidth, canvas.clientHeight, vert);
      draw();
    };
    const onTouchMove = (ev: TouchEvent) => {
      if (ev.touches.length === 2 && pinchRef.current) {
        ev.preventDefault();
        const a = ev.touches[0];
        const b = ev.touches[1];
        const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
        const r = canvas.getBoundingClientRect();
        const mx = (a.clientX + b.clientX) / 2 - r.left;
        const my = (a.clientY + b.clientY) / 2 - r.top;
        const f = d / pinchRef.current.d;
        const vert = propsRef.current.mode === "two";
        viewRef.current.s = pinchRef.current.s;
        zoomAt(viewRef.current, mx, my, f, canvas.clientWidth, canvas.clientHeight, vert);
        pinchRef.current.d = d;
        pinchRef.current.s = viewRef.current.s;
        draw();
      }
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("touchmove", onTouchMove);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const localXY = (ev: { clientX: number; clientY: number }) => {
    const canvas = canvasRef.current!;
    const r = canvas.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };

  const pointerProgram = (sx: number, sy: number, pointerType: string): LivePf => {
    const canvas = canvasRef.current!;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const p = propsRef.current;
    const view = viewRef.current;
    const touch = pointerType === "touch" || pointerType === "pen";
    // El punto se coloca exactamente donde se toca o se hace clic. Sin desfase vertical.
    const ax = sx;
    const ay = sy;
    const [zPlot, rPlot] = screenToWorld(ax, ay, view, cw, ch, p.mode === "two");
    const b1 = collectHeadBounds(p.sim1);
    const b2 = collectHeadBounds(p.sim2);
    let head: HeadIndex = p.activeHead;
    if (p.mode === "two") {
      if (p.align.preset === "overlay") head = p.activeHead;
      else head = rPlot >= 0 ? 0 : 1;
    }
    let z = zPlot;
    let x = rPlot * 2;
    if (p.mode === "two") {
      const real = fromPlot(head, zPlot, rPlot, p.align, b1, b2);
      z = real.z;
      x = real.x;
    }
    const sim = head === 0 ? p.sim1 : p.sim2;
    let snapped = false;
    let line = 0;
    if (sim) {
      const hit = snapPath(
        sim,
        (pz, px) => {
          const q = p.mode === "two" ? toPlot(head, pz, px, p.align, b1, b2) : { z: pz, r: px / 2 };
          return worldToScreen(q.z, q.r, view, cw, ch, p.mode === "two");
        },
        ax,
        ay,
        touch ? touchSnapRadiusPx() : mouseSnapRadiusPx(),
      );
      if (hit) {
        z = hit.z;
        x = hit.x;
        snapped = true;
        line = hit.line;
      }
    }
    const q = p.mode === "two" ? toPlot(head, z, x, p.align, b1, b2) : { z, r: x / 2 };
    const scr = worldToScreen(q.z, q.r, view, cw, ch, p.mode === "two");
    return { z, x, sx: scr[0], sy: scr[1], fingerX: sx, fingerY: sy, touch, snapped, line };
  };

  const hitProfile = (sx: number, sy: number) => {
    const canvas = canvasRef.current;
    const p = propsRef.current;
    if (!canvas) return null;
    const view = viewRef.current;
    const b1 = collectHeadBounds(p.sim1);
    const b2 = collectHeadBounds(p.sim2);
    let best = -1;
    let bestD = 18;
    p.profile.forEach((pt, i) => {
      const q = p.mode === "two" ? toPlot(p.activeHead, pt.z, pt.x, p.align, b1, b2) : { z: pt.z, r: pt.x / 2 };
      const s = worldToScreen(q.z, q.r, view, canvas.clientWidth, canvas.clientHeight, p.mode === "two");
      const d = Math.hypot(s[0] - sx, s[1] - sy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best >= 0 ? best : null;
  };

  const screenToMachine = (sx: number, sy: number) => {
    const canvas = canvasRef.current!;
    const p = propsRef.current;
    const view = viewRef.current;
    const [zPlot, rPlot] = screenToWorld(sx, sy, view, canvas.clientWidth, canvas.clientHeight, p.mode === "two");
    if (p.mode !== "two") return { z: zPlot, x: rPlot * 2 };
    const b1 = collectHeadBounds(p.sim1);
    const b2 = collectHeadBounds(p.sim2);
    const head: HeadIndex = p.align.preset === "overlay" ? p.activeHead : rPlot >= 0 ? 0 : 1;
    return fromPlot(head, zPlot, rPlot, p.align, b1, b2);
  };

  return (
    <>
    <canvas
      ref={canvasRef}
      className={"plot-canvas" + (props.puntoFino ? " prec" : "")}
      data-testid="plot-canvas"
      data-align-preset={props.align.preset}
      data-align-sepx={String(props.align.sepX)}
      data-align-dz={String(props.align.dz)}
      data-touch-offset="0"
      data-cad-light={props.plano.cadLight ? "1" : "0"}
      data-plano-mode={props.planoMode}
      onPointerDown={(ev) => {
        (ev.target as HTMLCanvasElement).setPointerCapture(ev.pointerId);
        const { x, y } = localXY(ev);
        dragRef.current = { x, y, cz: viewRef.current.cz, cr: viewRef.current.cr, moved: false };
        const p = propsRef.current;
        if (wizardTapMode(p.planoMode)) {
          loupeRef.current = { x, y };
          draw();
        }
        if (p.planoMode === "idle" && !p.plano.calib.locked && (p.plano.image || p.plano.dxf.length) && !p.puntoFino && !p.traceMode) {
          planoDragRef.current = screenToMachine(x, y);
        }
        if (p.traceMode && p.planoMode === "idle" && !p.puntoFino) {
          profileDragRef.current = hitProfile(x, y);
        }
        if (p.puntoFino && p.planoMode === "idle") {
          pfDragRef.current = true;
          setLivePf(pointerProgram(x, y, ev.pointerType));
        }
      }}
      onPointerMove={(ev) => {
        if (pinchRef.current) return;
        const { x, y } = localXY(ev);
        const hover = pointerProgram(x, y, ev.pointerType);
        const sim = propsRef.current.sim1;
        hoverRef.current = { z: hover.z, x: hover.x, tool: sim ? stateAt(sim, propsRef.current.time).tool : null };
        if (wizardTapMode(propsRef.current.planoMode)) loupeRef.current = { x, y };
        const d = dragRef.current;
        if (!d) {
          draw();
          return;
        }
        if (Math.hypot(x - d.x, y - d.y) > 4) d.moved = true;
        if (wizardTapMode(propsRef.current.planoMode)) {
          draw();
          return;
        }
        if (propsRef.current.puntoFino && pfDragRef.current && propsRef.current.planoMode === "idle") {
          setLivePf(pointerProgram(x, y, ev.pointerType));
          return;
        }
        if (profileDragRef.current != null && d.moved) {
          const m = screenToMachine(x, y);
          propsRef.current.onTraceMove(profileDragRef.current, { z: m.z, x: m.x });
          return;
        }
        if (planoDragRef.current && d.moved) {
          const now = screenToMachine(x, y);
          const prev = planoDragRef.current;
          propsRef.current.onPlanoNudge(now.z - prev.z, now.x - prev.x);
          planoDragRef.current = now;
          return;
        }
        if (!propsRef.current.puntoFino && d.moved && propsRef.current.planoMode === "idle" && (propsRef.current.plano.calib.locked || (!propsRef.current.plano.image && !propsRef.current.plano.dxf.length))) {
          const canvas = canvasRef.current!;
          const view = viewRef.current;
          const vert = propsRef.current.mode === "two";
          const a = screenToWorld(d.x, d.y, { ...view, cz: d.cz, cr: d.cr }, canvas.clientWidth, canvas.clientHeight, vert);
          const b = screenToWorld(x, y, { ...view, cz: d.cz, cr: d.cr }, canvas.clientWidth, canvas.clientHeight, vert);
          view.cz = d.cz + (a[0] - b[0]);
          view.cr = d.cr + (a[1] - b[1]);
          draw();
        }
      }}
      onPointerUp={(ev) => {
        const d = dragRef.current;
        dragRef.current = null;
        planoDragRef.current = null;
        const { x, y } = localXY(ev);
        const p = propsRef.current;
        const draggedProfile = profileDragRef.current;
        profileDragRef.current = null;
        if (p.traceMode && p.planoMode === "idle" && !p.puntoFino && (!d || !d.moved) && draggedProfile == null) {
          const m = screenToMachine(x, y);
          p.onTraceAdd({ z: m.z, x: m.x });
          return;
        }
        if (wizardTapMode(p.planoMode) && p.plano.image) {
          const tap = loupeRef.current || { x, y };
          const m = screenToMachine(tap.x, tap.y);
          loupeRef.current = null;
          p.onPlanoTap(machineToImage(p.plano.calib, m.z, m.x));
          draw();
          return;
        }
        loupeRef.current = null;
        if (p.puntoFino && p.planoMode === "idle") {
          const hit = pointerProgram(x, y, ev.pointerType);
          pfDragRef.current = false;
          setLivePf(hit);
          p.onPfPoint({ z: hit.z, x: hit.x, snapped: hit.snapped, line: hit.line });
          return;
        }
        if (!d || d.moved) return;
        pickLine(x, y);
      }}
      onPointerLeave={() => {
        hoverRef.current = null;
        loupeRef.current = null;
        draw();
      }}
      onTouchStart={(ev) => {
        if (ev.touches.length === 2) {
          const a = ev.touches[0];
          const b = ev.touches[1];
          pinchRef.current = { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY), s: viewRef.current.s };
        }
      }}
      onTouchEnd={() => {
        pinchRef.current = null;
      }}
    />
    {props.puntoFino && livePf?.touch && (
      <div
        className="pf-pill"
        data-testid="pf-pill"
        style={{
          left: Math.max(8, Math.min((canvasRef.current?.clientWidth || 240) - 168, livePf.fingerX - 54)),
          top: Math.max(8, livePf.fingerY - 52),
        }}
      >
        {formatXZ(livePf.x, livePf.z)}
        {livePf.snapped ? " · imán" : ""}
      </div>
    )}
    </>
  );

  function pickLine(sx: number, sy: number) {
    const canvas = canvasRef.current!;
    const p = propsRef.current;
    const view = viewRef.current;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const b1 = collectHeadBounds(p.sim1);
    const b2 = collectHeadBounds(p.sim2);
    let best: { d: number; line: number; head: HeadIndex } | null = null as { d: number; line: number; head: HeadIndex } | null;
    const consider = (sim: SimResult | null, head: HeadIndex) => {
      if (!sim) return;
      for (const b of sim.blocks) {
        const pts = b.points || [];
        for (let i = 1; i < pts.length; i++) {
          const a = p.mode === "two" ? toPlot(head, pts[i - 1][0], pts[i - 1][1], p.align, b1, b2) : { z: pts[i - 1][0], r: pts[i - 1][1] / 2 };
          const c = p.mode === "two" ? toPlot(head, pts[i][0], pts[i][1], p.align, b1, b2) : { z: pts[i][0], r: pts[i][1] / 2 };
          const pa = worldToScreen(a.z, a.r, view, cw, ch, p.mode === "two");
          const pc = worldToScreen(c.z, c.r, view, cw, ch, p.mode === "two");
          const d = distToSeg(sx, sy, pa[0], pa[1], pc[0], pc[1]);
          if (d < 12 && (!best || d < best.d)) best = { d, line: b.line, head };
        }
      }
    };
    consider(p.sim1, 0);
    if (p.mode === "two") consider(p.sim2, 1);
    const hit = best;
    if (hit) p.onSelectLine(hit.line, hit.head);
  }
}

function publishDebug(
  canvas: HTMLCanvasElement,
  p: Props,
  view: ViewState,
  cw: number,
  ch: number,
  b1: ReturnType<typeof collectHeadBounds>,
  b2: ReturnType<typeof collectHeadBounds>,
) {
  const project = (z: number, x: number, head: HeadIndex = 0) => {
    const q = p.mode === "two" ? toPlot(head, z, x, p.align, b1, b2) : { z, r: x / 2 };
    const s = worldToScreen(q.z, q.r, view, cw, ch, p.mode === "two");
    return { sx: s[0], sy: s[1] };
  };
  const samplePath = () => {
    const out: Array<{ sx: number; sy: number; z: number; x: number; head: HeadIndex; line: number; kind: string }> = [];
    const panel = canvas.parentElement?.querySelector(".pf-panel") as HTMLElement | null;
    const panelTop = panel ? panel.getBoundingClientRect().top - canvas.getBoundingClientRect().top : ch;
    const take = (sim: SimResult | null, head: HeadIndex) => {
      if (!sim) return;
      for (const b of sim.blocks) {
        const pts = b.points || [];
        if (pts.length < 2) continue;
        const picks: Array<{ pt: number[]; kind: string }> = [
          { pt: pts[0], kind: "endpoint" },
          { pt: pts[pts.length - 1], kind: "endpoint" },
          { pt: pts[Math.floor(pts.length / 2)], kind: pts.length > 2 ? "segment" : "midpoint" },
        ];
        if (pts.length === 2) {
          picks.push({
            pt: [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2],
            kind: "midpoint",
          });
        }
        for (const pick of picks) {
          const scr = project(pick.pt[0], pick.pt[1], head);
          if (scr.sx > 16 && scr.sy > 16 && scr.sx < cw - 16 && scr.sy < Math.min(ch - 24, panelTop - 12)) {
            out.push({ sx: scr.sx, sy: scr.sy, z: pick.pt[0], x: pick.pt[1], head, line: b.line, kind: pick.kind });
          }
        }
      }
    };
    take(p.sim1, 0);
    if (p.mode === "two") take(p.sim2, 1);
    return out;
  };
  const distToPathMm = (z: number, x: number, head: HeadIndex = 0) => {
    const sim = head === 0 ? p.sim1 : p.sim2;
    if (!sim) return Infinity;
    let best = Infinity;
    for (const b of sim.blocks) {
      const pts = b.points || [];
      for (let i = 1; i < pts.length; i++) {
        const z0 = pts[i - 1][0];
        const x0 = pts[i - 1][1];
        const z1 = pts[i][0];
        const x1 = pts[i][1];
        const vz = z1 - z0;
        const vx = x1 - x0;
        const ll = vz * vz + vx * vx;
        const u = ll < 1e-12 ? 0 : Math.max(0, Math.min(1, ((z - z0) * vz + (x - x0) * vx) / ll));
        const d = Math.hypot(z - (z0 + vz * u), (x - (x0 + vx * u)) / 2);
        if (d < best) best = d;
      }
    }
    return best;
  };
  (window as unknown as { __vfPlot?: unknown }).__vfPlot = {
    view: { ...view },
    mode: p.mode,
    project,
    samplePath,
    distToPathMm,
    canvasBox: () => canvas.getBoundingClientRect(),
    touchOffsetPx: 0,
  };
}

function drawProfile(
  ctx: CanvasRenderingContext2D,
  p: Props,
  view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
  b1: ReturnType<typeof collectHeadBounds>,
  b2: ReturnType<typeof collectHeadBounds>,
) {
  if (!p.profile.length) return;
  const heads: HeadIndex[] = p.mode === "two" && p.align.preset !== "overlay" ? [0, 1] : [p.activeHead];
  for (const head of heads) {
    ctx.save();
    ctx.strokeStyle = "#22d3ee";
    ctx.fillStyle = "#22d3ee";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    p.profile.forEach((pt, i) => {
      const q = p.mode === "two" ? toPlot(head, pt.z, pt.x, p.align, b1, b2) : { z: pt.z, r: pt.x / 2 };
      const s = worldToScreen(q.z, q.r, view, cw, ch, vert);
      if (i === 0) ctx.moveTo(s[0], s[1]);
      else ctx.lineTo(s[0], s[1]);
    });
    ctx.stroke();
    p.profile.forEach((pt) => {
      const q = p.mode === "two" ? toPlot(head, pt.z, pt.x, p.align, b1, b2) : { z: pt.z, r: pt.x / 2 };
      const s = worldToScreen(q.z, q.r, view, cw, ch, vert);
      ctx.beginPath();
      ctx.arc(s[0], s[1], 4.5, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();
  }
}

function drawLiveRoller(
  ctx: CanvasRenderingContext2D,
  p: Props,
  view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
  b1: ReturnType<typeof collectHeadBounds>,
  b2: ReturnType<typeof collectHeadBounds>,
  live: LivePf | null,
  hover: { z: number; x: number; tool: string | null } | null,
) {
  if ((!p.f2.enabled && !p.plano.cadLight) || (!p.f2.showRoller && !p.plano.cadLight)) return;
  const toScr = (head: HeadIndex) => (z: number, x: number) => {
    const q = p.mode === "two" ? toPlot(head, z, x, p.align, b1, b2) : { z, r: x / 2 };
    return worldToScreen(q.z, q.r, view, cw, ch, vert);
  };
  if (p.puntoFino && live) {
    const tool = p.sim1 ? stateAt(p.sim1, p.time).tool : null;
    drawRoller(ctx, live.z, live.x, tool, rollerSettings(p), toScr(p.activeHead), view.s, p.plano.cadLight);
    return;
  }
  if (p.sim1) {
    const st = stateAt(p.sim1, p.mode === "two" && p.sync ? syncLocalTime(p.sync, 0, p.time) : p.time);
    if (st.z != null && st.x != null) drawRoller(ctx, st.z, st.x, st.tool, rollerSettings(p), toScr(0), view.s, p.plano.cadLight);
  }
  if (p.mode === "two" && p.sim2 && p.sync) {
    const st = stateAt(p.sim2, syncLocalTime(p.sync, 1, p.time));
    if (st.z != null && st.x != null) drawRoller(ctx, st.z, st.x, st.tool, rollerSettings(p), toScr(1), view.s, p.plano.cadLight);
  }
  if (hover) {
    const tool = hover.tool;
    drawRoller(ctx, hover.z, hover.x, tool, rollerSettings(p), toScr(p.activeHead), view.s, p.plano.cadLight);
  }
}

function rollerSettings(p: Props) {
  if (!p.plano.cadLight) return p.f2;
  return { ...p.f2, enabled: true, showRoller: true };
}

function distToSeg(px: number, py: number, x0: number, y0: number, x1: number, y1: number): number {
  const vx = x1 - x0, vy = y1 - y0;
  const ll = vx * vx + vy * vy;
  const u = ll < 1e-12 ? 0 : Math.max(0, Math.min(1, ((px - x0) * vx + (py - y0) * vy) / ll));
  return Math.hypot(px - (x0 + u * vx), py - (y0 + u * vy));
}

function wizardTapMode(mode: PlanoMode): boolean {
  return mode === "calib" || mode === "origin" || mode === "z0" || mode === "x0";
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
  dark: boolean,
  cad = false,
) {
  void dark;
  ctx.save();
  ctx.strokeStyle = cad ? "rgba(148,163,184,.45)" : dark ? "rgba(58,70,88,.55)" : "rgba(71,85,105,.35)";
  ctx.lineWidth = 1;
  const step = cad ? 20 : niceStep(90 / view.s);
  const [zA] = screenToWorld(PAD_L, 0, view, cw, ch, vert);
  const [zB] = screenToWorld(cw, ch - PAD_B, view, cw, ch, vert);
  const z0 = Math.min(zA, zB);
  const z1 = Math.max(zA, zB);
  for (let z = Math.floor(z0 / step) * step; z <= z1 + 1e-9; z += step) {
    const a = worldToScreen(z, 0, view, cw, ch, vert);
    ctx.beginPath();
    if (vert) {
      ctx.moveTo(PAD_L, a[1]);
      ctx.lineTo(cw, a[1]);
    } else {
      ctx.moveTo(a[0], 0);
      ctx.lineTo(a[0], ch - PAD_B);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawAxes(
  ctx: CanvasRenderingContext2D,
  _view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
  dark: boolean,
  p: Props,
) {
  void _view;
  ctx.save();
  const cad = p.plano.cadLight;
  ctx.fillStyle = cad ? "rgba(255,255,255,.94)" : dark ? "rgba(14,17,22,.94)" : "rgba(244,246,249,.94)";
  ctx.fillRect(0, 0, PAD_L, ch);
  ctx.fillRect(0, ch - PAD_B, cw, PAD_B);
  ctx.strokeStyle = cad ? "#94a3b8" : dark ? "#3a4558" : "#64748b";
  ctx.beginPath();
  ctx.moveTo(PAD_L + 0.5, 0);
  ctx.lineTo(PAD_L + 0.5, ch - PAD_B + 0.5);
  ctx.lineTo(cw, ch - PAD_B + 0.5);
  ctx.stroke();
  ctx.fillStyle = cad ? "#334155" : dark ? "#a3afc0" : "#334155";
  ctx.font = "11px system-ui, sans-serif";
  if (!cad) ctx.fillText(vert ? "Z mm" : "Ø mm", 6, 14);
  ctx.textAlign = "right";
  ctx.fillText(vert ? (cad ? "r mm" : "Ø mm") : cad ? "Z mm  (Z mayor a la izquierda)" : "Z mm  (Z mayor a la izquierda)", cw - 8, ch - 8);
  if (vert) {
    ctx.textAlign = "left";
    ctx.fillStyle = p.headColors[1];
    ctx.fillText("C2", PAD_L + 8, ch - PAD_B - 10);
    ctx.textAlign = "right";
    ctx.fillStyle = p.headColors[0];
    ctx.fillText("C1", cw - 8, ch - PAD_B - 10);
  }
  ctx.restore();
}

function drawHead(
  ctx: CanvasRenderingContext2D,
  sim: SimResult,
  head: HeadIndex,
  t: number,
  p: Props,
  view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
  b1: ReturnType<typeof collectHeadBounds>,
  b2: ReturnType<typeof collectHeadBounds>,
  fallback: string,
) {
  const st = stateAt(sim, t);
  sim.blocks.forEach((b, i) => {
    if (!b.points || b.points.length < 2) return;
    const rapid = b.g === 0 || b.kind === "g30" || b.kind === "g28";
    let col = fallback;
    if (p.mode === "one") {
      const g = (b.g === 0 || b.g === 1 || b.g === 2 || b.g === 3 ? b.g : 1) as 0 | 1 | 2 | 3;
      col = rapid ? p.gColors[0] : p.gColors[g];
    }
    if (isSprayBlock(b)) col = "#eab308";
    const cur = i === st.index;
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = cur ? p.pathWidth + 1.2 : rapid ? Math.max(1.2, p.pathWidth - 0.6) : p.pathWidth;
    ctx.globalAlpha = p.plano.cadLight ? (rapid ? 0.45 : 0.12) : p.f2.enabled ? (cur ? 0.7 : 0.38) : cur ? 1 : i < st.index ? 0.88 : 0.4;
    ctx.setLineDash(rapid || (p.f2.enabled && p.f2.showProgrammed) ? [7, 5] : []);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    b.points.forEach((pt, k) => {
      const q = p.mode === "two" ? toPlot(head, pt[0], pt[1], p.align, b1, b2) : { z: pt[0], r: pt[1] / 2 };
      const s = worldToScreen(q.z, q.r, view, cw, ch, vert);
      if (k === 0) ctx.moveTo(s[0], s[1]);
      else ctx.lineTo(s[0], s[1]);
    });
    ctx.stroke();
    ctx.restore();
    if (b.line === p.selectedLine && (p.mode === "one" || head === p.activeHead)) {
      ctx.save();
      ctx.strokeStyle = "#ff2d78";
      ctx.lineWidth = Math.max(p.pathWidth + 2.4, 5);
      ctx.beginPath();
      b.points.forEach((pt, k) => {
        const q = p.mode === "two" ? toPlot(head, pt[0], pt[1], p.align, b1, b2) : { z: pt[0], r: pt[1] / 2 };
        const s = worldToScreen(q.z, q.r, view, cw, ch, vert);
        if (k === 0) ctx.moveTo(s[0], s[1]);
        else ctx.lineTo(s[0], s[1]);
      });
      ctx.stroke();
      ctx.restore();
    }
  });
  if (st.x != null && st.z != null) {
    const q = p.mode === "two" ? toPlot(head, st.z, st.x, p.align, b1, b2) : { z: st.z, r: st.x / 2 };
    const s = worldToScreen(q.z, q.r, view, cw, ch, vert);
    ctx.save();
    ctx.beginPath();
    ctx.arc(s[0], s[1], 7, 0, Math.PI * 2);
    ctx.fillStyle = fallback;
    ctx.globalAlpha = 0.35;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = fallback;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = fallback;
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillText(p.mode === "two" ? (head === 0 ? "C1" : "C2") : st.tool || "", s[0] + 10, s[1] - 8);
    ctx.restore();
  }
}

function drawPf(
  ctx: CanvasRenderingContext2D,
  p: Props,
  view: ViewState,
  cw: number,
  ch: number,
  vert: boolean,
  b1: ReturnType<typeof collectHeadBounds>,
  b2: ReturnType<typeof collectHeadBounds>,
) {
  if (!p.puntoFino) return;
  const toScr = (z: number, x: number) => {
    const q = p.mode === "two" ? toPlot(p.activeHead, z, x, p.align, b1, b2) : { z, r: x / 2 };
    return worldToScreen(q.z, q.r, view, cw, ch, vert);
  };
  if (p.pfPts.length === 2) {
    const a = p.pfPts[0];
    const b = p.pfPts[1];
    ctx.save();
    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = 2.5;
    ctx.setLineDash([7, 4]);
    ctx.beginPath();
    if (p.pfG === 2 || p.pfG === 3) {
      const rr = p.pfR == null ? Math.hypot(b.z - a.z, (b.x - a.x) / 2) : p.pfR;
      const geo = arcGeometry(a.z, a.x, b.z, b.x, rr, p.pfG === 2);
      if (geo) {
        const steps = Math.max(12, Math.ceil(Math.abs(geo.da) / (Math.PI / 48)));
        for (let i = 0; i <= steps; i++) {
          const ang = geo.a0 + (geo.da * i) / steps;
          const z = geo.cz + geo.radius * Math.cos(ang);
          const rx = geo.cx + geo.radius * Math.sin(ang);
          const s = toScr(z, 2 * rx);
          if (i === 0) ctx.moveTo(s[0], s[1]);
          else ctx.lineTo(s[0], s[1]);
        }
      } else {
        const p0 = toScr(a.z, a.x);
        const p1 = toScr(b.z, b.x);
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
      }
    } else {
      const p0 = toScr(a.z, a.x);
      const p1 = toScr(b.z, b.x);
      ctx.moveTo(p0[0], p0[1]);
      ctx.lineTo(p1[0], p1[1]);
    }
    ctx.stroke();
    ctx.restore();
  }
  const cols = ["#fbbf24", "#f472b6"];
  p.pfPts.forEach((pt, i) => {
    const s = toScr(pt.z, pt.x);
    ctx.save();
    ctx.strokeStyle = cols[i];
    ctx.fillStyle = cols[i];
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(s[0], s[1], 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(s[0], s[1], 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = "700 12px system-ui, sans-serif";
    ctx.fillText("P" + (i + 1), s[0] + 10, s[1] - 10);
    ctx.restore();
  });
}
