/** Protocolo VF_CNC: 9600,E,7,2 RTS/CTS. SPINUC / SPINUC(8) / FANUC. */

export const C = { NUL: 0, ENQ: 5, ACK: 6, LF: 10, CR: 13, DC1: 17, DC2: 18, DC3: 19, DC4: 20, NAK: 21, DEL: 127 };

const CTRL_NAMES: Record<number, string> = {
  0: "NUL", 2: "STX", 3: "ETX", 4: "EOT", 5: "ENQ", 6: "ACK", 10: "LF", 13: "CR",
  17: "DC1", 18: "DC2", 19: "DC3", 20: "DC4", 21: "NAK", 127: "DEL",
};

export type ProtocolId = "spinuc" | "spinuc8" | "fanuc" | "plano";

export const PROTOCOLS: Record<ProtocolId, { label: string; afterPctMs?: number }> = {
  spinuc: { label: "SPINUC (como VF_CNC)", afterPctMs: 100 },
  spinuc8: { label: "SPINUC(8)", afterPctMs: 500 },
  fanuc: { label: "FANUC (DC2 … % DC4)" },
  plano: { label: "Texto tal cual" },
};

export interface SerialCfg {
  preset: string;
  baudRate: number;
  dataBits: 7 | 8;
  parity: "none" | "even" | "odd";
  stopBits: 1 | 2;
  flowControl: "none" | "hardware";
  protocol: ProtocolId;
  waitAck: boolean;
  ackTimeoutS: number;
  lineDelayMs: number;
  charDelayMs: number;
  idleEndS: number;
  replyAck: boolean;
}

export const PRESETS: Record<string, Partial<SerialCfg>> = {
  "9600E72": { baudRate: 9600, dataBits: 7, parity: "even", stopBits: 2, flowControl: "hardware" },
  "9600N82": { baudRate: 9600, dataBits: 8, parity: "none", stopBits: 2, flowControl: "hardware" },
};

export const DEFAULTS: SerialCfg = {
  preset: "9600E72",
  baudRate: 9600,
  dataBits: 7,
  parity: "even",
  stopBits: 2,
  flowControl: "hardware",
  protocol: "spinuc",
  waitAck: true,
  ackTimeoutS: 20,
  lineDelayMs: 100,
  charDelayMs: 0,
  idleEndS: 8,
  replyAck: true,
};

export function normCfg(c?: Partial<SerialCfg> | null): SerialCfg {
  const o: SerialCfg = { ...DEFAULTS, ...(c || {}) };
  o.baudRate = parseInt(String(o.baudRate), 10) || 9600;
  o.dataBits = parseInt(String(o.dataBits), 10) === 8 ? 8 : 7;
  o.stopBits = parseInt(String(o.stopBits), 10) === 1 ? 1 : 2;
  o.parity = o.parity === "none" || o.parity === "odd" ? o.parity : "even";
  o.flowControl = o.flowControl === "none" ? "none" : "hardware";
  if (!PROTOCOLS[o.protocol]) o.protocol = "spinuc";
  o.waitAck = !!o.waitAck;
  o.replyAck = !!o.replyAck;
  o.ackTimeoutS = Math.min(600, Math.max(1, Number(o.ackTimeoutS) || 20));
  o.lineDelayMs = Math.min(5000, Math.max(0, Number(o.lineDelayMs) || 0));
  o.charDelayMs = Math.min(200, Math.max(0, Number(o.charDelayMs) || 0));
  o.idleEndS = Math.min(600, Math.max(1, Number(o.idleEndS) || 8));
  let pk: string | null = null;
  for (const k of Object.keys(PRESETS)) {
    const p = PRESETS[k];
    if (p.baudRate === o.baudRate && p.dataBits === o.dataBits && p.parity === o.parity && p.stopBits === o.stopBits) pk = k;
  }
  o.preset = pk || "custom";
  return o;
}

export function portOptions(c: SerialCfg): SerialOptions {
  const n = normCfg(c);
  return {
    baudRate: n.baudRate,
    dataBits: n.dataBits,
    stopBits: n.stopBits,
    parity: n.parity,
    flowControl: n.flowControl,
    bufferSize: 8192,
  };
}

export function cfgLabel(c: SerialCfg): string {
  const n = normCfg(c);
  const par = { even: "E", odd: "O", none: "N" }[n.parity];
  return n.baudRate + " " + par + " " + n.dataBits + " " + n.stopBits + (n.flowControl === "hardware" ? " · RTS/CTS" : " · sin control de flujo");
}

