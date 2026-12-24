import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEMO_ONE_NAME, DEMO_ONE_TEXT, DEMO_TWO_NAME, DEMO_TWO_TEXT } from "./demos";
import { joinHeads, splitHeads, syncTimeline, waitLintIssues } from "./nc/dual";
import { formatForSave, formatXZ, renumberN, downloadText } from "./nc/format";
import { lintCounts, lintNC } from "./nc/lint";
import { lineCodeHints } from "./nc/mcodes";
import { applyInsert, defaultArcR, planInsert, type InsertWhere, type PfPoint } from "./nc/puntoFino";
import { simulate, stateAt } from "./nc/simulate";
import { isAlignActive, resetAlign } from "./nc/visualAlign";
import type { HeadIndex, VisualAlign } from "./nc/types";
import { DEFAULT_ALIGN } from "./nc/types";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory, type HistoryState } from "./store/history";
import { deleteLibrary, loadLibrary, upsertLibrary, type LibraryItem } from "./store/library";
import { loadPrefs, savePrefs, type UiPrefs } from "./store/prefs";
import { PlotCanvas } from "./ui/PlotCanvas";
import { MachineModal } from "./ui/MachineModal";
import { PlanoPanel, type PlanoMode } from "./ui/PlanoPanel";
import { Align3Wizard } from "./ui/Align3Wizard";
import { EMPTY_ALIGN3, type Align3Saved } from "./nc/align3";
import { GeneratorPanel } from "./ui/GeneratorPanel";
import { defaultGenParams, deriveLip, generateNC, type GenParams, type GenSummary } from "./nc/generate";
import { DEMO_PROFILE, cloneProfile, type ProfilePt } from "./nc/profile";
import { applyF2, mergeToolRows, toolsInSims, type F2Settings } from "./nc/f2";
import { calibAlignedToPath, pxPerMmFromSpan, type ImgPt, type PlanoCalib } from "./nc/plano";
import { DEFAULT_DXF_MAP, parseDxf, type DxfEntity, type DxfMap } from "./nc/dxf";
import { applyWizardScale, applyWizardX0, applyWizardZ0, detectBaseAndAxis } from "./nc/planoWizard";
import { fileToStoredImage, loadHtmlImage, loadPlanoStore, savePlanoStore } from "./store/plano";

type Mode = "one" | "two";
type MobilePane = "graph" | "editor";
type SideTab = "editor" | "lint" | "library" | "inspect";

