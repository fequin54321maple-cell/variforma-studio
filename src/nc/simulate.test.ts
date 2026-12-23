import { describe, expect, it } from "vitest";
import { simulate, stateAt } from "./simulate";
import { DEMO_ONE_TEXT, DEMO_TWO_TEXT } from "../demos";
import { splitHeads, syncTimeline } from "./dual";

describe("simulador", () => {
  it("expande M98 P9001 y recorre la copa demo", () => {
    const sim = simulate(DEMO_ONE_TEXT);
    const moves = sim.blocks.filter((b) => b.kind === "move" && b.points.length >= 2);
    expect(moves.length).toBeGreaterThan(20);
    const g50 = sim.blocks.find((b) => b.kind === "g50");
    expect(g50?.endX).toBe(824);
    expect(g50?.endZ).toBe(375);
    const arc = moves.find((b) => b.g === 2);
    expect(arc).toBeTruthy();
    expect(sim.cycle.totalS).toBeGreaterThan(0);
  });

  it("etiqueta M03 como husillo ON y M05 como fin de programa", () => {
    const sim = simulate(DEMO_ONE_TEXT);
    const ev = sim.blocks.flatMap((b) => b.events).join(" | ");
    expect(ev).toMatch(/M03 husillo ON/);
    expect(ev).toMatch(/M05 fin de programa/);
  });

  it("sincroniza las esperas M107/M108/M109 de las dos cabezas", () => {
    const sp = splitHeads(DEMO_TWO_TEXT);
    const a = simulate(sp.head1);
    const b = simulate(sp.head2);
    const sync = syncTimeline(a, b);
    expect(sync.codes).toEqual([107, 108, 109]);
    expect(sync.pairs.length).toBe(3);
    expect(sync.issues.length).toBe(0);
    expect(sync.total).toBeGreaterThan(a.cycle.totalS);
  });

  it("interpola la posición a mitad de ciclo", () => {
    const sim = simulate(DEMO_ONE_TEXT);
    const st = stateAt(sim, sim.cycle.totalS / 2);
    expect(st.x).not.toBeNull();
    expect(st.z).not.toBeNull();
  });
});
