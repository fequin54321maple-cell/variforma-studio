import { intWords, parseWords } from "./parse";
import { stripComments } from "./comments";
import type { SimBlock, SimResult } from "./types";

export const HEAD_MARK_RE = /^\s*\(\s*(?:HEAD|CABEZA|PATH|CAB)\s*[-_ ]?\s*([12])\b[^)]*\)\s*$/i;
export const DEFAULT_WAIT_SPEC = "auto";

export function splitHeads(text: string): { found: boolean; head1: string; head2: string; preamble: string } {
  const lines = String(text ?? "").replace(/\r\n?/g, "\n").split("\n");
  const parts: Record<1 | 2, string[]> = { 1: [], 2: [] };
  let cur: 0 | 1 | 2 = 0;
  let found = 0;
  const pre: string[] = [];
  for (const raw of lines) {
    const m = raw.match(HEAD_MARK_RE);
    if (m) {
      cur = parseInt(m[1], 10) as 1 | 2;
      found |= cur;
      continue;
    }
    if (cur) parts[cur].push(raw);
    else pre.push(raw);
  }
  const trim = (arr: string[]) => {
    const a = arr.slice();
    while (a.length && !a[a.length - 1].trim()) a.pop();
    while (a.length && !a[0].trim()) a.shift();
    return a.join("\n") + (a.length ? "\n" : "");
  };
  return { found: found === 3, head1: trim(parts[1]), head2: trim(parts[2]), preamble: trim(pre) };
}

export function joinHeads(head1: string, head2: string): string {
  const clean = (s: string) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  return "(HEAD1)\n" + clean(head1) + "\n(HEAD2)\n" + clean(head2) + "\n";
}

export function parseWaitSpec(spec: string | null | undefined): number[] {
  const out: number[] = [];
  let src = String(spec ?? DEFAULT_WAIT_SPEC);
  if (/^\s*auto\b/i.test(src)) {
    src = src.replace(/^\s*auto\b[\s:]*/i, "");
    if (!src.trim()) src = "100-199";
  }
  src.split(/[\s,;]+/).forEach((tok) => {
    tok = tok.trim().replace(/^M/i, "");
    if (!tok) return;
    const r = tok.match(/^(\d+)\s*-\s*M?(\d+)$/i);
    if (r) {
      let a = parseInt(r[1], 10);
      let b = parseInt(r[2], 10);
      if (a > b) {
        const t = a;
        a = b;
        b = t;
      }
      for (let k = a; k <= b && k - a < 10000; k++) out.push(k);
    } else if (/^\d+$/.test(tok)) out.push(parseInt(tok, 10));
  });
  return Array.from(new Set(out)).sort((x, y) => x - y);
}

function blockMCodes(b: SimBlock): number[] {
  const body = stripComments(b.raw || b.text || "");
  return intWords(parseWords(body), "M");
}

export function resolveWaitCodes(simA: SimResult, simB: SimResult, spec = DEFAULT_WAIT_SPEC): number[] {
  const cand = parseWaitSpec(spec);
  if (!/^\s*auto\b/i.test(spec)) return cand;
  const set = new Set(cand);
  const present = (s: SimResult) => {
    const out = new Set<number>();
    s.blocks.forEach((b) => {
      if (b.skipped || b.kind === "skip") return;
      blockMCodes(b).forEach((m) => {
        if (set.has(m)) out.add(m);
      });
    });
    return out;
  };
  const a = present(simA);
  const b = present(simB);
  return cand.filter((c) => a.has(c) && b.has(c));
}

export interface WaitHit {
  code: number;
  t: number;
  line: number;
  idx: number;
}

export function findWaits(sim: SimResult, waitCodes: number[]): WaitHit[] {
  const set = new Set(waitCodes);
  const out: WaitHit[] = [];
  sim.blocks.forEach((b, idx) => {
    if (b.skipped || b.kind === "skip") return;
    blockMCodes(b).forEach((m) => {
      if (set.has(m)) out.push({ code: m, t: b.t0, line: b.line, idx });
    });
  });
  return out;
}

export interface SyncSeg {
  g: number;
  l: number;
  wait: boolean;
  code: number | null;
}