export default function App() {
  const [prefs, setPrefs] = useState<UiPrefs>(() => loadPrefs());
  const [mode, setMode] = useState<Mode>("one");
  const [name1, setName1] = useState(DEMO_ONE_NAME);
  const [name2, setName2] = useState("HEAD2.NCD");
  const [hist1, setHist1] = useState<HistoryState>(() => createHistory(DEMO_ONE_TEXT));
  const [hist2, setHist2] = useState<HistoryState>(() => createHistory(""));
  const [activeHead, setActiveHead] = useState<HeadIndex>(0);
  const [align, setAlign] = useState<VisualAlign>({ ...DEFAULT_ALIGN });
  const [fitNonce, setFitNonce] = useState(1);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(5);
  const [selLine, setSelLine] = useState(0);
  const [puntoFino, setPuntoFino] = useState(false);
  const [pfPts, setPfPts] = useState<PfPoint[]>([]);
  const [pfG, setPfG] = useState<0 | 1 | 2 | 3>(1);
  const [pfR, setPfR] = useState<string>("");
  const [pfMajor, setPfMajor] = useState(false);
  const [pfF, setPfF] = useState("");
  const [pfWhere, setPfWhere] = useState<InsertWhere>("auto");
  const [pfAutoN, setPfAutoN] = useState(true);
  const [mobilePane, setMobilePane] = useState<MobilePane>("graph");
  const [sideTab, setSideTab] = useState<SideTab>("editor");
  const [machineOpen, setMachineOpen] = useState(false);
  const [library, setLibrary] = useState<LibraryItem[]>(() => loadLibrary());
  const [toast, setToast] = useState("");
  const lastEditAt = useRef(0);
  const playRef = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const planoInit = useRef(loadPlanoStore());
  const [planoOpen, setPlanoOpen] = useState(false);
  const [planoMode, setPlanoMode] = useState<PlanoMode>("idle");
  const [calib, setCalib] = useState<PlanoCalib>(planoInit.current.calib);
  const [f2, setF2] = useState<F2Settings>(planoInit.current.f2);
  const [planoImage, setPlanoImage] = useState<HTMLImageElement | null>(null);
  const [planoName, setPlanoName] = useState(planoInit.current.imageName);
  const [planoDataUrl, setPlanoDataUrl] = useState<string | null>(planoInit.current.imageDataUrl);
  const [calibA, setCalibA] = useState<ImgPt | null>(null);
  const [calibB, setCalibB] = useState<ImgPt | null>(null);
  const [distMm, setDistMm] = useState("100");
  const [planoStatus, setPlanoStatus] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);
  const [cadLight, setCadLight] = useState(planoInit.current.cadLight);
  const [align3Open, setAlign3Open] = useState(false);
  const [align3, setAlign3] = useState<Align3Saved>(planoInit.current.align3 || { ...EMPTY_ALIGN3 });
  const [dxfEnts, setDxfEnts] = useState<DxfEntity[]>([]);
  const [dxfText, setDxfText] = useState<string | null>(planoInit.current.dxfText);
  const [dxfMap, setDxfMap] = useState<DxfMap>(planoInit.current.dxfMap || { ...DEFAULT_DXF_MAP });
  const [fitProgramNonce, setFitProgramNonce] = useState(0);
  const [exportNonce, setExportNonce] = useState(0);
  const wizardZTap = useRef<ImgPt | null>(null);
  const wizardXTap = useRef<ImgPt | null>(null);
  const wizardFileRef = useRef<HTMLInputElement>(null);
  const [genOpen, setGenOpen] = useState(false);
  const [traceMode, setTraceMode] = useState(false);
  const [profile, setProfile] = useState<ProfilePt[]>([]);
  const [genParams, setGenParams] = useState<GenParams>(() => defaultGenParams());
  const [genSummary, setGenSummary] = useState<GenSummary | null>(null);
  const [genText, setGenText] = useState("");
  const [genStatus, setGenStatus] = useState("");

  const text1 = hist1.present;
  const text2 = hist2.present;
  const activeHist = mode === "two" && activeHead === 1 ? hist2 : hist1;
  const activeText = activeHist.present;
  const activeName = mode === "two" && activeHead === 1 ? name2 : name1;

  const sim1 = useMemo(() => simulate(text1, { skipBlockDelete: prefs.skipBlockDelete, filename: name1 }), [text1, prefs.skipBlockDelete, name1]);
  const sim2 = useMemo(
    () => (mode === "two" ? simulate(text2, { skipBlockDelete: prefs.skipBlockDelete, filename: name2 }) : null),
    [mode, text2, prefs.skipBlockDelete, name2],
  );
  const sync = useMemo(() => (mode === "two" && sim2 ? syncTimeline(sim1, sim2) : null), [mode, sim1, sim2]);
  const total = mode === "two" && sync ? sync.total : sim1.cycle.totalS;
  const detectedTools = useMemo(() => toolsInSims([sim1, sim2]), [sim1, sim2]);
  const f2Live = useMemo(() => ({ ...f2, tools: mergeToolRows(f2.tools, detectedTools) }), [f2, detectedTools]);
  const issues = useMemo(() => {
    const a = lintNC(text1);
    if (mode === "two" && sync) return a.concat(lintNC(text2)).concat(waitLintIssues(sync, 0)).concat(waitLintIssues(sync, 1));
    return a;
  }, [text1, text2, mode, sync]);
  const counts = lintCounts(issues);

  const showToast = (m: string) => {
    setToast(m);
    window.setTimeout(() => setToast(""), 2600);
  };

  const setActiveText = (next: string, record = true) => {
    if (mode === "two" && activeHead === 1) {
      setHist2((h) => (record ? pushHistory(h, next) : { ...h, present: next }));
    } else {
      setHist1((h) => (record ? pushHistory(h, next) : { ...h, present: next }));
    }
  };

  const onEditorChange = (value: string) => {
    const now = Date.now();
    const coalesce = now - lastEditAt.current < 500;
    lastEditAt.current = now;
    const apply = (h: HistoryState) => (coalesce ? { ...h, present: value, future: [] } : pushHistory(h, value));
    if (mode === "two" && activeHead === 1) setHist2(apply);
    else setHist1(apply);
  };

  const undo = () => {
    if (mode === "two" && activeHead === 1) setHist2(undoHistory);
    else setHist1(undoHistory);
  };
  const redo = () => {
    if (mode === "two" && activeHead === 1) setHist2(redoHistory);
    else setHist1(redoHistory);
  };

  const loadOne = (text: string, name: string) => {
    setMode("one");
    setName1(name);
    setHist1(createHistory(text));
    setHist2(createHistory(""));
    setTime(0);
    setSelLine(0);
    setFitNonce((n) => n + 1);
    deactivatePf();
  };

  const loadTwo = (text: string, name: string) => {
    const sp = splitHeads(text);
    setMode("two");
    if (sp.found) {
      setHist1(createHistory(sp.head1));
      setHist2(createHistory(sp.head2));
      setName1(name.replace(/\.NCD$/i, "") + "_C1.NCD");
      setName2(name.replace(/\.NCD$/i, "") + "_C2.NCD");
    } else {
      setHist1(createHistory(text));
      setHist2(createHistory(""));
    }
    setActiveHead(0);
    setTime(0);
    setSelLine(0);
    setAlign(resetAlign());
    setFitNonce((n) => n + 1);
    deactivatePf();
  };

  const switchMode = (next: Mode) => {
    if (next === mode) return;
    if (next === "two") loadTwo(DEMO_TWO_TEXT, DEMO_TWO_NAME);
    else loadOne(DEMO_ONE_TEXT, DEMO_ONE_NAME);
  };

  const deactivatePf = useCallback(() => {
    setPuntoFino(false);
    setPfPts([]);
    setPfR("");
    setPfMajor(false);
    setFitNonce((n) => n + 1);
  }, []);

  const togglePf = () => {
    if (puntoFino) deactivatePf();
    else {
      setPuntoFino(true);
      setPfPts([]);
      setFitNonce((n) => n + 1);
    }
  };

  const onPfPoint = (pt: PfPoint) => {
    setPfPts((prev) => {
      if (prev.length >= 2) return [pt];
      if (prev.length === 1 && Math.hypot(pt.z - prev[0].z, (pt.x - prev[0].x) / 2) < 0.0005) return prev;
      const next = prev.concat(pt);
      if (next.length === 2) {
        setPfR(String(defaultArcR(next[0], next[1])));
        setFitNonce((n) => n + 1);
      }
      return next;
    });
  };

  const insertPf = () => {
    if (pfPts.length < 2) return;
    const sim = mode === "two" && activeHead === 1 && sim2 ? sim2 : sim1;
    const rNum = pfR.trim() ? parseFloat(pfR.replace(",", ".")) : null;
    const fNum = pfF.trim() ? parseFloat(pfF.replace(",", ".")) : null;
    const plan = planInsert({
      text: activeText,
      sim,
      p1: pfPts[0],
      p2: pfPts[1],
      g: pfG,
      r: rNum != null && isFinite(rNum) ? (pfMajor ? -Math.abs(rNum) : rNum) : null,
      major: pfMajor,
      f: fNum != null && isFinite(fNum) ? fNum : null,
      where: pfWhere,
      selLine,
      autoNumber: pfAutoN,
    });
    if (plan.error) {
      showToast(plan.error);
      return;
    }
    setActiveText(applyInsert(activeText, plan));
    setPfPts([]);
    showToast("Insertado " + plan.lines.join(" / "));
  };

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", prefs.theme);
    savePrefs(prefs);
  }, [prefs]);

  useEffect(() => {
    const saved = planoInit.current.imageDataUrl;
    if (saved) {
      loadHtmlImage(saved)
        .then((img) => {
          setPlanoImage(img);
          setCalib((c) => ({ ...c, imgW: img.width, imgH: img.height }));
        })
        .catch(() => setPlanoStatus("No se pudo restaurar el plano guardado."));
    }
    if (planoInit.current.dxfText) {
      const ents = parseDxf(planoInit.current.dxfText);
      setDxfEnts(ents);
    }
  }, []);

  useEffect(() => {
    setF2((prev) => {
      const tools = mergeToolRows(prev.tools, detectedTools);
      if (JSON.stringify(tools) === JSON.stringify(prev.tools)) return prev;
      return { ...prev, tools };
    });
  }, [detectedTools]);

  useEffect(() => {
    const result = savePlanoStore({
      calib,
      f2: f2Live,
      imageDataUrl: planoDataUrl,
      imageName: planoName,
      dxfText,
      dxfMap,
      cadLight,
      align3,
    });
    if (!result.ok) setPlanoStatus("No se pudo guardar la calibración en este navegador.");
    else if (planoDataUrl && !result.imageSaved) {
      setPlanoStatus("Calibración guardada. El plano es demasiado grande para localStorage y solo dura esta sesión.");
    }
  }, [calib, f2Live, planoDataUrl, planoName, dxfText, dxfMap, cadLight, align3]);

  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = ((now - last) / 1000) * speed;
      last = now;
      setTime((t) => {
        const n = t + dt;
        if (n >= total) {
          setPlaying(false);
          return total;
        }
        return n;
      });
      playRef.current = requestAnimationFrame(tick);
    };
    playRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(playRef.current);
  }, [playing, speed, total]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      }
      if (e.key === "Escape" && puntoFino) deactivatePf();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const jumpLine = (line: number) => {
    setSelLine(line);
    setSideTab("editor");
    setMobilePane("editor");
    const ta = document.getElementById("nc-editor") as HTMLTextAreaElement | null;
    if (!ta) return;
    const lines = ta.value.split("\n");
    let pos = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
    ta.focus();
    ta.setSelectionRange(pos, pos + (lines[line - 1] || "").length);
    const lh = 18;
    ta.scrollTop = Math.max(0, (line - 4) * lh);
  };

  const currentHints = lineCodeHints((activeText.split("\n")[selLine - 1] || ""));
  const stNow = stateAt(mode === "two" && activeHead === 1 && sim2 ? sim2 : sim1, time);
  const alignOn = mode === "two" && isAlignActive(align);
  const f2Pose = applyF2(stNow.z ?? 0, stNow.x ?? 0, stNow.tool, f2Live);
  const startWizard = () => {
    setPlanoOpen(true);
    setWizardOpen(true);
    setPuntoFino(false);
    setTraceMode(false);
    if (dxfEnts.length && !planoImage) {
      setWizardStep(1);
      setPlanoMode("idle");
      setPlanoStatus("DXF en milímetros reales. Elija qué eje es Z y, si hace falta, invierta el sentido.");
      return;
    }
    if (planoImage) {
      setWizardStep(2);
      setPlanoMode("calib");
      setCalibA(null);
      setCalibB(null);
      setPlanoStatus("Paso 2. Toque los 2 extremos de una cota conocida.");
      return;
    }
    setWizardStep(1);
    setPlanoMode("idle");
    setPlanoStatus("Paso 1. Cargue una imagen o un DXF 2D.");
  };

  const openAlign3 = () => {
    setPlanoOpen(true);
    setWizardOpen(false);
    setPlanoMode("idle");
    setPuntoFino(false);
    setTraceMode(false);
    setMobilePane("graph");
    setAlign3Open(true);
  };

  const loadAlign3Image = async (file: File): Promise<boolean> => {
    try {
      const stored = await fileToStoredImage(file);
      const img = await loadHtmlImage(stored.dataUrl);
      const box = pathBounds();
      setPlanoImage(img);
      setPlanoDataUrl(stored.dataUrl);
      setPlanoName(file.name);
      setDxfEnts([]);
      setDxfText(null);
      setCalib({ ...calibAlignedToPath(img.width, img.height, box.zMin, box.zMax, box.xMin, box.xMax), locked: false, opacity: 0.85 });
      setCalibA(null);
      setCalibB(null);
      setAlign3({ img: [null, null, null], path: [null, null, null], keepHorizontal: false, applied: false });
      wizardZTap.current = null;
      wizardXTap.current = null;
      return true;
    } catch {
      return false;
    }
  };

  const applyAlign3 = (next: PlanoCalib, summary: string) => {
    setCalib({ ...next, imgW: planoImage?.width || next.imgW, imgH: planoImage?.height || next.imgH, opacity: Math.max(0.7, next.opacity || 0.85), locked: true });
    setCadLight(true);
    setAlign3Open(false);
    setWizardOpen(false);
    setPlanoMode("idle");
    setPlanoOpen(true);
    setFitProgramNonce((n) => n + 1);
    setPlanoStatus(summary + ". Plano alineado sobre la trayectoria en Plano claro (CAD). Puede reabrir «Alinear con 3 puntos» para corregir.");
    showToast(summary);
  };

  const downloadPng = (dataUrl: string) => {
    const bin = atob(dataUrl.split(",")[1] || "");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: "image/png" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "variforma-lamina.png";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast("Lámina PNG lista para descargar");
  };

  const autoDetectPlano = () => {
    if (!planoImage) {
      setPlanoStatus("Cargue una imagen para auto-detectar.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = planoImage.width;
    canvas.height = planoImage.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(planoImage, 0, 0);
    const guess = detectBaseAndAxis(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (!guess) {
      setPlanoStatus("No se vieron una base vertical y un eje horizontal claros. Toque las líneas.");
      return;
    }
    wizardZTap.current = { x: guess.basePx, y: guess.axisPy };
    wizardXTap.current = { x: guess.basePx, y: guess.axisPy };
    setCalib((c) => applyWizardX0(applyWizardZ0(c, { x: guess.basePx, y: guess.axisPy }), { x: guess.basePx, y: guess.axisPy }));
    setPlanoMode("idle");
    setPlanoStatus("Base y centro detectados. Revise las líneas y pulse Listo.");
  };

  const reapplyWizardTaps = (calibNow: PlanoCalib): PlanoCalib => {
    let next = calibNow;
    if (wizardZTap.current) next = applyWizardZ0(next, wizardZTap.current);
    if (wizardXTap.current) next = applyWizardX0(next, wizardXTap.current);
    return next;
  };

  const lockPlano = () => {
    setCalib((c) => ({ ...c, locked: true }));
    setPlanoMode("idle");
    setWizardOpen(false);
    if (dxfEnts.length && !planoImage) setFitNonce((n) => n + 1);
    else setFitProgramNonce((n) => n + 1);
    setPlanoStatus("Plano bloqueado. Vista encuadrada al barril, cono y labio.");
  };

  const pathBounds = () => {
    let zMin = Infinity;
    let zMax = -Infinity;
    let xMin = Infinity;
    let xMax = -Infinity;
    for (const sim of [sim1, sim2]) {
      if (!sim) continue;
      for (const b of sim.blocks) {
        for (const pt of b.points || []) {
          zMin = Math.min(zMin, pt[0]);
          zMax = Math.max(zMax, pt[0]);
          xMin = Math.min(xMin, pt[1]);
          xMax = Math.max(xMax, pt[1]);
        }
      }
    }
    if (!isFinite(zMin)) return { zMin: 0, zMax: 400, xMin: 0, xMax: 400 };
    return { zMin, zMax, xMin, xMax };
  };

  const loadPlanoFile = async (file: File) => {
    const isDxf = /\.dxf$/i.test(file.name) || file.type === "application/dxf" || file.type === "image/vnd.dxf";
    try {
      if (isDxf) {
        const text = await file.text();
        const ents = parseDxf(text);
        if (!ents.length) {
          setPlanoStatus("Ese DXF no tiene LINE, ARC, CIRCLE, LWPOLYLINE ni POLYLINE.");
          return;
        }
        setDxfEnts(ents);
        setDxfText(text);
        setDxfMap({ ...DEFAULT_DXF_MAP });
        setPlanoImage(null);
        setPlanoDataUrl(null);
        setPlanoName(file.name);
        setCadLight(true);
        setCalib((c) => ({ ...c, opacity: 0.85, locked: false }));
        setWizardOpen(true);
        setWizardStep(1);
        setPlanoMode("idle");
        setFitNonce((n) => n + 1);
        setPlanoStatus("DXF cargado en milímetros reales. Elija el eje Z y pulse Listo.");
        return;
      }
      const stored = await fileToStoredImage(file);
      const img = await loadHtmlImage(stored.dataUrl);
      const box = pathBounds();
      setPlanoImage(img);
      setPlanoDataUrl(stored.dataUrl);
      setPlanoName(file.name);
      setDxfEnts([]);
      setDxfText(null);
      setCadLight(true);
      setCalib({ ...calibAlignedToPath(img.width, img.height, box.zMin, box.zMax, box.xMin, box.xMax), locked: false, opacity: 0.85 });
      setCalibA(null);
      setCalibB(null);
      wizardZTap.current = null;
      wizardXTap.current = null;
      setWizardOpen(true);
      setWizardStep(2);
      setPlanoMode("calib");
      setFitNonce((n) => n + 1);
      setPlanoStatus("Paso 2. Toque los 2 extremos de una cota conocida.");
      setAlign3({ img: [null, null, null], path: [null, null, null], keepHorizontal: false, applied: false });
    } catch {
      setPlanoStatus(isDxf ? "No se pudo leer ese DXF." : "No se pudo leer esa imagen.");
    }
  };

  const exportText = mode === "two" ? joinHeads(text1, text2) : text1;
  const exportName = mode === "two" ? DEMO_TWO_NAME : name1;

  return (
    <div className="app" data-mode={mode} data-theme={prefs.theme}>
      <header className="top">
        <div className="brand">
          <strong>Variforma Studio</strong>
          <span>v2</span>
        </div>
        <div className="mode-switch" role="tablist" aria-label="Modo de máquina">
          <button type="button" role="tab" aria-selected={mode === "one"} className={mode === "one" ? "on" : ""} data-testid="mode-one" onClick={() => switchMode("one")}>
            1 Cabeza
          </button>
          <button type="button" role="tab" aria-selected={mode === "two"} className={mode === "two" ? "on" : ""} data-testid="mode-two" onClick={() => switchMode("two")}>
            2 Cabezas
          </button>
        </div>
        <div className="top-actions">
          <button type="button" className="btn" data-testid="btn-undo" onClick={undo} disabled={!canUndo(activeHist)}>
            Deshacer
          </button>
          <button type="button" className="btn" data-testid="btn-redo" onClick={redo} disabled={!canRedo(activeHist)}>
            Rehacer
          </button>
          <button type="button" className="btn" onClick={() => setPrefs((p) => ({ ...p, theme: p.theme === "dark" ? "light" : "dark" }))} data-testid="btn-theme">
            {prefs.theme === "dark" ? "Día" : "Noche"}
          </button>
          <button type="button" className="btn" data-testid="btn-machine" onClick={() => setMachineOpen(true)}>
            Máquina
          </button>
        </div>
      </header>

      <div className="mobile-tabs">
        <button type="button" className={mobilePane === "graph" ? "on" : ""} data-testid="tab-graph" onClick={() => setMobilePane("graph")}>
          Gráfica
        </button>
        <button type="button" className={mobilePane === "editor" ? "on" : ""} data-testid="tab-editor" onClick={() => setMobilePane("editor")}>
          Editor
        </button>
      </div>

      <main className={"workspace pane-" + mobilePane}>
        <section className="graph-col">
          <div className="graph-tools">
            <button type="button" className="btn" data-testid="btn-fit" onClick={() => setFitNonce((n) => n + 1)}>
              Encajar
            </button>
            <button
              type="button"
              className={"btn" + (planoOpen ? " on" : "")}
              data-testid="btn-plano"
              onClick={() => {
                if (planoOpen) {
                  setPlanoOpen(false);
                  setWizardOpen(false);
                  setPlanoMode("idle");
                } else startWizard();
              }}
            >
              Plano y Offsets F2
            </button>
            <button type="button" className="btn primary" data-testid="btn-align3-open" onClick={openAlign3}>
              Alinear con 3 puntos (Plano ↔ Trayectoria)
            </button>
            <button type="button" className="btn" data-testid="btn-wizard-open" onClick={startWizard}>
              Asistente por medida (mm)
            </button>
            <button type="button" className={"btn" + (cadLight ? " on" : "")} data-testid="btn-cad-view-top" onClick={() => setCadLight((v) => !v)}>
              {cadLight ? "Vista plano claro" : "Vista plano oscuro"}
            </button>
            <button type="button" className="btn" data-testid="btn-fit-program-top" onClick={() => setFitProgramNonce((n) => n + 1)}>
              Encuadrar al programa
            </button>
            <button type="button" className="btn" data-testid="btn-save-png-top" onClick={() => setExportNonce((n) => n + 1)}>
              Guardar imagen PNG
            </button>
            <button
              type="button"
              className={"btn" + (genOpen ? " on" : "")}
              data-testid="btn-generator"
              onClick={() => {
                setGenOpen((v) => !v);
                setTraceMode(false);
              }}
            >
              Generador NC
            </button>
            <button type="button" className={"btn" + (puntoFino ? " on" : "")} data-testid="btn-punto-fino" onClick={togglePf}>
              Punto fino
            </button>
            {puntoFino && (
              <button type="button" className="btn" data-testid="btn-pf-off" onClick={deactivatePf}>
                Salir de punto fino
              </button>
            )}
            <label className="inline">
              Grosor
              <input
                type="range"
                min={1}
                max={8}
                step={0.5}
                value={prefs.pathWidth}
                onChange={(e) => setPrefs((p) => ({ ...p, pathWidth: Number(e.target.value) }))}
              />
            </label>
            {mode === "one" &&
              ([0, 1, 2, 3] as const).map((g) => (
                <label key={g} className="color-lab">
                  G0{g}
                  <input
                    type="color"
                    value={prefs.gColors[g]}
                    onChange={(e) => setPrefs((p) => ({ ...p, gColors: { ...p.gColors, [g]: e.target.value } }))}
                  />
                </label>
              ))}
          </div>

          {mode === "two" && (
            <div className="align-bar" data-testid="align-bar">
              <strong>Ajuste visual C1 / C2</strong>
              <div className="presets">
                <button type="button" className={align.preset === "real" ? "on" : ""} data-testid="preset-real" onClick={() => { setAlign((a) => ({ ...a, preset: "real" })); setFitNonce((n) => n + 1); }}>
                  Vista real
                </button>
                <button type="button" className={align.preset === "compact" ? "on" : ""} data-testid="preset-compact" onClick={() => { setAlign((a) => ({ ...a, preset: "compact" })); setFitNonce((n) => n + 1); }}>
                  Compacta
                </button>
                <button type="button" className={align.preset === "overlay" ? "on" : ""} data-testid="preset-overlay" onClick={() => { setAlign((a) => ({ ...a, preset: "overlay" })); setFitNonce((n) => n + 1); }}>
                  Superpuesta
                </button>
                <button type="button" data-testid="align-reset" onClick={() => { setAlign(resetAlign()); setFitNonce((n) => n + 1); }}>
                  Restablecer
                </button>
              </div>
              <label>
                Separación X
                <input
                  data-testid="slider-sepx"
                  type="range"
                  min={-200}
                  max={400}
                  step={1}
                  value={align.sepX}
                  onChange={(e) => setAlign((a) => ({ ...a, sepX: Number(e.target.value) }))}
                />
                <span>{align.sepX} mm</span>
                <button type="button" className="step" onClick={() => setAlign((a) => ({ ...a, sepX: a.sepX - 5 }))}>−</button>
                <button type="button" className="step" onClick={() => setAlign((a) => ({ ...a, sepX: a.sepX + 5 }))}>+</button>
              </label>
              <label>
                Desfase Z
                <input
                  data-testid="slider-dz"
                  type="range"
                  min={-80}
                  max={80}
                  step={0.5}
                  value={align.dz}
                  onChange={(e) => setAlign((a) => ({ ...a, dz: Number(e.target.value) }))}
                />
                <span>{align.dz} mm</span>
                <button type="button" className="step" onClick={() => setAlign((a) => ({ ...a, dz: a.dz - 1 }))}>−</button>
                <button type="button" className="step" onClick={() => setAlign((a) => ({ ...a, dz: a.dz + 1 }))}>+</button>
              </label>
              {alignOn && (
                <span className="badge" data-testid="align-badge">
                  Ajuste visual activo · no cambia el NC
                </span>
              )}
            </div>
          )}

          {wizardOpen && (
            <div className="wizard-bar" data-testid="wizard-bar" data-wizard-step={String(wizardStep)}>
              <strong>
                {wizardStep === 1 ? "Paso 1 — Cargar archivo" : wizardStep === 2 ? "Paso 2 — Escala" : "Paso 3 — Base Z=0 y centro X=0"}
              </strong>
              <span className="wizard-help">
                {wizardStep === 1
                  ? "Cargue PNG, JPG, WebP o un DXF 2D. El DXF entra en milímetros reales, sin calibrar escala."
                  : wizardStep === 2
                    ? "Toque los 2 extremos de una cota conocida (ej. largo del mandril). La lupa clava el píxel."
                    : planoMode === "x0"
                      ? "Toque la línea horizontal del eje (X=0)."
                      : "Toque la línea vertical de la base del mandril (Z=0) y luego la línea horizontal del eje (X=0)."}
              </span>
              {wizardStep === 1 && (
                <div className="row wrap">
                  <button type="button" className="btn primary" data-testid="btn-wizard-load" onClick={() => wizardFileRef.current?.click()}>
                    Cargar archivo
                  </button>
                  <input
                    ref={wizardFileRef}
                    data-testid="wizard-file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,.dxf,application/dxf,image/vnd.dxf"
                    hidden
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void loadPlanoFile(f);
                      e.target.value = "";
                    }}
                  />
                  {dxfEnts.length > 0 && (
                    <>
                      <button type="button" className={"btn" + (dxfMap.zAxis === "x" ? " on" : "")} data-testid="wizard-dxf-z-x" onClick={() => setDxfMap((m) => ({ ...m, zAxis: "x" }))}>
                        Z = X del DXF
                      </button>
                      <button type="button" className={"btn" + (dxfMap.zAxis === "y" ? " on" : "")} data-testid="wizard-dxf-z-y" onClick={() => setDxfMap((m) => ({ ...m, zAxis: "y" }))}>
                        Z = Y del DXF
                      </button>
                      <button type="button" className={"btn" + (dxfMap.flipZ ? " on" : "")} data-testid="wizard-dxf-flip-z" onClick={() => setDxfMap((m) => ({ ...m, flipZ: !m.flipZ }))}>
                        Invertir Z
                      </button>
                      <button type="button" className={"btn" + (dxfMap.flipX ? " on" : "")} data-testid="wizard-dxf-flip-x" onClick={() => setDxfMap((m) => ({ ...m, flipX: !m.flipX }))}>
                        Invertir X
                      </button>
                      <button type="button" className="btn primary" data-testid="btn-wizard-dxf-done" onClick={lockPlano}>
                        Listo (bloquear plano)
                      </button>
                    </>
                  )}
                  {planoImage && (
                    <button type="button" className="btn" data-testid="btn-wizard-next-scale" onClick={() => { setWizardStep(2); setPlanoMode("calib"); }}>
                      Seguir a escala
                    </button>
                  )}
                </div>
              )}
              {wizardStep === 2 && (
                <div className="row wrap">
                  <label>
                    Cota mm
                    <input data-testid="wizard-dist-mm" value={distMm} onChange={(e) => setDistMm(e.target.value)} />
                  </label>
                  <button
                    type="button"
                    className="btn primary"
                    data-testid="btn-wizard-apply-scale"
                    onClick={() => {
                      if (!calibA || !calibB) {
                        setPlanoStatus("Toque los dos extremos de la cota.");
                        return;
                      }
                      const mm = parseFloat(distMm.replace(",", "."));
                      const next = applyWizardScale(calib, calibA, calibB, mm);
                      if (!next) {
                        setPlanoStatus("Cota no válida.");
                        return;
                      }
                      setCalib(next);
                      setWizardStep(3);
                      setPlanoMode("z0");
                      setPlanoStatus("Escala " + next.pxPerMm.toFixed(3) + " px/mm. Toque la base Z=0.");
                    }}
                  >
                    Aplicar escala
                  </button>
                </div>
              )}
              {wizardStep === 3 && (
                <div className="row wrap">
                  <button type="button" className="btn" data-testid="btn-wizard-autodetect" onClick={autoDetectPlano}>
                    Auto-detectar centro y base
                  </button>
                  <button type="button" className={"btn tall" + (!calib.flipV ? " on" : "")} data-testid="wizard-half-upper" onClick={() => setCalib((c) => reapplyWizardTaps({ ...c, flipV: false }))}>
                    Mitad superior
                  </button>
                  <button type="button" className={"btn tall" + (calib.flipV ? " on" : "")} data-testid="wizard-half-lower" onClick={() => setCalib((c) => reapplyWizardTaps({ ...c, flipV: true }))}>
                    Mitad inferior
                  </button>
                  <button type="button" className={"btn tall" + (!calib.flipH ? " on" : "")} data-testid="wizard-z-right" onClick={() => setCalib((c) => reapplyWizardTaps({ ...c, flipH: false }))}>
                    +Z derecha
                  </button>
                  <button type="button" className={"btn tall" + (calib.flipH ? " on" : "")} data-testid="wizard-z-left" onClick={() => setCalib((c) => reapplyWizardTaps({ ...c, flipH: true }))}>
                    +Z izquierda
                  </button>
                  <button type="button" className="btn primary" data-testid="btn-wizard-lock" onClick={lockPlano}>
                    Listo (bloquear plano)
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="stage">
            <PlotCanvas
              mode={mode}
              sim1={sim1}
              sim2={sim2}
              sync={sync}
              time={time}
              align={align}
              theme={prefs.theme}
              pathWidth={prefs.pathWidth}
              gColors={prefs.gColors}
              headColors={prefs.headColors}
              selectedLine={selLine}
              activeHead={activeHead}
              puntoFino={puntoFino}
              pfPts={pfPts}
              pfG={pfG}
              pfR={pfR.trim() ? parseFloat(pfR.replace(",", ".")) : null}
              onSelectLine={(line, head) => {
                setSelLine(line);
                if (mode === "two") setActiveHead(head);
              }}
              onPfPoint={onPfPoint}
              fitNonce={fitNonce}
              plano={{ image: planoImage, calib, calibA, calibB, dxf: dxfEnts, dxfMap, cadLight }}
              f2={f2Live}
              planoMode={planoMode}
              fitProgramNonce={fitProgramNonce}
              exportNonce={exportNonce}
              onPng={downloadPng}
              onPlanoTap={(pt) => {
                if (planoMode === "origin") {
                  setCalib((c) => ({ ...c, originPx: pt.x, originPy: pt.y, z0: 0, x0: 0 }));
                  setPlanoMode("idle");
                  setPlanoStatus("Origen marcado en Z=0, X=0.");
                  return;
                }
                if (planoMode === "z0") {
                  wizardZTap.current = pt;
                  setCalib((c) => applyWizardZ0(c, pt));
                  setPlanoMode("x0");
                  setPlanoStatus("Base Z=0 marcada. Toque la línea horizontal del eje X=0.");
                  return;
                }
                if (planoMode === "x0") {
                  wizardXTap.current = pt;
                  setCalib((c) => applyWizardX0(c, pt));
                  setPlanoMode("idle");
                  setPlanoStatus("Centro X=0 marcado. Pulse Listo (bloquear plano).");
                  return;
                }
                if (planoMode === "calib") {
                  if (!calibA || (calibA && calibB)) {
                    setCalibA(pt);
                    setCalibB(null);
                    setPlanoStatus("Punto A marcado. Toque el punto B.");
                  } else {
                    setCalibB(pt);
                    setPlanoStatus("Punto B marcado. Indique la cota en mm y pulse Aplicar escala.");
                  }
                }
              }}
              onPlanoNudge={(dz, dx) => setCalib((c) => ({ ...c, z0: c.z0 + dz, x0: c.x0 + dx }))}
              profile={profile}
              traceMode={traceMode}
              onTraceAdd={(pt) => setProfile((prev) => prev.concat([{ z: Math.round(pt.z * 1000) / 1000, x: Math.round(pt.x * 1000) / 1000 }]))}
              onTraceMove={(index, pt) =>
                setProfile((prev) => prev.map((row, i) => (i === index ? { z: Math.round(pt.z * 1000) / 1000, x: Math.round(pt.x * 1000) / 1000 } : row)))
              }
            />
          </div>
          <GeneratorPanel
            open={genOpen}
            trace={traceMode}
            profile={profile}
            params={genParams}
            summary={genSummary}
            status={genStatus}
            onTrace={() => {
              setTraceMode((v) => !v);
              setPuntoFino(false);
              setPlanoMode("idle");
              setGenStatus("Toque el plano para marcar el perfil. Arrastre un punto para afinarlo.");
            }}
            onDemo={() => {
              const next = cloneProfile(DEMO_PROFILE);
              setProfile(next);
              setGenParams(defaultGenParams(next));
              setFitNonce((n) => n + 1);
              setGenStatus("Perfil demo genérico cargado.");
            }}
            onDeleteLast={() => setProfile((prev) => prev.slice(0, -1))}
            onClear={() => {
              setProfile([]);
              setGenSummary(null);
            }}
            onPoint={(index, patch) => setProfile((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)))}
            onParams={(patch) => setGenParams((prev) => ({ ...prev, ...patch, lip: patch.lipManual === false ? deriveLip(profile, prev.pass3R) : prev.lip }))}
            onLip={(patch) => setGenParams((prev) => ({ ...prev, lipManual: true, lip: { ...prev.lip, ...patch } }))}
            onGenerate={() => {
              const params = { ...genParams, lip: genParams.lipManual ? genParams.lip : deriveLip(profile, genParams.pass3R) };
              const gen = generateNC(profile, params, f2Live);
              if (gen.error) {
                setGenStatus(gen.error);
                setGenSummary(gen.summary);
                return;
              }
              setGenText(gen.text);
              setGenSummary(gen.summary);
              setMode("one");
              setName1((params.name.replace(/[^A-Za-z0-9]/g, "") || "DEMOGEN") + ".NCD");
              setHist1((h) => pushHistory(h, gen.text));
              setTime(0);
              setSelLine(0);
              setTraceMode(false);
              setFitNonce((n) => n + 1);
              setGenStatus("Programa cargado en el simulador. Puede deshacer para volver al programa anterior.");
            }}
            onDownload={() => {
              const params = { ...genParams, lip: genParams.lipManual ? genParams.lip : deriveLip(profile, genParams.pass3R) };
              const gen = genText ? { text: genText, error: null } : generateNC(profile, params, f2Live);
              if (!gen.text) {
                setGenStatus(gen.error || "Genere el programa antes de descargar.");
                return;
              }
              downloadText((genParams.name.replace(/[^A-Za-z0-9]/g, "") || "DEMOGEN") + ".NCD", formatForSave(gen.text).text);
              setGenStatus("Revise el programa en el simulador y corra una prueba en vacío antes de una pieza real.");
            }}
          />
          <PlanoPanel
            open={planoOpen}
            onAlign3={openAlign3}
            align3Applied={align3.applied}
            onToggle={() => setPlanoOpen((v) => !v)}
            imageName={planoName}
            hasImage={!!planoImage}
            hasDxf={dxfEnts.length > 0}
            calib={calib}
            f2={f2Live}
            mode={planoMode}
            distMm={distMm}
            tools={detectedTools}
            status={planoStatus}
            cadLight={cadLight}
            dxfMap={dxfMap}
            onLoadFile={(file) => {
              void loadPlanoFile(file);
            }}
            onClearImage={() => {
              setPlanoImage(null);
              setPlanoDataUrl(null);
              setDxfEnts([]);
              setDxfText(null);
              setPlanoName("");
              setCalibA(null);
              setCalibB(null);
              setPlanoMode("idle");
              setCadLight(false);
              setAlign3({ img: [null, null, null], path: [null, null, null], keepHorizontal: false, applied: false });
              setPlanoStatus("Plano quitado.");
            }}
            onCalib={(patch) => {
              setCalib((c) => {
                const next = { ...c, ...patch };
                if ((patch.flipH != null || patch.flipV != null) && wizardZTap.current) {
                  const withZ = applyWizardZ0(next, wizardZTap.current);
                  return wizardXTap.current ? applyWizardX0(withZ, wizardXTap.current) : withZ;
                }
                return next;
              });
            }}
            onF2={(patch) => setF2((s) => ({ ...s, ...patch }))}
            onTool={(tool, patch) =>
              setF2((s) => ({
                ...s,
                tools: mergeToolRows(s.tools, detectedTools).map((row) => (row.tool === tool ? { ...row, ...patch } : row)),
              }))
            }
            onMode={(m) => {
              setPlanoMode(m);
              if (m === "calib") setPlanoStatus("Toque el punto A y luego el punto B sobre una cota conocida.");
              if (m === "origin") setPlanoStatus("Toque el origen Z=0, X=0 sobre el plano.");
            }}
            onDistMm={setDistMm}
            onApplySpan={() => {
              if (!calibA || !calibB) {
                setPlanoStatus("Marque primero los puntos A y B.");
                return;
              }
              const mm = parseFloat(distMm.replace(",", "."));
              const pxmm = pxPerMmFromSpan(calibA, calibB, mm);
              if (pxmm == null) {
                setPlanoStatus("Cota no válida.");
                return;
              }
              setCalib((c) => ({ ...c, pxPerMm: pxmm }));
              setPlanoMode("idle");
              setPlanoStatus("Escala calibrada: " + pxmm.toFixed(3) + " px/mm.");
            }}
            onWizard={startWizard}
            onCadLight={(on) => {
              setCadLight(on);
              if (on) setCalib((c) => ({ ...c, opacity: c.opacity < 0.7 ? 0.85 : c.opacity }));
            }}
            onDxfMap={(patch) => setDxfMap((m) => ({ ...m, ...patch }))}
            onAutoDetect={autoDetectPlano}
            onFitProgram={() => setFitProgramNonce((n) => n + 1)}
            onSavePng={() => setExportNonce((n) => n + 1)}
          />
          {puntoFino && (
            <div
              className="pf-panel"
              data-testid="pf-panel"
              data-pf-count={String(pfPts.length)}
              data-pf-p1-x={pfPts[0] ? String(pfPts[0].x) : ""}
              data-pf-p1-z={pfPts[0] ? String(pfPts[0].z) : ""}
              data-pf-p2-x={pfPts[1] ? String(pfPts[1].x) : ""}
              data-pf-p2-z={pfPts[1] ? String(pfPts[1].z) : ""}
              data-pf-p1-snapped={pfPts[0] ? String(pfPts[0].snapped) : ""}
              data-pf-p2-snapped={pfPts[1] ? String(pfPts[1].snapped) : ""}
            >
              <div className="pf-head">
                <span>
                  {pfPts.length === 0 ? "Toque el Punto 1" : pfPts.length === 1 ? "P1 " + formatXZ(pfPts[0].x, pfPts[0].z) + " · toque P2" : "P1 → P2"}
                </span>
                <button type="button" className="btn" data-testid="pf-close" onClick={deactivatePf}>
                  ✕
                </button>
              </div>
              {pfPts.length === 2 && (
                <div className="pf-form">
                  <div className="row">
                    {([0, 1, 2, 3] as const).map((g) => (
                      <button key={g} type="button" className={"btn" + (pfG === g ? " on" : "")} data-testid={"pf-g" + g} onClick={() => { setPfG(g); if (g === 2 || g === 3) setPfR(String(defaultArcR(pfPts[0], pfPts[1]))); }}>
                        G0{g}
                      </button>
                    ))}
                  </div>
                  {(pfG === 2 || pfG === 3) && (
                    <div className="row">
                      <label>
                        R
                        <input data-testid="pf-r" value={pfR} onChange={(e) => setPfR(e.target.value)} />
                      </label>
                      <label className="chk">
                        <input type="checkbox" checked={pfMajor} onChange={(e) => setPfMajor(e.target.checked)} />
                        &gt;180°
                      </label>
                    </div>
                  )}
                  <div className="row">
                    <label>
                      F
                      <input value={pfF} onChange={(e) => setPfF(e.target.value)} placeholder="opcional" />
                    </label>
                    <select value={pfWhere} onChange={(e) => setPfWhere(e.target.value as InsertWhere)} data-testid="pf-where">
                      <option value="auto">Después del tramo que termina en P1</option>
                      <option value="sel">Después de la línea seleccionada</option>
                      <option value="end">Antes de M05/M99/M30</option>
                    </select>
                  </div>
                  <label className="chk">
                    <input type="checkbox" checked={pfAutoN} onChange={(e) => setPfAutoN(e.target.checked)} />
                    Numerar N al insertar
                  </label>
                  <button type="button" className="btn primary" data-testid="pf-insert" onClick={insertPf}>
                    Insertar línea
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="playback">
            <button type="button" className="btn" data-testid="btn-play" onClick={() => setPlaying((p) => !p)}>
              {playing ? "Pausa" : "Play"}
            </button>
            <input
              data-testid="timeline"
              type="range"
              min={0}
              max={1000}
              value={total > 0 ? Math.round((time / total) * 1000) : 0}
              onChange={(e) => {
                setPlaying(false);
                setTime((Number(e.target.value) / 1000) * total);
              }}
            />
            <span className="time">
              {time.toFixed(1)} / {total.toFixed(1)} s
            </span>
            <label>
              Vel.
              <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                {[0.5, 1, 2, 5, 10, 20, 50].map((s) => (
                  <option key={s} value={s}>
                    {s}×
                  </option>
                ))}
              </select>
            </label>
            <span className="readout" data-testid="hud-readout" data-x-real={stNow.x == null ? "" : String(f2Pose.xCenter)} data-x-contact={stNow.x == null ? "" : String(f2Pose.xContact)} data-z-real={stNow.z == null ? "" : String(f2Pose.zReal)} data-nose-r={String(f2Pose.noseR)}>
              {stNow.x == null
                ? formatXZ(stNow.x, stNow.z)
                : "X real " + f2Pose.xCenter.toFixed(2) + " · Ø contacto " + f2Pose.xContact.toFixed(2) + " · Z real " + f2Pose.zReal.toFixed(2) + " · R" + f2Pose.noseR.toFixed(1)}
              {" · F"}
              {stNow.f ?? "—"} · S{stNow.s ?? "—"} · {stNow.tool ?? "—"}
            </span>
          </div>
        </section>

        <aside className="side-col">
          {mode === "two" && (
            <div className="head-switch">
              <button type="button" className={activeHead === 0 ? "on" : ""} data-testid="edit-c1" onClick={() => setActiveHead(0)}>
                Editar C1
              </button>
              <button type="button" className={activeHead === 1 ? "on" : ""} data-testid="edit-c2" onClick={() => setActiveHead(1)}>
                Editar C2
              </button>
            </div>
          )}
          <div className="side-tabs">
            {(["editor", "lint", "library", "inspect"] as SideTab[]).map((t) => (
              <button key={t} type="button" className={sideTab === t ? "on" : ""} data-testid={"side-" + t} onClick={() => setSideTab(t)}>
                {t === "editor" ? "Editor" : t === "lint" ? "Verificador" : t === "library" ? "Biblioteca" : "Inspector"}
                {t === "lint" && counts.errors + counts.warnings > 0 ? " (" + (counts.errors + counts.warnings) + ")" : ""}
              </button>
            ))}
          </div>

          {sideTab === "editor" && (
            <div className="editor-pane">
              <div className="edbar">
                <span className="fname">{activeName}</span>
                <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
                  Abrir
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => downloadText(exportName, formatForSave(exportText).text)}
                >
                  Exportar
                </button>
                <button
                  type="button"
                  className="btn"
                  data-testid="btn-renumber"
                  onClick={() => {
                    const r = renumberN(activeText, { addMissing: true });
                    setActiveText(r.text);
                    showToast("Renumerado N (" + r.changed + " líneas)");
                  }}
                >
                  Renumerar N
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".ncd,.nc,.txt"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const txt = await f.text();
                    if (splitHeads(txt).found) loadTwo(txt, f.name);
                    else if (mode === "two" && activeHead === 1) {
                      setHist2(createHistory(txt));
                      setName2(f.name);
                    } else {
                      setHist1(createHistory(txt));
                      setName1(f.name);
                    }
                    setFitNonce((n) => n + 1);
                    e.target.value = "";
                  }}
                />
              </div>
              <textarea
                id="nc-editor"
                data-testid="nc-editor"
                spellCheck={false}
                value={activeText}
                onChange={(e) => onEditorChange(e.target.value)}
                onClick={(e) => {
                  const ta = e.currentTarget;
                  const upto = ta.value.slice(0, ta.selectionStart);
                  setSelLine(upto.split("\n").length);
                }}
              />
            </div>
          )}

          {sideTab === "lint" && (
            <div className="lint-pane" data-testid="lint-pane">
              <p>
                {counts.errors} error(es), {counts.warnings} aviso(s), {counts.infos} info
              </p>
              <button type="button" className="btn" onClick={() => { const r = renumberN(mode === "two" && activeHead === 1 ? text2 : text1, { addMissing: true }); setActiveText(r.text); }}>
                Renumerar N
              </button>
              <ul>
                {issues.map((it, i) => (
                  <li key={i} className={it.level}>
                    <button type="button" onClick={() => it.line && jumpLine(it.line)}>
                      [{it.level}] {it.line ? "L" + it.line + " · " : ""}
                      {it.code}: {it.message}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sideTab === "library" && (
            <div className="lib-pane" data-testid="library-pane">
              <div className="row wrap">
                <button type="button" className="btn" data-testid="load-demo-one" onClick={() => loadOne(DEMO_ONE_TEXT, DEMO_ONE_NAME)}>
                  Demo 1 cabeza
                </button>
                <button type="button" className="btn" data-testid="load-demo-two" onClick={() => loadTwo(DEMO_TWO_TEXT, DEMO_TWO_NAME)}>
                  Demo 2 cabezas
                </button>
                <button
                  type="button"
                  className="btn primary"
                  data-testid="lib-save"
                  onClick={() => {
                    const items = upsertLibrary({ name: exportName, text: exportText, mode });
                    setLibrary(items);
                    showToast("Guardado en la biblioteca");
                  }}
                >
                  Guardar actual
                </button>
              </div>
              <ul>
                {library.map((it) => (
                  <li key={it.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (it.mode === "two") loadTwo(it.text, it.name);
                        else loadOne(it.text, it.name);
                      }}
                    >
                      {it.name}
                    </button>
                    <button type="button" className="btn" onClick={() => setLibrary(deleteLibrary(it.id))}>
                      Borrar
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {sideTab === "inspect" && (
            <div className="inspect-pane" data-testid="inspect-pane">
              <p>
                Línea {selLine || "—"} · {formatXZ(stNow.x, stNow.z)}
              </p>
              <ul>
                {currentHints.map((h, i) => (
                  <li key={i}>{h.text}</li>
                ))}
              </ul>
              <h3>Códigos M de Julio</h3>
              <ul className="m-legend">
                <li>M03 husillo ON</li>
                <li>M05 fin de programa</li>
                <li>M15 botador</li>
                <li>M16 botador a casa</li>
                <li>M17 cierra contrapunto</li>
                <li>M18 abre contrapunto</li>
                <li>M99 cierre de programa</li>
                <li>M70 / M71 / M72 / M74 / M75 / M78 señales robot/PCD</li>
              </ul>
              {sim1.notes.slice(0, 8).map((n, i) => (
                <p key={i} className="muted">
                  {n}
                </p>
              ))}
            </div>
          )}
        </aside>
      </main>

      {toast && <div className="toast">{toast}</div>}
      <Align3Wizard
        open={align3Open}
        image={planoImage}
        imageName={planoName}
        mode={mode}
        sim1={sim1}
        sim2={sim2}
        align={align}
        f2={f2Live}
        calib={calib}
        saved={align3}
        onSaved={(sv) => setAlign3((prev) => (JSON.stringify(prev) === JSON.stringify(sv) ? prev : sv))}
        onLoadFile={loadAlign3Image}
        onApply={applyAlign3}
        onClose={() => setAlign3Open(false)}
        onLegacyWizard={() => {
          setAlign3Open(false);
          startWizard();
        }}
      />
      <MachineModal
        open={machineOpen}
        onClose={() => setMachineOpen(false)}
        text={exportText}
        name={exportName}
        bridgeUrl={prefs.bridgeUrl}
        onBridgeUrl={(url) => setPrefs((p) => ({ ...p, bridgeUrl: url }))}
        onReceived={(txt, nm) => {
          if (splitHeads(txt).found) loadTwo(txt, nm);
          else loadOne(txt, nm);
          setMachineOpen(false);
        }}
      />
    </div>
  );
}
