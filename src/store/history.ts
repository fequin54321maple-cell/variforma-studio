export interface HistoryState {
  past: string[];
  present: string;
  future: string[];
}

const LIMIT = 80;

export function createHistory(text: string): HistoryState {
  return { past: [], present: text, future: [] };
}

export function pushHistory(h: HistoryState, next: string, coalesce = false): HistoryState {
  if (next === h.present) return h;
  if (coalesce && h.past.length) {
    return { past: h.past, present: next, future: [] };
  }
  const past = h.past.concat(h.present);
  if (past.length > LIMIT) past.splice(0, past.length - LIMIT);
  return { past, present: next, future: [] };
}

export function undoHistory(h: HistoryState): HistoryState {
  if (!h.past.length) return h;
  const past = h.past.slice();
  const present = past.pop() as string;
  return { past, present, future: [h.present, ...h.future] };
}

export function redoHistory(h: HistoryState): HistoryState {
  if (!h.future.length) return h;
  const [present, ...future] = h.future;
  return { past: h.past.concat(h.present), present, future };
}

export function canUndo(h: HistoryState): boolean {
  return h.past.length > 0;
}

export function canRedo(h: HistoryState): boolean {
  return h.future.length > 0;
}