export function toAscii(str: string, stats?: { nonAscii: number }): Uint8Array {
  const s = String(str ?? "");
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c > 127) {
      c = 63;
      if (stats) stats.nonAscii = (stats.nonAscii || 0) + 1;
    }
    out[i] = c;
  }
  return out;
}

export function visible(bytes: Uint8Array | number[]): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] & 0x7f;
    if (b >= 32 && b < 127) s += String.fromCharCode(b);
    else s += "<" + (CTRL_NAMES[b] || "x" + b.toString(16).toUpperCase()) + ">";
  }
  return s;
}

export function cleanLines(text: string): string[] {
  const out: string[] = [];
  String(text ?? "")
    .split(/\r\n|\r|\n/)
    .forEach((raw) => {
      let s = raw.replace(/\t/g, " ").replace(/[\x00-\x1f\x7f]/g, "").trim();
      if (!s || s === "%") return;
      const om = s.match(/^(O\d+)\s+([^(\s].*)$/);
      if (om) {
        out.push(om[1]);
        out.push(om[2].trim());
        return;
      }
      const nm = s.match(/^(\/?N\d+)\s+(.*)$/);
      if (nm) s = nm[1] + " " + nm[2];
      else if (/^\/\s+\S/.test(s)) s = "/" + s.replace(/^\/\s+/, "");
      out.push(s);
    });
  return out;
}

export interface SendStep {
  kind: "write" | "waitAck";
  text?: string;
  bytes?: Uint8Array;
  delayMs: number;
  label?: string;
  line?: boolean;
  timeoutMs?: number;
}

export interface SendPlan {
  steps: SendStep[];
  lines: string[];
  lineCount: number;
  totalBytes: number;
  nonAscii: number;
  estSeconds: number;
  cfg: SerialCfg;
}

export function buildSendPlan(text: string, cfg?: Partial<SerialCfg>): SendPlan {
  const c = normCfg(cfg);
  const stats = { nonAscii: 0 };
  const steps: SendStep[] = [];
  const ld = c.lineDelayMs;
  const w = (s: string, delayMs: number, label?: string, isLine?: boolean) => {
    steps.push({ kind: "write", text: s, bytes: toAscii(s, stats), delayMs, label: label == null ? s : label, line: !!isLine });
  };
  let lines: string[];
  if (c.protocol === "plano") {
    lines = String(text ?? "").split(/\r\n|\r|\n/);
    while (lines.length && lines[lines.length - 1] === "") lines.pop();
    lines.forEach((l) => w(l + "\r\n", ld, l, true));
  } else if (c.protocol === "fanuc") {
    lines = cleanLines(text);
    w("\x12% \n", ld, "<DC2>% ");
    lines.forEach((l) => w(l + "\n", ld, l, true));
    w("%\x14", 0, "%<DC4>");
  } else {
    lines = cleanLines(text);
    if (c.waitAck) {
      w("\x05P\r\n", 0, "<ENQ>P");
      steps.push({ kind: "waitAck", delayMs: 0, timeoutMs: c.ackTimeoutS * 1000 });
    }
    w("%\r\n", PROTOCOLS[c.protocol].afterPctMs || 0, "%");
    lines.forEach((l) => w(l + "\r\n", ld, l, true));
    w("%\r\n", 0, "%");
  }
  let total = 0;
  steps.forEach((st) => {
    if (st.bytes) total += st.bytes.length;
  });
  let estMs = 0;
  steps.forEach((st) => {
    if (st.bytes) estMs += (st.bytes.length * (1 + c.dataBits + (c.parity === "none" ? 0 : 1) + c.stopBits) * 1000) / c.baudRate + st.delayMs;
  });
  return { steps, lines, lineCount: lines.length, totalBytes: total, nonAscii: stats.nonAscii, estSeconds: estMs / 1000, cfg: c };
}

export interface RxEvent {
  type: "enq" | "start" | "end" | "line";
  code?: string;
  by?: string;
  reason?: string;
  text?: string;
  n?: number;
}

export function createRxParser() {
  let buf = "";
  let started = false;
  let ended = false;
  let endReason = "";
  const lines: string[] = [];
  let enqPending = false;
  let bytes = 0;
  const enqs: string[] = [];
  let events: RxEvent[] = [];

  function emitLine(s: string) {
    if (enqPending) {
      enqPending = false;
      const code = s.trim().charAt(0) || "";
      enqs.push(code);
      events.push({ type: "enq", code });
      return;
    }
    const t = s.replace(/\x7f/g, " ").trim();
    if (!t) return;
    if (t.charAt(0) === "%") {
      if (!started) {
        started = true;
        events.push({ type: "start", by: "%" });
      } else if (lines.length) {
        ended = true;
        endReason = "%";
        events.push({ type: "end", reason: "%" });
      }
      return;
    }
    if (!started) {
      started = true;
      events.push({ type: "start", by: "texto" });
    }
    lines.push(t);
    events.push({ type: "line", text: t, n: lines.length });
  }

  function push(chunk: Uint8Array): RxEvent[] {
    events = [];
    for (let i = 0; i < chunk.length && !ended; i++) {
      const b = chunk[i] & 0x7f;
      bytes += 1;
      if (b === C.ENQ) {
        if (buf.trim()) emitLine(buf);
        buf = "";
        enqPending = true;
        continue;
      }
      if (b === C.DC2) {
        if (!started) {
          started = true;
          events.push({ type: "start", by: "DC2" });
        }
        continue;
      }
      if (b === C.DC4) {
        if (buf.trim()) emitLine(buf);
        buf = "";
        if (started && !ended) {
          ended = true;
          endReason = "DC4";
          events.push({ type: "end", reason: "DC4" });
        }
        continue;
      }
      if (b === C.LF || b === C.CR) {
        if (buf.length || enqPending) emitLine(buf);
        buf = "";
        continue;
      }
      if (b === 9) {
        buf += " ";
        continue;
      }
      if (b < 32) continue;
      if (b === C.DEL && !buf.length) continue;
      buf += String.fromCharCode(b);
    }
    return events;
  }

  function result() {
    return { started, ended, endReason, lines: lines.slice(), bytes, enqs: enqs.slice() };
  }

  function finish() {
    if (!ended && buf.trim() && !enqPending) emitLine(buf);
    buf = "";
    return result();
  }

  return {
    push,
    finish,
    result,
    get started() {
      return started;
    },
    get ended() {
      return ended;
    },
  };
}

function isNBlock(l: string): boolean {
  return /^\/?N\d{2,5}(\s|$)/.test(l);
}

export function splitReceived(lines: string[]) {
  const progs: Array<{ o: string; name: string; lines: string[] }> = [];
  let cur: { o: string; name: string; lines: string[] } | null = null;
  let expectName = false;
  (lines || []).forEach((l) => {
    const om = l.match(/^O(\d+)(?:\s+(.*))?$/);
    if (om) {
      const rest = (om[2] || "").trim();
      cur = { o: om[1], name: rest, lines: [] };
      progs.push(cur);
      expectName = !rest;
      return;
    }
    if (!cur) {
      cur = { o: "", name: "", lines: [] };
      progs.push(cur);
      expectName = false;
    }
    if (expectName) {
      expectName = false;
      if (!isNBlock(l)) {
        cur.name = l;
        return;
      }
    }
    cur.lines.push(l);
  });
  return progs;
}

function callsProgram(prog: { lines: string[] }, num: number): boolean {
  const re = new RegExp("M98\\s*P0*" + num + "(?!\\d)");
  return prog.lines.some((l) => re.test(l));
}

function fmtBlock(l: string): string {
  const m = l.match(/^(\/?N\d+)\s*(.*)$/);
  if (!m) return l;
  return m[2] ? m[1] + " " + (m[1].length < 6 ? " " : "") + m[2] : m[1];
}

export function toNcd(progs: Array<{ o: string; name: string; lines: string[] }>): string {
  const out = [""];
  progs.forEach((p) => {
    if (p.o) out.push("       O" + p.o);
    if (p.name) out.push("       " + p.name);
    p.lines.forEach((l) => out.push(fmtBlock(l)));
  });
  out.push("%");
  return out.join("\r\n") + "\r\n";
}

export function groupPrograms(lines: string[]) {
  const progs = splitReceived(lines);
  const groups: Array<{ progs: typeof progs }> = [];
  progs.forEach((p) => {
    const g = groups[groups.length - 1];
    const n = parseInt(p.o, 10);
    if (g && p.o && g.progs.some((q) => callsProgram(q, n))) g.progs.push(p);
    else groups.push({ progs: [p] });
  });
  return groups.map((g) => {
    const first = g.progs[0];
    const stem = (first.name || (first.o ? "O" + first.o : "recibido")).replace(/[^A-Za-z0-9_\-]+/g, "_").replace(/^_+|_+$/g, "") || "recibido";
    const nl = g.progs.reduce((a, p) => a + p.lines.length, 0);
    return {
      progs: g.progs,
      name: stem + ".NCD",
      stem,
      lineCount: nl,
      label: g.progs.map((p) => (p.o ? "O" + p.o : "(sin O)") + (p.name ? " " + p.name : "")).join(" + "),
      text: toNcd(g.progs),
    };
  });
}
