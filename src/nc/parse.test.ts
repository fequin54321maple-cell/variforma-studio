import { describe, expect, it } from "vitest";
import { stripComments } from "./comments";
import { parseWords, splitPrograms } from "./parse";
import { DEMO_ONE_TEXT, DEMO_TWO_TEXT } from "../demos";
import { splitHeads } from "./dual";

describe("parser NC Variforma", () => {
  it("quita comentarios y punto y coma", () => {
    expect(stripComments("N0010 G01 X10. (nota) ; resto")).toBe("N0010 G01 X10.");
  });

  it("lee palabras de eje en modo diámetro", () => {
    const w = parseWords("G01 X553.75 Z187.337 F250");
    expect(w.G).toEqual([1]);
    expect(w.X).toEqual([553.75]);
    expect(w.Z).toEqual([187.337]);
    expect(w.F).toEqual([250]);
  });

  it("parte el demo de 1 cabeza en O9000 y O9001", () => {
    const progs = splitPrograms(DEMO_ONE_TEXT);
    expect(progs.map((p) => p.oNumber)).toEqual([9000, 9001]);
    expect(progs[1].name).toBe("COPA1HSRA");
  });

  it("parte el demo de 2 cabezas por marcas HEAD1/HEAD2", () => {
    const sp = splitHeads(DEMO_TWO_TEXT);
    expect(sp.found).toBe(true);
    expect(sp.head1).toContain("CABEZA 1");
    expect(sp.head2).toContain("CABEZA 2");
    expect(sp.head1).toContain("M107");
    expect(sp.head2).toContain("M9");
  });
});
