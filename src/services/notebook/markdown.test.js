import { describe, expect, it } from "vitest";

import { renderAnswerMarkdown, renderMarkdown, sanitizeHtml } from "./markdown.js";

describe("renderMarkdown", () => {
  it("renders headings, emphasis, lists and links", () => {
    const html = renderMarkdown("# Title\n\n**bold** *it*\n\n- a\n\n1. one\n\n[site](https://example.org)");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<em>it</em>");
    expect(html).toContain("<li>a</li>");
    expect(html).toContain("<ol>");
    expect(html).toContain('href="https://example.org"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it("renders $math$ with KaTeX", () => {
    expect(renderMarkdown("Area: $\\pi r^2$")).toContain('class="katex"');
  });

  it("removes scripts, event handlers and javascript: links", () => {
    const html = renderMarkdown('<script>alert(1)</script><img src="x" onerror="alert(2)">\n\n[x](javascript:alert(3))');
    expect(html).not.toMatch(/<script|onerror|href="javascript:/);
    expect(html).toContain("<img");
  });

  // FE-03: a Markdown cell turned "$5 and $10" into a formula.
  it("keeps prices as text and still renders real math", () => {
    const prices = renderMarkdown("It costs $5 and $10 later");
    expect(prices).not.toContain("katex");
    expect(prices).toContain("It costs $5 and $10 later");
    expect(renderMarkdown("Then $x^2$ holds.")).toContain('class="katex"');
    expect(renderMarkdown("$$\\sum_i p_i^2$$")).toContain("katex-display");
  });

  // FE-02: \( \) and \[ \] in notes too.
  it("renders \\( \\) and \\[ \\] math", () => {
    expect(renderMarkdown("Area: \\(\\pi r^2\\)")).toContain('class="katex"');
    expect(renderMarkdown("\\[\\sum_i p_i^2\\]")).toContain("katex-display");
  });
});

describe("sanitizeHtml", () => {
  it("keeps tables but drops <style>, which would restyle the whole app", () => {
    const html = sanitizeHtml("<style>body{display:none}</style><table><tr><td>1</td></tr></table>");
    expect(html).not.toContain("<style");
    expect(html).toContain("<td>1</td>");
  });
});

describe("renderAnswerMarkdown (chat answers)", () => {
  it("keeps dollar amounts as text instead of one long formula", () => {
    const html = renderAnswerMarkdown(
      "All three cost well under $1 per month even at the highest volume (25,000 SKUs/day). Totals of $121, $484, or $1,210."
    );
    expect(html).not.toContain("katex");
    expect(html).toContain("$1 per month");
    expect(html).toContain("$121, $484, or $1,210");
  });

  it("still renders real inline and display math", () => {
    expect(renderAnswerMarkdown("The index is $Gini(t) = 1 - p^2$, for each node.")).toContain("katex");
    expect(renderAnswerMarkdown("$$\\Delta = I(parent)$$")).toContain("katex-display");
  });

  const formulas = (html) => (html.match(/class="katex"/g) || []).length;

  it("ends a formula before ; ) - / and other punctuation", () => {
    // A real answer: the first formula ran on to the last $ and showed as a red KaTeX error.
    const html = renderAnswerMarkdown(
      "A competing split would get its own $GINI_{split}$; the tree takes whichever leaves **smaller** $GINI_{split}$ / **larger** gain."
    );
    expect(formulas(html)).toBe(2);
    expect(html).not.toContain("katex-error");
    expect(html).toContain("<strong>smaller</strong>");
    expect(formulas(renderAnswerMarkdown("the score ($x$) and $y$; then a $z$-score"))).toBe(3);
  });

  it("starts a formula at the beginning, after punctuation, but not inside a word", () => {
    expect(formulas(renderAnswerMarkdown("$k$ clusters"))).toBe(1);
    expect(formulas(renderAnswerMarkdown("**$k$** clusters"))).toBe(1);
    expect(renderAnswerMarkdown("costs US$5 and US$7.")).not.toContain("katex");
  });

  it("keeps prices next to formulas and inline $$ math", () => {
    const html = renderAnswerMarkdown("Pay $5 and $10. Then $x^2$ holds, and $$a+b$$ too.");
    expect(formulas(html)).toBe(2);
    expect(html).toContain("Pay $5 and $10.");
  });

  // FE-02: answers often use LaTeX's own delimiters; Markdown showed them as "(x^2)".
  it("renders \\( \\) inline and \\[ \\] display math", () => {
    const html = renderAnswerMarkdown("Gini is \\(G = 1 - \\sum_i p_i^2\\), where \\(p_i\\) is a share.");
    expect(formulas(html)).toBe(2);
    expect(html).not.toContain("(G = 1");
    expect(renderAnswerMarkdown("Entropy:\n\n\\[\nH = -\\sum_i p_i \\log_2 p_i\n\\]")).toContain("katex-display");
    expect(renderAnswerMarkdown("inline \\[x^2\\] too")).toContain("katex-display");
  });

  it("leaves \\( \\) in code, unclosed delimiters and empty ones as text", () => {
    const code = renderAnswerMarkdown("Use `\\(x\\)` here.\n\n```latex\n\\[ y \\]\n```");
    expect(code).not.toContain("katex");
    expect(code).toContain("\\(x\\)");
    expect(code).toContain("\\[ y \\]");
    // An answer still being typed: the formula isn't closed yet.
    expect(renderAnswerMarkdown("Gini is \\(G = 1 - \\sum")).not.toContain("katex");
    expect(renderAnswerMarkdown("empty \\( \\) here")).not.toContain("katex");
  });

  it("keeps the TeX of \\( \\) math as data-tex", () => {
    const box = document.createElement("div");
    box.innerHTML = renderAnswerMarkdown("see \\(p_i^2\\)");
    expect(box.querySelector(".katex").dataset.tex).toBe("p_i^2");
  });
});

describe("the TeX of a rendered formula", () => {
  it("is kept on the formula as data-tex, inline and as a block", () => {
    const texOf = (html) => {
      const box = document.createElement("div");
      box.innerHTML = html;
      return [...box.querySelectorAll(".katex")].map((formula) => formula.dataset.tex);
    };
    expect(texOf(renderAnswerMarkdown('Error: $e^2 < "x"$ here.'))).toEqual(['e^2 < "x"']);
    expect(texOf(renderAnswerMarkdown("$$\\Delta = I(parent)$$"))).toEqual(["\\Delta = I(parent)"]);
  });
});