export interface SyncResult {
  codes: number[];
  waits: WaitHit[][];
  pairs: Array<{ index: number; code: number; lines: [number, number]; arrive: [number, number]; release: number; waiter: number | null; waitS: number }>;
  issues: Array<{ kind: string; head: number; code: number; line: number; index: number; otherCode?: number | null }>;
  segs: SyncSeg[][];
  offsets: [number, number];
  totals: [number, number];
  ends: [number, number];
  total: number;
}

export function syncTimeline(simA: SimResult, simB: SimResult, waitCodes?: number[]): SyncResult {
  const codes = waitCodes || resolveWaitCodes(simA, simB);
  const totals: [number, number] = [simA.cycle.totalS || 0, simB.cycle.totalS || 0];
  const waits = [findWaits(simA, codes), findWaits(simB, codes)];
  const segs: SyncSeg[][] = [
    [{ g: 0, l: 0, wait: false, code: null }],
    [{ g: 0, l: 0, wait: false, code: null }],
  ];
  const off: [number, number] = [0, 0];
  const pairs: SyncResult["pairs"] = [];
  const issues: SyncResult["issues"] = [];
  const n = Math.max(waits[0].length, waits[1].length);
  let broken = -1;
  for (let i = 0; i < n; i++) {
    const a = waits[0][i];
    const b = waits[1][i];
    if (!a || !b) {
      const w = a || b;
      const h = a ? 0 : 1;
      issues.push({ kind: "unmatched", head: h, code: w.code, line: w.line, index: i });
      continue;
    }
    if (a.code !== b.code) {
      broken = i;
      break;
    }
    const arrive: [number, number] = [a.t + off[0], b.t + off[1]];
    const rel = Math.max(arrive[0], arrive[1]);
    let waiter: number | null = null;
    [a, b].forEach((w, h) => {
      if (arrive[h] < rel - 1e-9) {
        segs[h].push({ g: arrive[h], l: w.t, wait: true, code: w.code });
        waiter = h;
      }
      segs[h].push({ g: rel, l: w.t, wait: false, code: null });
      off[h] = rel - w.t;
    });
    pairs.push({
      index: i,
      code: a.code,
      lines: [a.line, b.line],
      arrive,
      release: rel,
      waiter,
      waitS: waiter == null ? 0 : rel - arrive[waiter],
    });
  }
  if (broken >= 0) {
    for (let h = 0; h < 2; h++) {
      for (let i = broken; i < waits[h].length; i++) {
        const w = waits[h][i];
        const other = waits[1 - h][i];
        issues.push({
          kind: i === broken ? "order" : "unmatched",
          head: h,
          code: w.code,
          line: w.line,
          index: i,
          otherCode: other ? other.code : null,
        });
      }
    }
  }
  const ends: [number, number] = [totals[0] + off[0], totals[1] + off[1]];
  return { codes, waits, pairs, issues, segs, offsets: off, totals, ends, total: Math.max(ends[0], ends[1]) };
}

export function syncLocalTime(sync: SyncResult, h: 0 | 1, g: number): number {
  const segs = sync.segs[h];
  const tot = sync.totals[h];
  let s = segs[0];
  for (let i = 0; i < segs.length; i++) {
    if (segs[i].g <= g + 1e-9) s = segs[i];
    else break;
  }
  if (s.wait) return s.l;
  return Math.max(0, Math.min(tot, s.l + (g - s.g)));
}

export function waitLintIssues(sync: SyncResult, h: 0 | 1): Array<{ level: "error"; code: string; line: number; message: string }> {
  const name = ["Cabeza 1", "Cabeza 2"];
  return sync.issues
    .filter((it) => it.head === h)
    .map((it) => {
      if (it.kind === "order") {
        return {
          level: "error" as const,
          code: "WAIT_ORDER_MISMATCH",
          line: it.line,
          message:
            "M" +
            it.code +
            " (espera n.º " +
            (it.index + 1) +
            ") no coincide con " +
            (it.otherCode != null ? "M" + it.otherCode : "nada") +
            " en " +
            name[1 - h] +
            ".",
        };
      }
      return {
        level: "error" as const,
        code: "WAIT_UNMATCHED",
        line: it.line,
        message: "M" + it.code + " (espera n.º " + (it.index + 1) + ") no tiene pareja en " + name[1 - h] + ".",
      };
    });
}
