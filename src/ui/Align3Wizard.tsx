import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { collectHeadBounds, fromPlot, toPlot } from "../nc/visualAlign";
import type { HeadIndex, SimResult, VisualAlign } from "../nc/types";
import { contactPoint, type F2Settings } from "../nc/f2";
import { passIndexByBlockId } from "../nc/passes";
import { imageToMachine, type ImgPt, type PlanoCalib } from "../nc/plano";
import { EMPTY_ALIGN3, formatAlign3Summary, solveAlign3, type Align3Pair, type Align3Result, type Align3Saved, type PathPt } from "../nc/align3";
import { drawLoupe } from "../plot/cadSheet";
import { screenToWorld, worldToScreen, zoomAt, type ViewState } from "../plot/view";

interface Props {
  open: boolean;
  image: HTMLImageElement | null;
  imageName: string;
  mode: "one" | "two";
  sim1: SimResult | null;
  sim2: SimResult | null;
  align: VisualAlign;
  f2: F2Settings;
  calib: PlanoCalib;
  saved: Align3Saved;
  onSaved: (s: Align3Saved) => void;
  onLoadFile: (file: File) => Promise<boolean>;
  onApply: (calib: PlanoCalib, summary: string) => void;
  onClose: () => void;
  onLegacyWizard: () => void;
}

export const PIN_COLORS = ["#ef4444", "#16a34a", "#2563eb"];
const PIN_NAMES = ["rojo", "verde", "azul"];

interface ImgView {
  s: number;
  ox: number;
  oy: number;
  ready: boolean;
}

type Step = 0 | 1 | 2 | 3;

