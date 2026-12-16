import { t } from "../../i18n/i18n.js";
import { notebookToIpynb, parseIpynb } from "./ipynb.js";

/*
  Browser-only notebook storage (localStorage).

  The notebook is kept per signed-in user in THIS browser only. It is not sent to
  the LECTRA server, so it is not available on other devices and is lost if the
  browser's site data is cleared. Downloading the .ipynb is the way to keep a copy.

  Stored value: { savedAt: ISO string, title, notebook: nbformat 4 JSON, ranSources? }
  ranSources: { cellId: code } for code cells changed since their last run — the code their
  outputs came from (cell.ranSource, see cellResult.js). Kept apart from the notebook, so it
  never ends up in a downloaded .ipynb, and so old outputs aren't taken for the new code's
  after a reload.
*/
const KEY_PREFIX = "lectra:notebook:v1:";

function storageKey(userKey) {
  return `${KEY_PREFIX}${userKey}`;
}

/* The saved notebook, or null if there is none. Throws if the saved data cannot be read. */
export function loadNotebook(userKey) {
  const raw = localStorage.getItem(storageKey(userKey));
  if (raw === null) return null;

  const saved = JSON.parse(raw);
  const notebook = parseIpynb(JSON.stringify(saved.notebook), { title: saved.title });
  const ranSources = saved.ranSources && typeof saved.ranSources === "object" ? saved.ranSources : {};
  for (const cell of notebook.cells) {
    if (typeof ranSources[cell.id] === "string") cell.ranSource = ranSources[cell.id];
  }
  return { notebook, savedAt: saved.savedAt ?? null };
}

/* Saves the notebook and returns the save time. Throws an Error with a readable message on failure. */
export function saveNotebook(userKey, notebook) {
  const savedAt = new Date().toISOString();
  const changed = notebook.cells.filter((cell) => typeof cell.ranSource === "string" && cell.ranSource !== cell.source);
  const ranSources = changed.length ? Object.fromEntries(changed.map((cell) => [cell.id, cell.ranSource])) : undefined;
  const value = JSON.stringify({ savedAt, title: notebook.title, notebook: notebookToIpynb(notebook), ranSources });
  try {
    localStorage.setItem(storageKey(userKey), value);
  } catch (error) {
    const full = error?.name === "QuotaExceededError" || error?.code === 22;
    throw new Error(
      full
        ? t(
            "Browser storage is full (large outputs such as images take a lot of space). Clear some outputs or download the notebook as .ipynb."
          )
        : t("The browser refused to save the notebook ({error}).", { error: error?.message ?? error }),
      { cause: error }
    );
  }
  return savedAt;
}

/*
  The lecture the notebook was loaded from (a notebook material opened from a chat), or
  null for the student's own notebook (new, or a file they opened). Kept apart from the
  notebook, so it never ends up in a downloaded .ipynb. WorkspaceLayout uses it to close
  the notebook when another chat doesn't have that material.
*/
const SOURCE_PREFIX = "lectra:notebook-source:v1:";

export function loadNotebookSource(userKey) {
  try {
    const value = localStorage.getItem(`${SOURCE_PREFIX}${userKey}`);
    return value || null;
  } catch {
    return null;
  }
}

export function saveNotebookSource(userKey, lectureId) {
  try {
    if (lectureId) localStorage.setItem(`${SOURCE_PREFIX}${userKey}`, String(lectureId));
    else localStorage.removeItem(`${SOURCE_PREFIX}${userKey}`);
  } catch {
    // Only the closing on a chat switch depends on it; the notebook itself is saved apart.
  }
}
