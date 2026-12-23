import { describe, expect, it } from "vitest";
import { buildSendPlan, cleanLines, createRxParser, toAscii } from "./proto";

describe("protocolo serie VF_CNC", () => {
  it("arma el plan SPINUC con ENQ, ACK, % y CRLF", () => {
    const plan = buildSendPlan("O9000\nN10 M30\n%\n", { protocol: "spinuc", waitAck: true });
    expect(plan.steps[0].label).toBe("<ENQ>P");
    expect(plan.steps[1].kind).toBe("waitAck");
    expect(plan.lines).toContain("O9000");
    expect(plan.cfg.baudRate).toBe(9600);
    expect(plan.cfg.dataBits).toBe(7);
    expect(plan.cfg.parity).toBe("even");
    expect(plan.cfg.stopBits).toBe(2);
    expect(plan.cfg.flowControl).toBe("hardware");
  });

  it("FANUC usa DC2 y DC4", () => {
    const plan = buildSendPlan("O1\nM30\n", { protocol: "fanuc" });
    expect(plan.steps[0].label).toBe("<DC2>% ");
    expect(plan.steps[plan.steps.length - 1].label).toBe("%<DC4>");
  });

  it("limpia líneas como VF_CNC", () => {
    expect(cleanLines("       O9000\n       COPA1HMRA\n/N0030 M98 P0004\n%\n")).toEqual(["O9000", "COPA1HMRA", "/N0030 M98 P0004"]);
  });

  it("el receptor reconoce ENQ P y el cierre %", () => {
    const p = createRxParser();
    p.push(toAscii("\x05P\r\n"));
    p.push(toAscii("%\r\nO12\r\nN10 M30\r\n%\r\n"));
    const r = p.finish();
    expect(r.enqs).toContain("P");
    expect(r.ended).toBe(true);
    expect(r.lines).toContain("O12");
  });
});
