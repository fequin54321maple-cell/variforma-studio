import { splitLines, stripComments } from "./comments";
import { O_WORD, looksLikeName, parseWords } from "./parse";

export interface NumStyle {
  hadDot: boolean;
  trailingDot: boolean;
  maxDec: number;
}

export function detectNumStyle(raw: string): NumStyle {
  const body = stripComments(raw || "");
  const re = /[A-Za-z]\s*([-+]?(?:\d+\.\d+|\d+\.|\.\d+|\d+))/g;
  let m: RegExpExecArray | null;
  let maxDec = 0;
  let trailingDot = false;
  let hadDot = false;
  while ((m = re.exec(body))) {
    const n = m[1];
    const dot = n.indexOf(".");
    if (dot >= 0) {
      hadDot = true;
      const frac = n.slice(dot + 1);
      if (!frac.length) trailingDot = true;
      else maxDec = Math.max(maxDec, frac.length);
    }
  }
  return { hadDot, trailingDot, maxDec };
}

export function formatNcVal(v: number, style?: NumStyle): string {
  style = style || { hadDot: true, trailingDot: true, maxDec: 3 };
  if (v == null || !isFinite(v)) return "";
  if (!style.hadDot && Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  const keepZeros = style.maxDec > 0 && !style.trailingDot;
  const maxDec = keepZeros ? style.maxDec : Math.max(style.maxDec || 0, 3);
  let s = Number(v).toFixed(maxDec);
  if (!keepZeros) {
    s = s.replace(/(\.\d*?)0+$/, "$1");
    if (s.endsWith(".")) {
      if (style.trailingDot || style.hadDot) return s;
      return s.slice(0, -1);
    }
    if (s.indexOf(".") < 0 && (style.trailingDot || style.hadDot)) return s + ".";
  }
  return s;
}

export function axisTok(letter: string, v: number, style?: NumStyle): string {
  return letter + formatNcVal(v, style);
}

export function formatXZ(x: number | null, z: number | null, dec = 2): string {
  const fx = x == null || !isFinite(x) ? "—" : Number(x).toFixed(dec);
  const fz = z == null || !isFinite(z) ? "—" : Number(z).toFixed(dec);
  return "X" + fx + " Z" + fz;
}

function isNameAfterO(body: string): boolean {
  const s = (body || "").trim();
  if (!/^[A-Za-z0-9_\-.]{2,32}$/.test(s)) return false;
  const w = parseWords(s);
  return !Object.keys(w).some((k) => "GXYZUWRIKFTMSPLQ".includes(k));
}

function lineKinds(lines: string[]): Array<"blank" | "header" | "name" | "block" | "other"> {
  let pendingName = false;
  return lines.map((raw) => {
    const body = stripComments(raw);
    if (!body || body.trim() === "%") return "blank";
    if (O_WORD.test(body)) {
      pendingName = true;
      return "header";
    }
    if (pendingName && isNameAfterO(body)) {
      pendingName = false;
      return "name";
    }
    pendingName = false;
    if (looksLikeName(body)) return "other";
    return "block";
  });
}

export function renumberN(
  text: string,
  opts: { countHeaders?: boolean; addMissing?: boolean; start?: number; step?: number } = {},
): { text: string; changed: number; last: number } {
  const countHeaders = opts.countHeaders !== false;
  const addMissing = !!opts.addMissing;
  const start = opts.start ?? 10;
  const step = opts.step ?? 10;
  const nl = String(text).indexOf("\r\n") >= 0 ? "\r\n" : "\n";
  const lines = splitLines(text);
  const kinds = lineKinds(lines);
  let n = start - step;
  let changed = 0;
  const out = lines.map((raw, i) => {
    const k = kinds[i];
    if (k === "header" || k === "name") {
      if (countHeaders) n += step;
      return raw;
    }
    if (k !== "block") return raw;
    n += step;
    const num = "N" + String(n).padStart(4, "0");
    const m = raw.match(/^(\s*)(\/?)(\s*)N(\d+)(\s*)(.*)$/i);
    let res = raw;
    if (m) res = m[1] + m[2] + m[3] + num + m[5] + m[6];
    else if (addMissing) {
      const bm = raw.match(/^(\s*)(\/?)\s*(.*)$/);
      if (bm) res = bm[2] + num + (bm[2] ? " " : "  ") + bm[3];
    }
    if (res !== raw) changed += 1;
    return res;
  });
  return { text: out.join(nl), changed, last: n };
}

export function formatForSave(text: string): { text: string; lines: number } {
  const lines = splitLines(text);
  if (lines.length && lines[lines.length - 1] === "") lines.pop();
  return { text: lines.join("\r\n") + "\r\n", lines: lines.length };
}

export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}