export function Align3Wizard(props: Props) {
  const { open, image } = props;
  const [step, setStep] = useState<Step>(1);
  const [imgPts, setImgPts] = useState<Array<ImgPt | null>>([null, null, null]);
  const [pathPts, setPathPts] = useState<Array<PathPt | null>>([null, null, null]);
  const [keepHorizontal, setKeepHorizontal] = useState(false);
  const [snap, setSnap] = useState(true);
  const [showOverlay, setShowOverlay] = useState(true);
  const [tick, setTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const thumbRef = useRef<HTMLCanvasElement>(null);
  const imgView = useRef<ImgView>({ s: 1, ox: 0, oy: 0, ready: false });
  const pathView = useRef<ViewState>({ s: 1, cz: 200, cr: 200, ready: false });
  const reviewView = useRef<ViewState>({ s: 1, cz: 200, cr: 200, ready: false });
  const loupe = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    moved: boolean;
    pin: number | null;
    pan: { ox: number; oy: number; cz: number; cr: number };
    touch: boolean;
  } | null>(null);
  const pinch = useRef<{ d: number; s: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());

  const redraw = useCallback(() => setTick((t) => t + 1), []);

  // Al abrir: recuperar puntos guardados (re-abrir sin empezar de cero).
  useEffect(() => {
    if (!open) return;
    const s = props.saved || EMPTY_ALIGN3;
    setImgPts([s.img[0] ?? null, s.img[1] ?? null, s.img[2] ?? null]);
    setPathPts([s.path[0] ?? null, s.path[1] ?? null, s.path[2] ?? null]);
    setKeepHorizontal(!!s.keepHorizontal);
    setStep(props.image ? 1 : 0);
    imgView.current.ready = false;
    pathView.current.ready = false;
    reviewView.current.ready = false;
    loupe.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const hadImage = useRef(false);
  useEffect(() => {
    if (!open) {
      hadImage.current = false;
      return;
    }
    if (image && !hadImage.current) {
      hadImage.current = true;
      if (step === 0) setStep(1);
      imgView.current.ready = false;
      redraw();
    }
    if (!image) hadImage.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, image]);

  const imgCount = imgPts.filter(Boolean).length;
  const pathCount = pathPts.filter(Boolean).length;

  const pairs: Align3Pair[] = useMemo(() => {
    const out: Align3Pair[] = [];
    for (let i = 0; i < 3; i++) {
      const a = imgPts[i];
      const b = pathPts[i];
      if (a && b) out.push({ img: a, mach: { z: b.z, x: b.x } });
    }
    return out;
  }, [imgPts, pathPts]);

  const result: Align3Result | null = useMemo(() => {
    if (!image || pairs.length < 2) return null;
    return solveAlign3(pairs, { imgW: image.width, imgH: image.height, keepHorizontal, opacity: props.calib.opacity });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, pairs, keepHorizontal]);

  const vert = props.mode === "two";
  const b1 = useMemo(() => collectHeadBounds(props.sim1), [props.sim1]);
  const b2 = useMemo(() => collectHeadBounds(props.sim2), [props.sim2]);

  const machToScreen = useCallback(
    (z: number, x: number, head: HeadIndex, view: ViewState, cw: number, ch: number): [number, number] => {
      const q = props.mode === "two" ? toPlot(head, z, x, props.align, b1, b2) : { z, r: x / 2 };
      return worldToScreen(q.z, q.r, view, cw, ch, vert);
    },
    [props.mode, props.align, b1, b2, vert],
  );

  const screenToMach = useCallback(
    (sx: number, sy: number, view: ViewState, cw: number, ch: number): PathPt => {
      const [pz, pr] = screenToWorld(sx, sy, view, cw, ch, vert);
      if (props.mode !== "two") return { z: pz, x: pr * 2, head: 0 };
      const head: HeadIndex = props.align.preset === "overlay" ? 0 : pr >= 0 ? 0 : 1;
      const m = fromPlot(head, pz, pr, props.align, b1, b2);
      return { z: m.z, x: m.x, head };
    },
    [props.mode, props.align, b1, b2, vert],
  );

  const imgToScreen = (u: number, v: number): [number, number] => {
    const iv = imgView.current;
    return [u * iv.s + iv.ox, v * iv.s + iv.oy];
  };
  const screenToImg = (sx: number, sy: number): ImgPt => {
    const iv = imgView.current;
    return { x: (sx - iv.ox) / iv.s, y: (sy - iv.oy) / iv.s };
  };

  // ---------- dibujo de trayectoria ----------
  const drawTrajectory = (ctx: CanvasRenderingContext2D, view: ViewState, cw: number, ch: number, faint: boolean) => {
    const toScr = (z: number, x: number, head: HeadIndex) => machToScreen(z, x, head, view, cw, ch);
    // rejilla suave
    ctx.save();
    ctx.strokeStyle = "rgba(148,163,184,.35)";
    ctx.lineWidth = 1;
    const stepMm = 20;
    const corners = [screenToMach(0, 0, view, cw, ch), screenToMach(cw, ch, view, cw, ch), screenToMach(cw, 0, view, cw, ch), screenToMach(0, ch, view, cw, ch)];
    const zMin = Math.min(...corners.map((c) => c.z));
    const zMax = Math.max(...corners.map((c) => c.z));
    if (zMax - zMin < 4000) {
      for (let z = Math.floor(zMin / stepMm) * stepMm; z <= zMax; z += stepMm) {
        const a = toScr(z, 0, 0);
        const b = vert ? [cw, a[1]] : [a[0], ch];
        ctx.beginPath();
        if (vert) {
          ctx.moveTo(0, a[1]);
          ctx.lineTo(b[0], b[1]);
        } else {
          ctx.moveTo(a[0], 0);
          ctx.lineTo(b[0], b[1]);
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    const passes1 = passIndexByBlockId(props.sim1 ?? ({ blocks: [] } as unknown as SimResult));
    const drawSim = (sim: SimResult | null, head: HeadIndex, color: string) => {
      if (!sim) return;
      const passes = head === 0 ? passes1 : passIndexByBlockId(sim);
      ctx.save();
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      // programada
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.4;
      for (const blk of sim.blocks) {
        const pts = blk.points || [];
        if (pts.length < 2) continue;
        const rapid = blk.g === 0 || blk.kind === "g30" || blk.kind === "g28";
        ctx.strokeStyle = rapid ? "rgba(100,116,139,.55)" : "rgba(30,41,59,.85)";
        ctx.beginPath();
        pts.forEach((pt, i) => {
          const s = toScr(pt[0], pt[1], head);
          if (i === 0) ctx.moveTo(s[0], s[1]);
          else ctx.lineTo(s[0], s[1]);
        });
        ctx.stroke();
      }
      // contacto real
      ctx.setLineDash([]);
      ctx.lineWidth = 2.6;
      for (const blk of sim.blocks) {
        const pts = blk.points || [];
        if (pts.length < 2) continue;
        if (blk.g !== 1 && blk.g !== 2 && blk.g !== 3) continue;
        ctx.strokeStyle = passes.get(blk.id)?.color || color;
        ctx.beginPath();
        pts.forEach((pt, i) => {
          const c = contactPoint(pt[0], pt[1], blk.tool, props.f2.enabled ? props.f2 : { ...props.f2, enabled: true });
          const s = toScr(c[0], c[1], head);
          if (i === 0) ctx.moveTo(s[0], s[1]);
          else ctx.lineTo(s[0], s[1]);
        });
        ctx.stroke();
      }
      // vértices / extremos (ayudan a ver dónde se pega el imán)
      if (!faint) {
        ctx.fillStyle = "rgba(15,23,42,.55)";
        for (const blk of sim.blocks) {
          const pts = blk.points || [];
          if (pts.length < 2 || blk.g === 0) continue;
          for (const pt of [pts[0], pts[pts.length - 1]]) {
            const s = toScr(pt[0], pt[1], head);
            ctx.beginPath();
            ctx.arc(s[0], s[1], 2.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
      ctx.restore();
    };
    drawSim(props.sim1, 0, "#ea580c");
    if (props.mode === "two") drawSim(props.sim2, 1, "#0891b2");
  };

  const drawImageWithCalib = (ctx: CanvasRenderingContext2D, calib: PlanoCalib, view: ViewState, cw: number, ch: number, alpha: number) => {
    if (!image || !calib.imgW || !calib.imgH) return;
        const heads: HeadIndex[] = props.mode === "two" && props.align.preset !== "overlay" ? [0, 1] : [0];
    for (const head of heads) {
      const m0 = imageToMachine(calib, 0, 0);
      const m1 = imageToMachine(calib, calib.imgW, 0);
      const m2 = imageToMachine(calib, 0, calib.imgH);
      const p0 = machToScreen(m0.z, m0.x, head, view, cw, ch);
      const p1 = machToScreen(m1.z, m1.x, head, view, cw, ch);
      const p2 = machToScreen(m2.z, m2.x, head, view, cw, ch);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.transform((p1[0] - p0[0]) / calib.imgW, (p1[1] - p0[1]) / calib.imgW, (p2[0] - p0[0]) / calib.imgH, (p2[1] - p0[1]) / calib.imgH, p0[0], p0[1]);
      ctx.drawImage(image, 0, 0, calib.imgW, calib.imgH);
      ctx.restore();
    }
  };

  const drawPin = (ctx: CanvasRenderingContext2D, sx: number, sy: number, i: number, active: boolean) => {
    const col = PIN_COLORS[i];
    ctx.save();
    if (active) {
      ctx.beginPath();
      ctx.arc(sx, sy, 20, 0, Math.PI * 2);
      ctx.fillStyle = col + "33";
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(String(i + 1), sx, sy + 0.5);
    // cruz fina en el centro exacto
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx - 18, sy);
    ctx.lineTo(sx - 12, sy);
    ctx.moveTo(sx + 12, sy);
    ctx.lineTo(sx + 18, sy);
    ctx.moveTo(sx, sy - 18);
    ctx.lineTo(sx, sy - 12);
    ctx.moveTo(sx, sy + 12);
    ctx.lineTo(sx, sy + 18);
    ctx.stroke();
    ctx.restore();
  };

  const fitImage = (cw: number, ch: number) => {
    if (!image) return;
    const s = Math.min((cw - 16) / image.width, (ch - 16) / image.height);
    imgView.current = { s, ox: (cw - image.width * s) / 2, oy: (ch - image.height * s) / 2, ready: true };
  };

  const pathBounds = () => {
    let zMin = Infinity, zMax = -Infinity, rMin = Infinity, rMax = -Infinity;
    const add = (sim: SimResult | null, head: HeadIndex) => {
      if (!sim) return;
      for (const blk of sim.blocks) {
        if (blk.g === 0 && sim.blocks.length > 3) continue;
        for (const pt of blk.points || []) {
          const q = props.mode === "two" ? toPlot(head, pt[0], pt[1], props.align, b1, b2) : { z: pt[0], r: pt[1] / 2 };
          zMin = Math.min(zMin, q.z);
          zMax = Math.max(zMax, q.z);
          rMin = Math.min(rMin, q.r);
          rMax = Math.max(rMax, q.r);
        }
      }
    };
    add(props.sim1, 0);
    if (props.mode === "two") add(props.sim2, 1);
    if (!isFinite(zMin)) {
      zMin = 0; zMax = 400; rMin = 0; rMax = 200;
    }
    return { zMin, zMax, rMin, rMax };
  };

  const fitPath = (view: ViewState, cw: number, ch: number, includeImage: boolean) => {
    const bx = pathBounds();
    let { zMin, zMax, rMin, rMax } = bx;
    if (includeImage && result?.ok && result.calib && image) {
      const c = result.calib;
      for (const [u, v] of [[0, 0], [c.imgW, 0], [c.imgW, c.imgH], [0, c.imgH]]) {
        const m = imageToMachine(c, u, v);
        const q = props.mode === "two" ? toPlot(0, m.z, m.x, props.align, b1, b2) : { z: m.z, r: m.x / 2 };
        zMin = Math.min(zMin, q.z);
        zMax = Math.max(zMax, q.z);
        rMin = Math.min(rMin, q.r);
        rMax = Math.max(rMax, q.r);
      }
    }
    // Encuadre centrado sin los márgenes de ejes del simulador.
    const pad = 26;
    const dz = Math.max(Math.abs(zMax - zMin), 1e-3);
    const dr = Math.max(Math.abs(rMax - rMin), 1e-3);
    const w = Math.max(50, cw - 2 * pad);
    const h = Math.max(50, ch - 2 * pad);
    view.s = Math.max(0.02, Math.min(400, vert ? Math.min(w / dr, h / dz) : Math.min(w / dz, h / dr)));
    view.cz = (zMin + zMax) / 2;
    view.cr = (rMin + rMax) / 2;
    view.ready = true;
  };

  // ---------- render principal ----------
  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas || step === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (cw < 2 || ch < 2) return;
    if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
      canvas.width = Math.floor(cw * dpr);
      canvas.height = Math.floor(ch * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw, ch);

    if (step === 1 && image) {
      if (!imgView.current.ready) fitImage(cw, ch);
      const iv = imgView.current;
      ctx.save();
      ctx.imageSmoothingEnabled = iv.s < 3;
      ctx.drawImage(image, iv.ox, iv.oy, image.width * iv.s, image.height * iv.s);
      ctx.restore();
      const next = imgPts.findIndex((p) => !p);
      imgPts.forEach((p, i) => {
        if (!p) return;
        const s = imgToScreen(p.x, p.y);
        drawPin(ctx, s[0], s[1], i, i === next);
      });
    } else if (step === 2) {
      if (!pathView.current.ready) fitPath(pathView.current, cw, ch, false);
      drawTrajectory(ctx, pathView.current, cw, ch, false);
      const next = pathPts.findIndex((p) => !p);
      pathPts.forEach((p, i) => {
        if (!p) return;
        const s = machToScreen(p.z, p.x, p.head, pathView.current, cw, ch);
        drawPin(ctx, s[0], s[1], i, i === next);
      });
    } else if (step === 3) {
      if (!reviewView.current.ready) fitPath(reviewView.current, cw, ch, true);
      if (showOverlay && result?.ok && result.calib) drawImageWithCalib(ctx, result.calib, reviewView.current, cw, ch, 0.8);
      drawTrajectory(ctx, reviewView.current, cw, ch, true);
      for (let i = 0; i < 3; i++) {
        const p = pathPts[i];
        if (!p) continue;
        const s = machToScreen(p.z, p.x, p.head, reviewView.current, cw, ch);
        drawPin(ctx, s[0], s[1], i, false);
        const ip = imgPts[i];
        if (ip && result?.ok && result.calib) {
          const m = imageToMachine(result.calib, ip.x, ip.y);
          const t = machToScreen(m.z, m.x, p.head, reviewView.current, cw, ch);
          ctx.save();
          ctx.strokeStyle = PIN_COLORS[i];
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(t[0] - 6, t[1]);
          ctx.lineTo(t[0] + 6, t[1]);
          ctx.moveTo(t[0], t[1] - 6);
          ctx.lineTo(t[0], t[1] + 6);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    const lp = loupe.current;
    if (lp && (step === 1 || step === 2)) {
      const snapC = document.createElement("canvas");
      snapC.width = canvas.width;
      snapC.height = canvas.height;
      const sctx = snapC.getContext("2d");
      if (sctx) {
        sctx.drawImage(canvas, 0, 0);
        drawLoupe(ctx, snapC, lp.tx, lp.ty, dpr, cw, ch);
      }
      // marca el punto exacto bajo el dedo
      ctx.save();
      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(lp.tx, lp.ty, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    publishDebug(cw, ch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, tick, imgPts, pathPts, image, result, showOverlay, props.sim1, props.sim2, props.f2, props.mode]);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver(() => {
      imgView.current.ready = false;
      pathView.current.ready = false;
      reviewView.current.ready = false;
      redraw();
    });
    ro.observe(canvas);
    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomBy(ev.clientX - r.left, ev.clientY - r.top, ev.deltaY < 0 ? 1.15 : 1 / 1.15);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      ro.disconnect();
      canvas.removeEventListener("wheel", onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step]);

  // mini-referencia del plano
  useEffect(() => {
    if (!open || step !== 2) return;
    const c = thumbRef.current;
    if (!c || !image) return;
    const dpr = window.devicePixelRatio || 1;
    const cw = c.clientWidth;
    const ch = c.clientHeight;
    c.width = Math.floor(cw * dpr);
    c.height = Math.floor(ch * dpr);
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, cw, ch);
    const s = Math.min(cw / image.width, ch / image.height);
    const ox = (cw - image.width * s) / 2;
    const oy = (ch - image.height * s) / 2;
    ctx.drawImage(image, ox, oy, image.width * s, image.height * s);
    const next = pathPts.findIndex((p) => !p);
    imgPts.forEach((p, i) => {
      if (!p) return;
      const sx = ox + p.x * s;
      const sy = oy + p.y * s;
      const active = i === next;
      ctx.save();
      if (active) {
        ctx.beginPath();
        ctx.arc(sx, sy, 15, 0, Math.PI * 2);
        ctx.strokeStyle = PIN_COLORS[i];
        ctx.lineWidth = 3;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(sx, sy, 9, 0, Math.PI * 2);
      ctx.fillStyle = pathPts[i] ? PIN_COLORS[i] : PIN_COLORS[i];
      ctx.globalAlpha = pathPts[i] && !active ? 0.55 : 1;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#fff";
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = "800 11px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(i + 1), sx, sy + 0.5);
      ctx.restore();
    });
  }, [open, step, imgPts, pathPts, image, tick]);

  const publishDebug = (cw: number, ch: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    (window as unknown as { __vfAlign3?: unknown }).__vfAlign3 = {
      step,
      imgPts,
      pathPts,
      result: result ? { ok: result.ok, rmsMm: result.rmsMm, rotDeg: result.rotDeg, flipH: result.flipH, flipV: result.flipV, calib: result.calib } : null,
      imgToScreen: (u: number, v: number) => imgToScreen(u, v),
      machToScreen: (z: number, x: number, head: HeadIndex = 0) => {
        const view = step === 3 ? reviewView.current : pathView.current;
        return machToScreen(z, x, head, view, cw, ch);
      },
      box: () => canvas.getBoundingClientRect(),
    };
  };

  // ---------- interacción ----------
  const localXY = (ev: { clientX: number; clientY: number }) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  };

  const zoomBy = (mx: number, my: number, f: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (step === 1) {
      const iv = imgView.current;
      const ns = Math.max(0.05, Math.min(60, iv.s * f));
      const k = ns / iv.s;
      iv.ox = mx - (mx - iv.ox) * k;
      iv.oy = my - (my - iv.oy) * k;
      iv.s = ns;
    } else if (step === 2) {
      zoomAt(pathView.current, mx, my, f, cw, ch, vert);
    } else if (step === 3) {
      zoomAt(reviewView.current, mx, my, f, cw, ch, vert);
    }
    redraw();
  };

  const panBy = (dx: number, dy: number, start: { ox: number; oy: number; cz: number; cr: number }) => {
    const canvas = canvasRef.current!;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    if (step === 1) {
      imgView.current.ox = start.ox + dx;
      imgView.current.oy = start.oy + dy;
    } else {
      const view = step === 3 ? reviewView.current : pathView.current;
      const a = screenToWorld(0, 0, { ...view, cz: start.cz, cr: start.cr }, cw, ch, vert);
      const b = screenToWorld(dx, dy, { ...view, cz: start.cz, cr: start.cr }, cw, ch, vert);
      view.cz = start.cz + (a[0] - b[0]);
      view.cr = start.cr + (a[1] - b[1]);
    }
  };

  const hitPin = (sx: number, sy: number): number | null => {
    const canvas = canvasRef.current!;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    let best: number | null = null;
    let bestD = 26;
    for (let i = 0; i < 3; i++) {
      let s: [number, number] | null = null;
      if (step === 1 && imgPts[i]) s = imgToScreen(imgPts[i]!.x, imgPts[i]!.y);
      if (step === 2 && pathPts[i]) {
        const p = pathPts[i]!;
        s = machToScreen(p.z, p.x, p.head, pathView.current, cw, ch);
      }
      if (!s) continue;
      const d = Math.hypot(s[0] - sx, s[1] - sy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  };

  const snapTargets = useMemo(() => {
    const out: Array<{ z: number; x: number; head: HeadIndex; vertex: boolean }> = [];
    const add = (sim: SimResult | null, head: HeadIndex) => {
      if (!sim) return;
      for (const blk of sim.blocks) {
        const pts = blk.points || [];
        if (pts.length < 2) continue;
        const rapid = blk.g === 0;
        pts.forEach((pt, i) => {
          const vertex = i === 0 || i === pts.length - 1;
          if (rapid && !vertex) return;
          out.push({ z: pt[0], x: pt[1], head, vertex });
          const c = contactPoint(pt[0], pt[1], blk.tool, props.f2.enabled ? props.f2 : { ...props.f2, enabled: true });
          if (Math.abs(c[0] - pt[0]) > 1e-9 || Math.abs(c[1] - pt[1]) > 1e-9) out.push({ z: c[0], x: c[1], head, vertex });
        });
      }
    };
    add(props.sim1, 0);
    if (props.mode === "two") add(props.sim2, 1);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.sim1, props.sim2, props.f2, props.mode]);

  /** Imán suave: vértices/extremos cercanos; si no hay, el punto más cercano sobre la trayectoria. */
  const snapPathPt = (sx: number, sy: number, touch: boolean): { pt: PathPt; snapped: boolean } => {
    const canvas = canvasRef.current!;
    const cw = canvas.clientWidth;
    const ch = canvas.clientHeight;
    const raw = screenToMach(sx, sy, pathView.current, cw, ch);
    if (!snap) return { pt: raw, snapped: false };
    const limit = touch ? 22 : 12;
    let bestV: PathPt | null = null;
    let bestVD = limit;
    let bestA: PathPt | null = null;
    let bestAD = limit * 0.6;
    for (const t of snapTargets) {
      const s = machToScreen(t.z, t.x, t.head, pathView.current, cw, ch);
      const d = Math.hypot(s[0] - sx, s[1] - sy);
      if (t.vertex && d < bestVD) {
        bestVD = d;
        bestV = { z: t.z, x: t.x, head: t.head };
      } else if (!t.vertex && d < bestAD) {
        bestAD = d;
        bestA = { z: t.z, x: t.x, head: t.head };
      }
    }
    if (bestV) return { pt: bestV, snapped: true };
    if (bestA) return { pt: bestA, snapped: true };
    return { pt: raw, snapped: false };
  };

  const clampImg = (p: ImgPt): ImgPt => {
    if (!image) return p;
    return { x: Math.max(0, Math.min(image.width, p.x)), y: Math.max(0, Math.min(image.height, p.y)) };
  };

  const setImgPin = (i: number, p: ImgPt) => setImgPts((prev) => prev.map((q, k) => (k === i ? clampImg(p) : q)));
  const setPathPin = (i: number, p: PathPt) => setPathPts((prev) => prev.map((q, k) => (k === i ? p : q)));

  const onPointerDown = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = ev.currentTarget;
    canvas.setPointerCapture(ev.pointerId);
    const { x, y } = localXY(ev);
    pointers.current.set(ev.pointerId, { x, y });
    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      const view = step === 1 ? imgView.current : step === 3 ? reviewView.current : pathView.current;
      pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), s: view.s };
      drag.current = null;
      loupe.current = null;
      redraw();
      return;
    }
    const touch = ev.pointerType === "touch" || ev.pointerType === "pen";
    const pin = step === 1 || step === 2 ? hitPin(x, y) : null;
    const view = step === 3 ? reviewView.current : pathView.current;
    drag.current = {
      id: ev.pointerId,
      x,
      y,
      moved: false,
      pin,
      pan: { ox: imgView.current.ox, oy: imgView.current.oy, cz: view.cz, cr: view.cr },
      touch,
    };
    if (step === 1 || step === 2) {
      if (pin != null) {
        // arrastrar pin existente: la lupa muestra el pin
        let s: [number, number] = [x, y];
        if (step === 1 && imgPts[pin]) s = imgToScreen(imgPts[pin]!.x, imgPts[pin]!.y);
        if (step === 2 && pathPts[pin]) s = machToScreen(pathPts[pin]!.z, pathPts[pin]!.x, pathPts[pin]!.head, pathView.current, canvas.clientWidth, canvas.clientHeight);
        loupe.current = { x, y, tx: s[0], ty: s[1] };
      } else {
        loupe.current = { x, y, tx: x, ty: y };
      }
      redraw();
    }
  };

  const onPointerMove = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = localXY(ev);
    if (pointers.current.has(ev.pointerId)) pointers.current.set(ev.pointerId, { x, y });
    if (pinch.current && pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const view = step === 1 ? imgView.current : step === 3 ? reviewView.current : pathView.current;
      const target = pinch.current.s * (d / Math.max(1e-6, pinch.current.d));
      zoomBy(mx, my, target / view.s);
      return;
    }
    const dr = drag.current;
    if (!dr || dr.id !== ev.pointerId) return;
    const canvas = canvasRef.current!;
    if (dr.pin != null) {
      dr.moved = true;
      if (step === 1) {
        const p = screenToImg(x, y);
        setImgPin(dr.pin, p);
        const c = clampImg(p);
        const s = imgToScreen(c.x, c.y);
        loupe.current = { x, y, tx: s[0], ty: s[1] };
      } else if (step === 2) {
        const sp = snapPathPt(x, y, dr.touch);
        setPathPin(dr.pin, sp.pt);
        const s = machToScreen(sp.pt.z, sp.pt.x, sp.pt.head, pathView.current, canvas.clientWidth, canvas.clientHeight);
        loupe.current = { x, y, tx: s[0], ty: s[1] };
      }
      redraw();
      return;
    }
    if (Math.hypot(x - dr.x, y - dr.y) > 7) dr.moved = true;
    if (dr.moved) {
      loupe.current = null;
      panBy(x - dr.x, y - dr.y, dr.pan);
      redraw();
      return;
    }
    if (step === 1 || step === 2) {
      loupe.current = { x, y, tx: x, ty: y };
      redraw();
    }
  };

  const onPointerUp = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(ev.pointerId);
    if (pinch.current) {
      if (pointers.current.size < 2) pinch.current = null;
      loupe.current = null;
      drag.current = null;
      redraw();
      return;
    }
    const dr = drag.current;
    drag.current = null;
    loupe.current = null;
    if (!dr || dr.id !== ev.pointerId) {
      redraw();
      return;
    }
    if (dr.pin != null || dr.moved) {
      redraw();
      return;
    }
    const { x, y } = localXY(ev);
    if (step === 1) {
      const idx = imgPts.findIndex((p) => !p);
      if (idx >= 0) setImgPin(idx, screenToImg(x, y));
    } else if (step === 2) {
      const idx = pathPts.findIndex((p) => !p);
      if (idx >= 0) setPathPin(idx, snapPathPt(x, y, dr.touch).pt);
    }
    redraw();
  };

  const onPointerCancel = (ev: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(ev.pointerId);
    drag.current = null;
    loupe.current = null;
    pinch.current = null;
    redraw();
  };

  // guardar puntos en el estado persistente del padre
  useEffect(() => {
    if (!open) return;
    props.onSaved({ img: imgPts, path: pathPts, keepHorizontal, applied: props.saved?.applied ?? false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgPts, pathPts, keepHorizontal, open]);

  if (!open) return null;

  const nextImg = imgPts.findIndex((p) => !p);
  const nextPath = pathPts.findIndex((p) => !p);

  const undo = () => {
    if (step === 1) {
      const last = [...imgPts].map((p, i) => (p ? i : -1)).filter((i) => i >= 0).pop();
      if (last != null) setImgPts((prev) => prev.map((p, i) => (i === last ? null : p)));
    } else if (step === 2) {
      const last = [...pathPts].map((p, i) => (p ? i : -1)).filter((i) => i >= 0).pop();
      if (last != null) setPathPts((prev) => prev.map((p, i) => (i === last ? null : p)));
    }
  };
  const resetStep = () => {
    if (step === 1) setImgPts([null, null, null]);
    if (step === 2) setPathPts([null, null, null]);
  };
  const refit = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (step === 1) fitImage(canvas.clientWidth, canvas.clientHeight);
    if (step === 2) fitPath(pathView.current, canvas.clientWidth, canvas.clientHeight, false);
    if (step === 3) fitPath(reviewView.current, canvas.clientWidth, canvas.clientHeight, true);
    redraw();
  };

  const pickFile = async (file: File) => {
    setLoading(true);
    setLoadError("");
    const ok = await props.onLoadFile(file);
    setLoading(false);
    if (!ok) setLoadError("No se pudo leer ese archivo. Use una imagen PNG, JPG o WebP.");
    else {
      setImgPts([null, null, null]);
      setPathPts([null, null, null]);
      imgView.current.ready = false;
      setStep(1);
    }
  };

  const summary = result ? formatAlign3Summary(result) : "";

  return (
    <div className="a3-overlay" data-testid="align3-wizard" data-align3-step={String(step)} role="dialog" aria-label="Alinear con 3 puntos">
      <div className="a3-head">
        <div className="a3-title">
          <strong>Alinear con 3 puntos (Plano ↔ Trayectoria)</strong>
          <span className="a3-step-label">
            {step === 0 ? "Cargar plano" : step === 1 ? "Paso 1 de 2 · Plano" : step === 2 ? "Paso 2 de 2 · Trayectoria" : "Resultado"}
          </span>
        </div>
        <button type="button" className="btn" data-testid="align3-close" onClick={props.onClose}>
          Cerrar
        </button>
      </div>

      {step === 0 && (
        <div className="a3-load" data-testid="align3-load">
          <p>Primero suba la foto o imagen de su plano. Luego marcará 3 puntos en el plano y los mismos 3 en la trayectoria.</p>
          <button type="button" className="btn primary tall" data-testid="align3-load-btn" onClick={() => fileRef.current?.click()} disabled={loading}>
            {loading ? "Cargando…" : "Subir imagen del plano"}
          </button>
          <input
            ref={fileRef}
            data-testid="align3-file"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void pickFile(f);
              e.target.value = "";
            }}
          />
          {loadError && <p className="a3-warn">{loadError}</p>}
          <button type="button" className="btn" data-testid="align3-legacy" onClick={props.onLegacyWizard}>
            Prefiero el asistente por medida en mm o DXF
          </button>
        </div>
      )}

      {step !== 0 && (
        <div className="a3-msg" data-testid="align3-msg">
          {step === 1 && (
            <>
              <span>Toca 3 esquinas o referencias fáciles de ubicar en tu plano (1, 2 y 3)</span>
              <span className="a3-next-pin">
                {nextImg >= 0 ? (
                  <>
                    Ahora: punto <b style={{ color: PIN_COLORS[nextImg] }}>{nextImg + 1}</b> ({PIN_NAMES[nextImg]})
                  </>
                ) : (
                  "Los 3 puntos del plano están marcados. Puede arrastrarlos para afinarlos."
                )}
              </span>
            </>
          )}
          {step === 2 && (
            <>
              <span>
                {nextPath >= 0 ? (
                  <>
                    Toca el punto <b style={{ color: PIN_COLORS[nextPath] }}>{nextPath + 1}</b> ({PIN_NAMES[nextPath]}) en la trayectoria
                  </>
                ) : (
                  "Los 3 puntos de la trayectoria están marcados. Revise y pulse Ver alineación."
                )}
              </span>
              <span className="a3-next-pin">Busque en la trayectoria el mismo lugar que marcó en el plano.</span>
            </>
          )}
          {step === 3 && (
            <span className={"a3-summary" + (result?.ok && result.rmsMm <= 2 ? " ok" : result?.ok ? " warn" : "")} data-testid="align3-summary">
              {result ? summary : "Faltan puntos."}
            </span>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="a3-thumb-row">
          <canvas ref={thumbRef} className="a3-thumb" data-testid="align3-thumb" />
          <div className="a3-thumb-legend">
            <span>Tu plano</span>
            {[0, 1, 2].map((i) => (
              <span key={i} className={"a3-chip" + (i === nextPath ? " active" : "")} style={{ borderColor: PIN_COLORS[i] }}>
                <i style={{ background: PIN_COLORS[i] }} />
                {i + 1}
                {pathPts[i] ? " ✓" : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {step !== 0 && (
        <div className="a3-stage">
          <canvas
            ref={canvasRef}
            className="a3-canvas"
            data-testid="align3-canvas"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerCancel}
            onContextMenu={(e) => e.preventDefault()}
          />
          <div className="a3-zoom">
            <button type="button" className="btn" aria-label="Acercar" data-testid="align3-zoom-in" onClick={() => { const c = canvasRef.current!; zoomBy(c.clientWidth / 2, c.clientHeight / 2, 1.4); }}>+</button>
            <button type="button" className="btn" aria-label="Alejar" data-testid="align3-zoom-out" onClick={() => { const c = canvasRef.current!; zoomBy(c.clientWidth / 2, c.clientHeight / 2, 1 / 1.4); }}>−</button>
            <button type="button" className="btn" data-testid="align3-refit" onClick={refit}>⤢</button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="a3-foot">
          <div className="row wrap">
            <button type="button" className="btn" data-testid="align3-undo" onClick={undo} disabled={imgCount === 0}>
              Deshacer punto
            </button>
            <button type="button" className="btn" data-testid="align3-reset" onClick={resetStep} disabled={imgCount === 0}>
              Reiniciar 3 puntos
            </button>
            <button type="button" className="btn" data-testid="align3-change-image" onClick={() => fileRef.current?.click()}>
              Cambiar imagen
            </button>
            <input
              ref={fileRef}
              data-testid="align3-file"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void pickFile(f);
                e.target.value = "";
              }}
            />
          </div>
          <button
            type="button"
            className="btn primary tall a3-main"
            data-testid="align3-next"
            disabled={imgCount < 2}
            onClick={() => {
              pathView.current.ready = false;
              setStep(2);
            }}
          >
            {imgCount === 2 ? "Siguiente con 2 puntos →" : "Siguiente: marcar en la trayectoria →"}
          </button>
          {imgCount === 2 && <p className="a3-hint">Con 2 puntos también se puede, pero con 3 la app detecta si el plano está volteado.</p>}
        </div>
      )}

      {step === 2 && (
        <div className="a3-foot">
          <div className="row wrap">
            <button type="button" className="btn" data-testid="align3-back-1" onClick={() => setStep(1)}>
              ← Volver al plano
            </button>
            <button type="button" className="btn" data-testid="align3-undo" onClick={undo} disabled={pathCount === 0}>
              Deshacer punto
            </button>
            <button type="button" className="btn" data-testid="align3-reset" onClick={resetStep} disabled={pathCount === 0}>
              Reiniciar 3 puntos
            </button>
            <label className="chk">
              <input type="checkbox" data-testid="align3-snap" checked={snap} onChange={(e) => setSnap(e.target.checked)} />
              Imán a esquinas
            </label>
          </div>
          <button
            type="button"
            className="btn primary tall a3-main"
            data-testid="align3-review"
            disabled={!(pathCount >= 3 || (pathCount === 2 && imgCount === 2)) || pairs.length < 2}
            onClick={() => {
              reviewView.current.ready = false;
              setStep(3);
            }}
          >
            Ver alineación →
          </button>
        </div>
      )}

      {step === 3 && (
        <div className="a3-foot">
          {result?.ok && result.warnings.map((w) => (
            <p key={w} className="a3-warn">{w}</p>
          ))}
          {result && !result.ok && <p className="a3-warn">{result.message}</p>}
          {result?.ok && result.rmsMm > 2 && <p className="a3-warn">El error es alto. Revise que cada número esté en el mismo lugar en el plano y en la trayectoria.</p>}
          <div className="row wrap">
            <label className="chk">
              <input
                type="checkbox"
                data-testid="align3-horizontal"
                checked={keepHorizontal}
                onChange={(e) => {
                  setKeepHorizontal(e.target.checked);
                  reviewView.current.ready = false;
                }}
              />
              Mantener plano horizontal (0°)
            </label>
            <label className="chk">
              <input type="checkbox" data-testid="align3-overlay" checked={showOverlay} onChange={(e) => setShowOverlay(e.target.checked)} />
              Ver plano encima
            </label>
          </div>
          <div className="row wrap">
            <button type="button" className="btn" data-testid="align3-back-2" onClick={() => setStep(2)}>
              ← Corregir puntos
            </button>
            <button
              type="button"
              className="btn primary tall a3-main"
              data-testid="align3-apply"
              disabled={!result?.ok || !result.calib}
              onClick={() => {
                if (!result?.ok || !result.calib) return;
                props.onSaved({ img: imgPts, path: pathPts, keepHorizontal, applied: true });
                props.onApply(result.calib, summary);
              }}
            >
              Aplicar alineación y verificar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

