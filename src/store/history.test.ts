import { describe, expect, it } from "vitest";
import { canRedo, canUndo, createHistory, pushHistory, redoHistory, undoHistory } from "./history";

describe("Deshacer / Rehacer", () => {
  it("deshace y rehace ediciones de NC", () => {
    let h = createHistory("A");
    h = pushHistory(h, "B");
    h = pushHistory(h, "C");
    expect(canUndo(h)).toBe(true);
    h = undoHistory(h);
    expect(h.present).toBe("B");
    h = undoHistory(h);
    expect(h.present).toBe("A");
    expect(canUndo(h)).toBe(false);
    h = redoHistory(h);
    expect(h.present).toBe("B");
    expect(canRedo(h)).toBe(true);
  });
});
