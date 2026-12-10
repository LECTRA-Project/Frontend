import { afterEach, describe, expect, it, vi } from "vitest";

import { loadNotebook, loadNotebookSource, saveNotebook, saveNotebookSource } from "./notebookStorage.js";

const notebook = {
  title: "My notes",
  metadata: {},
  cells: [{ id: "a", cell_type: "code", source: "x = 1", metadata: {}, execution_count: 1, outputs: [] }],
};

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("notebookStorage", () => {
  it("saves and restores a notebook per user", () => {
    const savedAt = saveNotebook("user-1", notebook);

    const restored = loadNotebook("user-1");
    expect(restored.savedAt).toBe(savedAt);
    expect(restored.notebook.title).toBe("My notes");
    expect(restored.notebook.cells).toEqual(notebook.cells);
    expect(loadNotebook("user-2")).toBeNull();
  });

  it("explains a full browser storage", () => {
    // Spy on the prototype: newer jsdom versions ignore a spy on the localStorage instance.
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(() => saveNotebook("user-1", notebook)).toThrow(/Browser storage is full/);
    spy.mockRestore();
  });

  it("throws on unreadable saved data instead of silently dropping it", () => {
    localStorage.setItem("lectra:notebook:v1:user-1", "{ broken");
    expect(() => loadNotebook("user-1")).toThrow();
  });
});

describe("the material the notebook was loaded from", () => {
  it("is kept per user, and cleared for the student's own notebook", () => {
    expect(loadNotebookSource("user-1")).toBeNull();
    saveNotebookSource("user-1", "lecture-7");
    expect(loadNotebookSource("user-1")).toBe("lecture-7");
    expect(loadNotebookSource("user-2")).toBeNull();
    saveNotebookSource("user-1", null);
    expect(loadNotebookSource("user-1")).toBeNull();
  });

  it("is never written into the notebook itself (so not into a downloaded .ipynb)", () => {
    saveNotebookSource("user-1", "lecture-7");
    saveNotebook("user-1", notebook);
    expect(localStorage.getItem("lectra:notebook:v1:user-1")).not.toContain("lecture-7");
  });

  it("does nothing when the browser refuses storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => saveNotebookSource("user-1", "lecture-7")).not.toThrow();
  });
});
