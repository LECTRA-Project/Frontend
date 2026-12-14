import DOMPurify from "dompurify";
import katex from "katex";
import { Marked } from "marked";
import markedKatex from "marked-katex-extension";

/*
  Markdown → safe HTML for Markdown cells, and sanitising of HTML outputs (e.g. pandas tables).
  Everything goes through DOMPurify, so notebook files cannot run scripts in the page.
  Math: $inline$ and $$display$$ are rendered with KaTeX.
*/
const marked = new Marked({ gfm: true });
marked.use(markedKatex({ throwOnError: false, nonStandard: true }));

/*
  Chat answers need a stricter rule than notes: they often contain prices ("$1 per month …
  $121, $484"), which the loose rule above would turn into one long formula that can't wrap.
  The extension's standard rule was too strict the other way: a formula could only start after
  a space and end before a space or ? ! . , : — so "$GINI_{split}$; the tree …" or "($x$)" ran
  on to a later $ and showed as one red KaTeX error. Answers use Pandoc's rule instead:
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

const answerMarked = new Marked({ gfm: true });
// The extension's $$…$$ blocks, with the inline rule above.
const blockMath = markedKatex({ throwOnError: false })
  .extensions.filter((extension) => extension.level === "block")
  .map((extension) => ({
    ...extension,
    renderer(token) {
      return withTexSource(extension.renderer.call(this, token), token.text);
    },
  }));
answerMarked.use({ extensions: [answerInlineMath, ...blockMath] });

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
