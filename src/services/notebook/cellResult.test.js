import { describe, expect, it } from "vitest";

import { initialNotebookState, notebookReducer } from "../../features/notebook/notebookReducer.js";
import { cellResult, MAX_RESULT_CHARS, shortenResult } from "./cellResult.js";
import { createCell, createNotebook, serializeNotebook } from "./ipynb.js";
import { loadNotebook, saveNotebook } from "./notebookStorage.js";

const error = {
  output_type: "error",
  ename: "ValueError",
  evalue: "shapes do not match",
  traceback: ["Traceback (most recent call last):", '  File "Cell In[1]", line 2', "\u001b[31mValueError\u001b[0m: shapes do not match"],
};
const code = (extra) => ({ ...createCell("code", "x = 1"), ...extra });

describe("cellResult", () => {
  it("is the error with its traceback, after what was printed before it", () => {
    const cell = code({ outputs: [{ output_type: "stream", name: "stdout", text: "start\n" }, error], execution_count: 1 });
    expect(cellResult(cell)).toEqual({
      kind: "error",
      text: 'start\nTraceback (most recent call last):\n  File "Cell In[1]", line 2\nValueError: shapes do not match',
    });
  });

  it("names an error that has no traceback", () => {
    const cell = code({ outputs: [{ ...error, ename: "TimeoutError", evalue: "too slow", traceback: [] }] });
    expect(cellResult(cell)).toEqual({ kind: "error", text: "TimeoutError: too slow" });
  });

  it("is the output of a cell that worked, images by name only", () => {
    const outputs = [
      { output_type: "stream", name: "stdout", text: "42\n" },
      { output_type: "display_data", data: { "image/png": "abc", "text/plain": "<Figure>" } },
      { output_type: "execute_result", execution_count: 1, data: { "text/plain": "[1, 2]" } },
    ];
    expect(cellResult(code({ outputs, execution_count: 1 }))).toEqual({ kind: "output", text: "42\n[image]\n[1, 2]" });
  });

  it("says so when a cell ran without an output", () => {
    expect(cellResult(code({ execution_count: 3 }))).toEqual({ kind: "output", text: "(no error, no output)" });
  });

  it("is nothing for a cell that was not run, is still running, or is not code", () => {
    expect(cellResult(code())).toBeNull();
    expect(cellResult(code({ outputs: [error], execution_count: 1 }), { running: true })).toBeNull();
    expect(cellResult(createCell("markdown", "# Notes"))).toBeNull();
  });

  it("is nothing once the code was changed after the run, until it is run again", () => {
    const cell = createCell("code", "x = 1");
    let state = initialNotebookState({ ...createNotebook("Week 3"), cells: [cell] });
    const act = (action) => (state = notebookReducer(state, { id: cell.id, ...action }));
    const result = () => cellResult(state.notebook.cells[0]);
    act({ type: "start" });
    act({ type: "output", output: error });
    act({ type: "finish", executionCount: 1 });
    expect(result().kind).toBe("error");
    act({ type: "edit", source: "x = 2" });
    expect(result()).toBeNull();
    act({ type: "edit", source: "x = 1" });
    expect(result().kind).toBe("error");
    act({ type: "edit", source: "x = 2" });
    act({ type: "start" });
    act({ type: "finish", executionCount: 2 });
    expect(result()).toEqual({ kind: "output", text: "(no error, no output)" });
  });

  it("is nothing when a saved notebook's code is changed before it is run again", () => {
    const cell = code({ outputs: [error], execution_count: 1 });
    const state = initialNotebookState({ ...createNotebook("Week 3"), cells: [cell] });
    expect(cellResult(state.notebook.cells[0]).kind).toBe("error");
    const edited = notebookReducer(state, { type: "edit", id: cell.id, source: "x = 2" });
    expect(cellResult(edited.notebook.cells[0])).toBeNull();
  });
});

describe("cellResult after the notebook is saved and loaded again", () => {
  const ranThenChanged = () => {
    const cell = createCell("code", "x = 1");
    let state = initialNotebookState({ ...createNotebook("Week 3"), cells: [cell] });
    const act = (action) => (state = notebookReducer(state, { id: cell.id, ...action }));
    act({ type: "start" });
    act({ type: "output", output: error });
    act({ type: "finish", executionCount: 1 });
    act({ type: "edit", source: "x = 2  # fixed" });
    return state.notebook;
  };

  it("is still nothing for code changed after its run (the old error isn't sent with the new code)", () => {
    saveNotebook("result-user", ranThenChanged());
    const [cell] = loadNotebook("result-user").notebook.cells;
    expect(cell.source).toBe("x = 2  # fixed");
    expect(cell.outputs).toHaveLength(1);
    expect(cellResult(cell)).toBeNull();
    // Changed back to the code that ran: the error belongs to it again.
    const back = notebookReducer(initialNotebookState({ ...createNotebook("W"), cells: [cell] }), { type: "edit", id: cell.id, source: "x = 1" });
    expect(cellResult(back.notebook.cells[0]).kind).toBe("error");
    localStorage.clear();
  });

  it("keeps the code it ran out of a downloaded .ipynb", () => {
    expect(serializeNotebook(ranThenChanged())).not.toContain("ranSource");
  });

  it("is nothing for a loaded cell that ran without an output once its code is changed", () => {
    const cell = code({ execution_count: 4 });
    const state = initialNotebookState({ ...createNotebook("Week 3"), cells: [cell] });
    expect(cellResult(state.notebook.cells[0])).toEqual({ kind: "output", text: "(no error, no output)" });
    const edited = notebookReducer(state, { type: "edit", id: cell.id, source: "raise ValueError()" });
    expect(cellResult(edited.notebook.cells[0])).toBeNull();
  });
});

describe("shortenResult", () => {
  const lines = Array.from({ length: 200 }, (_, index) => `line ${index}`).join("\n");

  it("keeps the end of an error and the beginning of an output", () => {
    const shortError = shortenResult({ kind: "error", text: `${lines}\nValueError: x` });
    expect(shortError.text.length).toBeLessThanOrEqual(MAX_RESULT_CHARS);
    expect(shortError.text.startsWith("…\nline ")).toBe(true);
    expect(shortError.text.endsWith("\nValueError: x")).toBe(true);
    const shortOutput = shortenResult({ kind: "output", text: lines });
    expect(shortOutput.text.length).toBeLessThanOrEqual(MAX_RESULT_CHARS);
    expect(shortOutput.text.startsWith("line 0\n")).toBe(true);
    expect(shortOutput.text.endsWith("\n…")).toBe(true);
  });

  it("leaves a short result as it is", () => {
    const result = { kind: "error", text: "ValueError: x" };
    expect(shortenResult(result)).toBe(result);
    expect(shortenResult(null)).toBeNull();
  });
});
