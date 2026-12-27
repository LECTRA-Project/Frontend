import DOMPurify from "dompurify";
import katex from "katex";
import { Marked } from "marked";
import markedKatex from "marked-katex-extension";

/*
  Markdown → safe HTML for Markdown cells, and sanitising of HTML outputs (e.g. pandas tables).
  Everything goes through DOMPurify, so notebook files cannot run scripts in the page.
  Math: $inline$, $$display$$, \(inline\) and \[display\] are rendered with KaTeX, in notes
  and in answers alike (the rules below).
*/
const marked = new Marked({ gfm: true });

/*
  Dollar math needs a strict rule: notes and answers often contain prices ("$5 and $10",
  "$1 per month … $121, $484"), which a loose rule turns into one long formula that can't wrap.
  The extension's standard rule was too strict the other way: a formula could only start after
  a space and end before a space or ? ! . , : — so "$GINI_{split}$; the tree …" or "($x$)" ran
  on to a later $ and showed as one red KaTeX error. Both renderers use Pandoc's rule instead:
  no space right inside the dollars, no letter or digit right before the opening one, and no
  digit right after the closing one (that keeps prices as text).
*/
const ANSWER_INLINE_MATH = /^(\${1,2})(?![\s$])((?:\\.|[^\\\n$])+?)(?<!\s)\1(?!\d)/;
const OPENS_AFTER = /[^\p{L}\p{N}\\]/u;

const answerInlineMath = {
  name: "inlineKatex",
  level: "inline",
  start(src) {
    for (let index = src.indexOf("$"); index !== -1; index = src.indexOf("$", index + 1)) {
      const opens = index === 0 || OPENS_AFTER.test(src.charAt(index - 1));
      if (opens && ANSWER_INLINE_MATH.test(src.slice(index))) return index;
      while (src.charAt(index + 1) === "$") index += 1;
    }
    return undefined;
  },
  tokenizer(src) {
    const match = ANSWER_INLINE_MATH.exec(src);
    if (!match) return undefined;
    return { type: "inlineKatex", raw: match[0], text: match[2].trim(), displayMode: match[1].length === 2 };
  },
  renderer(token) {
    return withTexSource(katex.renderToString(token.text, { throwOnError: false, displayMode: token.displayMode }), token.text);
  },
};

/*
  Keeps a formula's TeX on the rendered formula as data-tex. KaTeX also writes it in a
  MathML annotation, but DOMPurify removes that; "Ask about this" quotes a selected formula
  as its TeX ($…$) instead of the rendered symbols.
*/
const escapeAttribute = (text) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function withTexSource(html, tex) {
  return html.replace('<span class="katex">', `<span class="katex" data-tex="${escapeAttribute(tex)}">`);
}

/*
  LaTeX's own delimiters: \(inline\) and \[display\], as the assistant often writes them.
  Without this, Markdown reads "\(" as an escaped "(" and shows "(G = 1 - \sum_i p_i^2)".
  Code spans and code blocks are tokenized before this, so their text is never touched.
  \( … \) stays on one line; \[ … \] may span lines. An unclosed one (an answer still being
  typed) stays text until its closing delimiter arrives.
*/
const LATEX_MATH = /^\\\((?!\s*\\\))((?:[^\\\n]|\\(?!\)))+?)\\\)|^\\\[(?!\s*\\\])((?:[^\\]|\\(?!\]))+?)\\\]/;

const latexDelimiterMath = {
  name: "latexDelimiterMath",
  level: "inline",
  start(src) {
    for (let index = src.indexOf("\\"); index !== -1; index = src.indexOf("\\", index + 1)) {
      if (LATEX_MATH.test(src.slice(index))) return index;
    }
    return undefined;
  },
  tokenizer(src) {
    const match = LATEX_MATH.exec(src);
    if (!match) return undefined;
    const displayMode = match[2] !== undefined;
    return { type: "latexDelimiterMath", raw: match[0], text: (displayMode ? match[2] : match[1]).trim(), displayMode };
  },
  renderer(token) {
    return withTexSource(katex.renderToString(token.text, { throwOnError: false, displayMode: token.displayMode }), token.text);
  },
};

const answerMarked = new Marked({ gfm: true });
// The extension's $$…$$ blocks, with the inline rules above.
const blockMath = markedKatex({ throwOnError: false })
  .extensions.filter((extension) => extension.level === "block")
  .map((extension) => ({
    ...extension,
    renderer(token) {
      return withTexSource(extension.renderer.call(this, token), token.text);
    },
  }));
answerMarked.use({ extensions: [latexDelimiterMath, answerInlineMath, ...blockMath] });
marked.use({ extensions: [latexDelimiterMath, answerInlineMath, ...blockMath] });

// <style> would restyle the whole app (pandas emits one); forms and inputs have no use in notes.
const PURIFY_OPTIONS = { FORBID_TAGS: ["style", "form", "input", "button", "textarea", "select"] };

// Links in notes open in a new tab and cannot reach back into the app.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A" && node.getAttribute("href")) {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
});

export function renderMarkdown(source) {
  return DOMPurify.sanitize(marked.parse(source), PURIFY_OPTIONS);
}

/* Markdown of a study assistant answer → safe HTML (dollar amounts stay text). */
export function renderAnswerMarkdown(source) {
  return DOMPurify.sanitize(answerMarked.parse(source), PURIFY_OPTIONS);
}

export function sanitizeHtml(html) {
  return DOMPurify.sanitize(html, PURIFY_OPTIONS);
}
