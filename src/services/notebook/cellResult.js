/*
  What running a notebook cell showed, as plain text: it goes to the chat with the cell's code,
  so the assistant sees the error instead of guessing it from the code.
*/

// A longer result is shortened: an error keeps its end (the message), an output its beginning.
export const MAX_RESULT_CHARS = 700;
const NO_OUTPUT = "(no error, no output)";

// Tracebacks from real Jupyter kernels contain ANSI colour codes.
// eslint-disable-next-line no-control-regex
const ANSI_PATTERN = /\u001b\[[0-9;]*[A-Za-z]/g;
export const stripAnsi = (text) => text.replace(ANSI_PATTERN, "");

function errorText(output) {
  const summary = output.evalue ? `${output.ename}: ${output.evalue}` : output.ename;
  const traceback = stripAnsi(output.traceback.join("\n")).trim();
  return traceback.includes(summary) ? traceback : [traceback, summary].filter(Boolean).join("\n");
}

function outputText(output) {
  if (output.output_type === "stream") return stripAnsi(output.text);
  if (output.output_type === "error") return errorText(output);
  const data = output.data ?? {};
  if (Object.keys(data).some((type) => type.startsWith("image/"))) return "[image]";
  return typeof data["text/plain"] === "string" ? stripAnsi(data["text/plain"]) : "";
}

/* The result cut to `max` characters, on whole lines where that is possible. */
export function shortenResult(result, max = MAX_RESULT_CHARS) {
  if (!result || result.text.length <= max) return result;
  let text;
  if (result.kind === "error") {
    text = result.text.slice(-(max - 2));
    const line = text.indexOf("\n");
    if (line >= 0) text = text.slice(line + 1);
    text = `…\n${text}`;
  } else {
    text = result.text.slice(0, max - 2);
    const line = text.lastIndexOf("\n");
    text = `${line > 0 ? text.slice(0, line) : text}\n…`;
  }
  return { ...result, text };
}

/*
  { kind: "error" | "output", text } of a code cell's last run, or null when there is none to
  show: never run, still running, or its code was changed since (see "ranSource" in
  notebookReducer.js), so the result doesn't belong to the code any more.
*/
export function cellResult(cell, { running = false } = {}) {
  if (cell.cell_type !== "code" || running) return null;
  if (cell.ranSource !== undefined && cell.ranSource !== cell.source) return null;
  const outputs = cell.outputs ?? [];
  if (outputs.length === 0) return cell.execution_count == null ? null : { kind: "output", text: NO_OUTPUT };
  const kind = outputs.some((output) => output.output_type === "error") ? "error" : "output";
  const text = outputs.map((output) => outputText(output).trim()).filter(Boolean).join("\n");
  return shortenResult({ kind, text: text || NO_OUTPUT });
}
