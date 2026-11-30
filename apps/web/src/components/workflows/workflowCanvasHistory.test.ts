import { describe, expect, it } from "vite-plus/test";
import { canvasHistory } from "./workflowCanvasHistory";

describe("canvas history", () => {
  it("undoes and redoes edits, and discards the redo branch after a new edit", () => {
    const initial = canvasHistory.empty<string>();
    const edited = canvasHistory.record(initial, "start");
    const undo = canvasHistory.undo(edited, "changed")!;
    expect(undo.value).toBe("start");
    const redo = canvasHistory.redo(undo.history, undo.value)!;
    expect(redo.value).toBe("changed");
    expect(canvasHistory.redo(canvasHistory.record(undo.history, "start"), "other")).toBeNull();
  });

  it("bounds history and ignores empty undo and redo", () => {
    let history = canvasHistory.empty<number>();
    expect(canvasHistory.undo(history, 0)).toBeNull();
    for (let i = 0; i < 110; i++) history = canvasHistory.record(history, i);
    expect(history.past).toHaveLength(100);
    expect(history.past[0]).toBe(10);
    expect(canvasHistory.redo(history, 110)).toBeNull();
  });
});
