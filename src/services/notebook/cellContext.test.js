import { describe, expect, it } from "vitest";

import { displayChatTitle, parseNotebookContext, withNotebookContext } from "./cellContext.js";

const CODE = "def f(x):\n    return x\n\n\n\tprint(f(2))  # blank lines and a tab";
const MARKDOWN = "# Notes\n\n- a\n- b";

describe("parseNotebookContext", () => {
  it("reads back the question and every cell exactly as withNotebookContext wrote them", () => {
    const content = withNotebookContext("Why does this fail?\nSecond line", [
      { cellType: "code", position: 3, source: CODE, notebookTitle: "Week 5" },
      { cellType: "markdown", position: 4, source: MARKDOWN, notebookTitle: "" },
    ]);
    expect(parseNotebookContext(content)).toEqual({
      text: "Why does this fail?\nSecond line",
      cells: [
        { label: "Python cell 3", cellType: "code", position: 3, notebookTitle: "Week 5", source: CODE, result: null },
        { label: "Markdown cell 4", cellType: "markdown", position: 4, notebookTitle: "", source: MARKDOWN, result: null },
      ],
    });
  });

  it("reads back the error or output of a cell that was run", () => {
    const error = { kind: "error", text: "Traceback (most recent call last):\nValueError: shapes" };
    const output = { kind: "output", text: "42" };
    const content = withNotebookContext("Why?", [
      { cellType: "code", position: 1, source: CODE, notebookTitle: "Week 5", result: error },
      { cellType: "code", position: 2, source: "print(42)", notebookTitle: "", result: output },
      { cellType: "code", position: 3, source: "x", notebookTitle: "" },
    ]);
    expect(content).toContain(`${CODE}\n\`\`\`\nError when I ran it:\n\`\`\`text\n${error.text}\n\`\`\``);
    expect(content).toContain("Output when I ran it:\n```text\n42\n```");
    const { text, cells } = parseNotebookContext(content);
    expect(text).toBe("Why?");
    expect(cells.map((cell) => cell.source)).toEqual([CODE, "print(42)", "x"]);
    expect(cells.map((cell) => cell.result)).toEqual([error, output, null]);
  });

  it("leaves a question without cells as it is", () => {
    expect(parseNotebookContext("What is A*?")).toEqual({ text: "What is A*?", cells: [] });
    expect(parseNotebookContext("")).toEqual({ text: "", cells: [] });
  });
});

describe("withNotebookContext with a limit", () => {
  const item = { cellType: "code", position: 1, source: "x = 1", notebookTitle: "", result: { kind: "error", text: `${"long line\n".repeat(60)}ValueError: x` } };

  it("shortens the results, then leaves them out, before the question gets too long", () => {
    const full = withNotebookContext("Why?", [item]);
    const without = withNotebookContext("Why?", [{ ...item, result: null }]);
    expect(withNotebookContext("Why?", [item], full.length)).toBe(full);
    const short = withNotebookContext("Why?", [item], full.length - 1);
    expect(short.length).toBeLessThan(full.length);
    expect(short).toContain("\nValueError: x\n```");
    expect(withNotebookContext("Why?", [item], without.length)).toBe(without);
  });
});

describe("displayChatTitle", () => {
  it("drops the notebook block from titles the backend made from a question with cells", () => {
    expect(displayChatTitle("What do these notes mean? Notebook context (cells I added…")).toBe("What do these notes mean?");
    expect(displayChatTitle("Why? Notebook context…")).toBe("Why?");
    expect(displayChatTitle("Explain this loop please Notebook…")).toBe("Explain this loop please");
  });

  it("keeps ordinary titles", () => {
    expect(displayChatTitle("How do I open a Notebook")).toBe("How do I open a Notebook");
    expect(displayChatTitle("New chat")).toBe("New chat");
    expect(displayChatTitle(undefined)).toBeUndefined();
  });
});
