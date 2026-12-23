import { chordMm } from "./arc";
import { splitLines, stripComments } from "./comments";
import { simulate } from "./simulate";
import type { LintIssue } from "./types";

const L_O_HEADER = /^\s*(\/)?\s*O(\d+)/i;
const L_N_BLOCK = /^\s*(\/)?\s*N(\d+)\b/i;
const L_BARE_HEADER = /^\s*(\/)?\s*(\d{3,5})\s*(\(.*\))?\s*$/;
const L_BARE_BLOCK = /^\s*(\/)?\s*(\d{3,5})\s+([A-Z#].*)/i;
const L_M98_P = /M98\s*P(\d+)/gi;
const L_M_CODE = /(?<![\w])M(\d+)\b/gi;
const L_G_CODE = /(?<![\w])G(\d+)\b/gi;
const L_T_CODE = /(?<![\w])T(\d+)\b/gi;
const L_F_WORD = /(?:^|[^A-Za-z])F\s*([+\-]?\d+\.?\d*|\.\d+)/i;
const L_S_WORD = /(?:^|[^A-Za-z])S\s*([+\-]?\d+\.?\d*|\.\d+)/i;
const L_AXIS_O = /\b[A-Za-z][-+]?(?:\d+\.?\d*|\.\d+)O/gi;
const L_DOUBLE_DOT = /\b[A-Za-z]\s*[-+]?\d*\.\d*\./g;
const L_G50 = /G50\s+X\s*([+\-]?\d+\.?\d*)\s+Z\s*([+\-]?\d+\.?\d*)/i;

const ALLOWED = new Set(
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.+-*/#=()[];,&% \t\r\n".split(""),
);

const DEFAULT_EXTERNAL = new Set([0, 4, 5, 10, 1000, 2991]);

export interface LintOptions {
  generated?: boolean;
  rpmMax?: number;
  externalSubs?: number[];
  xIsDiameter?: boolean;
}

function allInts(re: RegExp, s: string): number[] {
  const out: number[] = [];
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out.push(parseInt(m[1], 10));
  return out;
}

function toolNorm(tok: string): string {
  const n = parseInt(tok, 10);
  if (n === 1 || n === 101) return "T0101";
  if (n === 5 || n === 205) return "T0205";
  return "T" + String(n).padStart(4, "0");
}

interface Prog {
  o: number | null;
  oLine: number;
  bodies: Array<[number, string]>;
}

export function lintNC(text: string, opts: LintOptions = {}): LintIssue[] {
  const generated = opts.generated != null ? !!opts.generated : /PLACEHOLDER/.test(String(text));
  const rpmMax = opts.rpmMax != null ? opts.rpmMax : 600;
  const ext = new Set(opts.externalSubs || [...DEFAULT_EXTERNAL]);
  const xIsDiameter = opts.xIsDiameter !== false;
  const issues: LintIssue[] = [];
  const add = (level: LintIssue["level"], code: string, message: string, line: number | null) => {
    issues.push({ level, code, message, line });
  };
  const src = splitLines(text).map((raw, i) => ({ line: i + 1, raw, body: stripComments(raw) }));

  for (const s of src) {
    for (const ch of s.body) {
      if (!ALLOWED.has(ch)) {
        add("error", "INVALID_CHAR", "Carácter inválido " + JSON.stringify(ch) + " (U+" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0") + ")", s.line);
      }
    }
    L_AXIS_O.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = L_AXIS_O.exec(s.body))) {
      const tok = m[0];
      if (/^O\d+$/i.test(tok)) continue;
      if (tok.slice(1).indexOf("O") >= 0) {
        add("error", "LETTER_O_IN_NUMBER", "Letra O dentro de un número (¿quiso decir 0?): " + tok, s.line);
      }
    }
    L_DOUBLE_DOT.lastIndex = 0;
    while ((m = L_DOUBLE_DOT.exec(s.body))) {
      const tok = m[0].replace(/\s+/g, "");
      add("error", "DOUBLE_DECIMAL_POINT", "Número con dos puntos decimales: " + tok + " (el control lo rechaza; ¿quiso decir " + tok.slice(0, -1) + "?)", s.line);
    }
  }

  const progs: Prog[] = [];
  let cur: Prog | null = null;
  let started = false;
  for (const s of src) {
    const b = s.body;
    if (!b) continue;
    const oh = b.match(L_O_HEADER);
    const bare = b.match(L_BARE_HEADER);
    if (oh) {
      cur = { o: parseInt(oh[2], 10), oLine: s.line, bodies: [] };
      progs.push(cur);
      started = true;
      continue;
    }
    if (!started && bare && !L_N_BLOCK.test(b)) {
      add("error", "HEADER_MISSING_O", "Encabezado de programa sin letra O (encontrado " + JSON.stringify(bare[2]) + "; se esperaba O" + bare[2] + ")", s.line);
      cur = { o: parseInt(bare[2], 10), oLine: s.line, bodies: [] };
      progs.push(cur);
      started = true;
      continue;
    }
    if (!cur) {
      cur = { o: null, oLine: s.line, bodies: [] };
      progs.push(cur);
      started = true;
    }
    cur.bodies.push([s.line, b]);
  }

  const oSeen: Record<number, number> = {};
  for (const p of progs) {
    if (p.o != null) {
      if (oSeen[p.o] != null) {
        add("error", "DUPLICATE_O", "Número de programa O" + p.o + " duplicado en el archivo (también en línea " + oSeen[p.o] + ")", p.oLine);
      } else oSeen[p.o] = p.oLine;
    }
    const seen: Record<number, number> = {};
    for (const [ln, b] of p.bodies) {
      const nm = b.match(L_N_BLOCK);
      if (!nm) continue;
      const n = parseInt(nm[2], 10);
      if (seen[n] != null) add("error", "DUPLICATE_N", "Número de bloque N" + n + " duplicado en el mismo programa (también en línea " + seen[n] + ")", ln);
      else seen[n] = n in seen ? seen[n] : ln;
      if (seen[n] == null) seen[n] = ln;
    }
  }

  const oSet = new Set(progs.filter((p) => p.o != null).map((p) => p.o as number));
  for (const s of src) {
    for (const p of allInts(L_M98_P, s.body)) {
      if (!oSet.has(p) && !ext.has(p)) {
        add(
          "error",
          "M98_P_MISSING_O",
          "M98 P" + String(p).padStart(4, "0") + " no corresponde a ningún O" + p + " presente en el archivo ni a un subprograma externo conocido",
          s.line,
        );
      }
    }
  }

  const nLevel: LintIssue["level"] = generated ? "error" : "warning";
  let inProgram = false;
  for (const s of src) {
    const b = s.body;
    if (!b) continue;
    if (L_O_HEADER.test(b)) {
      inProgram = true;
      continue;
    }
    if (L_BARE_HEADER.test(b) && !L_N_BLOCK.test(b)) {
      inProgram = true;
      continue;
    }
    if (L_N_BLOCK.test(b)) continue;
    if (b.trim() === "%") continue;
    if (/^[A-Za-z][A-Za-z0-9_]{1,30}$/.test(b.trim())) continue;
    const bareBlk = b.match(L_BARE_BLOCK);
    if (bareBlk) {
      add(nLevel, "BLOCK_MISSING_N", "Bloque sin letra N (encontrado " + JSON.stringify(bareBlk[2]) + " al inicio; se esperaba N" + bareBlk[2] + ")", s.line);
      continue;
    }
    if (inProgram && /^(?:\/)?\s*([GMTFSXYZUVWABCPIK#]|O\d)/i.test(b) && !L_O_HEADER.test(b)) {
      add(nLevel, "BLOCK_MISSING_N", "Bloque ejecutable sin numeración N: " + b, s.line);
    }
  }

  const m34msg = generated
    ? "El ciclo contiene M34 (quemador ON) y no contiene M35 (quemador OFF)"
    : "verificar si M35 está en un subprograma externo (P0010/P1000) o si el quemador queda encendido a propósito";
  const m34lvl: LintIssue["level"] = generated ? "error" : "warning";
  let full34 = false;
  let full35 = false;
  const m34issues: LintIssue[] = [];
  for (const p of progs) {
    let h34 = false;
    let h35 = false;
    for (const [, b] of p.bodies) {
      const ms = allInts(L_M_CODE, b);
      if (ms.indexOf(34) >= 0) {
        h34 = true;
        full34 = true;
      }
      if (ms.indexOf(35) >= 0) {
        h35 = true;
        full35 = true;
      }
    }
    if (h34 && !h35) m34issues.push({ level: m34lvl, code: "M34_WITHOUT_M35", message: m34msg, line: p.oLine });
  }
  if (full34 && !full35) {
    if (m34issues.length) issues.push(...m34issues);
    else add(m34lvl, "M34_WITHOUT_M35", m34msg, null);
  }

  if (rpmMax != null && rpmMax > 0) {
    for (const s of src) {
      if (!s.body) continue;
      const sm = s.body.match(L_S_WORD);
      if (!sm) continue;
      const v = parseFloat(sm[1]);
      if (!Number.isNaN(v) && v > rpmMax + 1e-9) {
        add("error", "SPINDLE_OVER_MAX", "S" + v + " supera el husillo máximo de la máquina (" + rpmMax + " rpm)", s.line);
      }
    }
  }

  {
    let pendingT: string | null = null;
    let modalF: number | null = null;
    for (const s of src) {
      const b = s.body;
      if (!b) continue;
      const ts: string[] = [];
      L_T_CODE.lastIndex = 0;
      let tm: RegExpExecArray | null;
      while ((tm = L_T_CODE.exec(b))) ts.push(tm[1]);
      if (ts.length) pendingT = toolNorm(ts[ts.length - 1]);
      const fm = b.match(L_F_WORD);
      if (fm) {
        const fv = parseFloat(fm[1]);
        if (!Number.isNaN(fv)) modalF = fv;
      }
      const gs = allInts(L_G_CODE, b);
      const cutting = gs.some((g) => g === 1 || g === 2 || g === 3);
      if (pendingT && cutting) {
        if (!fm) {
          add(
            "warning",
            "FEED_INHERITED_FROM_EXIT",
            "El primer G01/G02/G03 después de " + pendingT + " no declara F; heredaría " + (modalF != null ? "F" + modalF : "el F modal previo") + " de la herramienta anterior.",
            s.line,
          );
        }
        pendingT = null;
      }
    }
  }

  // G50 distinto en la misma herramienta: solo INFO
  {
    const events: Array<{ ln: number; kind: "G50" | "T"; payload: [number, number] | string }> = [];
    for (const s of src) {
      if (!s.body) continue;
      const g50 = s.body.match(L_G50);
      if (g50) events.push({ ln: s.line, kind: "G50", payload: [parseFloat(g50[1]), parseFloat(g50[2])] });
      const tms = allInts(L_T_CODE, s.body);
      if (tms.length) events.push({ ln: s.line, kind: "T", payload: toolNorm(String(tms[tms.length - 1])) });
    }
    const hist: Record<string, Array<[number, number, number]>> = {};
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.kind !== "G50") continue;
      const [x, z] = ev.payload as [number, number];
      const nxt = events.slice(i + 1).find((e) => e.kind === "T" && e.ln - ev.ln <= 8);
      const prv = [...events.slice(0, i)].reverse().find((e) => e.kind === "T" && ev.ln - e.ln <= 8);
      const tool = (nxt ? (nxt.payload as string) : null) || (prv ? (prv.payload as string) : null);
      if (tool) (hist[tool] || (hist[tool] = [])).push([x, z, ev.ln]);
    }
    for (const tool of Object.keys(hist)) {
      const vals = hist[tool];
      if (vals.length < 2) continue;
      const first = vals[0];
      for (let i = 1; i < vals.length; i++) {
        const [x, z, ln] = vals[i];
        if (Math.abs(x - first[0]) > 1e-4 || Math.abs(z - first[1]) > 1e-4) {
          add(
            "info",
            "G50_CHANGED",
            tool + ": G50 cambia de X" + first[0] + " Z" + first[1] + " (línea " + first[2] + ") a X" + x + " Z" + z + ". Es un offset global editable por herramienta/pasada. No es un error.",
            ln,
          );
          break;
        }
      }
    }
  }

  // G02/G03: R frente a cuerda en modo diámetro
  {
    const sim = simulate(text, { skipBlockDelete: false });
    for (const b of sim.blocks) {
      if (b.kind !== "move" || (b.g !== 2 && b.g !== 3)) continue;
      if (b.startX == null || b.startZ == null || b.endX == null || b.endZ == null) continue;
      const chord = xIsDiameter
        ? chordMm(b.startZ, b.startX, b.endZ, b.endX)
        : Math.hypot(b.endZ - b.startZ, b.endX - b.startX);
      if (b.r == null) {
        add("warning", "ARC_MISSING_R", "G0" + b.g + " sin radio R (ni se validó I/K en este aviso).", b.line);
        continue;
      }
      const half = chord / 2;
      if (Math.abs(b.r) + 1e-6 < half) {
        add(
          "error",
          "ARC_R_TOO_SMALL",
          "G0" + b.g + " R" + b.r + " es menor que la mitad de la cuerda (" + half.toFixed(3) + " mm) en modo " + (xIsDiameter ? "diámetro" : "radio") + ". El arco no puede cerrar.",
          b.line,
        );
      }
    }
  }

  issues.sort((a, b) => (a.line == null ? 1e9 : a.line) - (b.line == null ? 1e9 : b.line));
  return issues;
}

export function lintCounts(issues: LintIssue[]): { errors: number; warnings: number; infos: number } {
  return {
    errors: issues.filter((i) => i.level === "error").length,
    warnings: issues.filter((i) => i.level === "warning").length,
    infos: issues.filter((i) => i.level === "info").length,
  };
}
