/*
  "Ask about this" (#77): a part of an answer the student selected, sent with their question.

  The chat API takes plain text only, so the quote follows the question in a clearly marked
  block, each line starting with "> ":

    Why is it squared?

    About this part of your earlier answer:
    > The error is squared so that larger mistakes count more.

  The notebook block (cellContext.js) still comes last. parseQuote reads it back to show the
  question with its quote, also in a reopened chat. The heading is always English, like
  the notebook block, so old and new chats read back the same in every language.
*/
export const MAX_QUOTE_LENGTH = 1200;
const QUOTE_HEADING = "\n\nAbout this part of your earlier answer:\n";

/*
  Cleans a selection for quoting: spaces at the ends removed, runs of blank lines collapsed
  to one, cut at MAX_QUOTE_LENGTH with "…". Null when nothing is left.
*/
export function cleanQuote(text) {
  if (typeof text !== "string") return null;
  const cleaned = text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!cleaned) return null;
  return cleaned.length > MAX_QUOTE_LENGTH ? `${cleaned.slice(0, MAX_QUOTE_LENGTH - 1).trimEnd()}…` : cleaned;
}

export function withQuote(text, quote) {
  if (!quote) return text;
  const lines = quote.split("\n").map((line) => (line ? `> ${line}` : ">"));
  return `${text}${QUOTE_HEADING}${lines.join("\n")}`;
}

/* The reverse of withQuote: { text, quote } (quote null when the question has none). */
export function parseQuote(content = "") {
  const at = content.indexOf(QUOTE_HEADING);
  if (at === -1) return { text: content, quote: null };
  const lines = content.slice(at + QUOTE_HEADING.length).split("\n");
  if (!lines.every((line) => line === ">" || line.startsWith("> "))) return { text: content, quote: null };
  return { text: content.slice(0, at), quote: lines.map((line) => line.slice(2)).join("\n") };
}

/*
  The text of what is selected in an answer, for quoting: the code blocks' buttons (Copy,
  Open in notebook) are left out, and a formula is its TeX source ($…$, from its data-tex)
  instead of the rendered symbols written twice (KaTeX keeps a hidden copy for screen
  readers).
*/
export function selectionText(range) {
  const fragment = range.cloneContents();
  for (const button of fragment.querySelectorAll("button")) button.remove();
  for (const formula of fragment.querySelectorAll(".katex")) {
    // data-tex: written by markdown.js (the annotation itself is removed by the sanitizer).
    const tex = formula.dataset.tex ?? formula.querySelector('annotation[encoding="application/x-tex"]')?.textContent;
    const display = formula.parentElement?.classList?.contains("katex-display");
    if (tex) formula.replaceWith(display ? `$$${tex}$$` : `$${tex}$`);
  }
  // A formula cut in the middle leaves its rendered parts: the hidden copy is dropped.
  for (const hidden of fragment.querySelectorAll(".katex-mathml")) hidden.remove();
  // Blocks (paragraphs, list items, code) end with a line break, as in the answer.
  const container = document.createElement("div");
  container.append(fragment);
  for (const block of container.querySelectorAll("p, li, pre, h1, h2, h3, h4, h5, h6, tr, blockquote")) block.append("\n");
  return container.textContent;
}
