import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { t } from "../../i18n/i18n.js";
import { createNotebook, NotebookFormatError, parseIpynb, titleFromFileName } from "../../services/notebook/ipynb.js";
import { loadNotebook, loadNotebookSource, saveNotebook, saveNotebookSource } from "../../services/notebook/notebookStorage.js";
import { initialNotebookState, notebookReducer } from "./notebookReducer.js";

// Changes are saved to the browser this long after the last edit.
const AUTOSAVE_DELAY_MS = 1000;

/*
  A tiny store around notebookReducer. The run queue reads it synchronously, so a cell
  always runs the code that is in the editor at that moment, even before React re-renders.
*/
function createStore(initialState) {
  let state = initialState;
  const listeners = new Set();
  return {
    getState: () => state,
    dispatch(action) {
      state = notebookReducer(state, action);
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

function restoreNotebook(userKey) {
  try {
    const saved = loadNotebook(userKey);
    if (saved) return { notebook: saved.notebook, savedAt: saved.savedAt, loadError: null };
  } catch (error) {
    return {
      notebook: createNotebook(),
      savedAt: null,
      loadError: t("The notebook saved in this browser could not be restored ({error}). Your next change will replace it.", {
        error: error.message,
      }),
    };
  }
  return { notebook: createNotebook(), savedAt: null, loadError: null };
}

/* Reads a picked .ipynb file. Resolves the notebook or rejects with a readable message. */
async function readNotebookFile(file) {
  let text;
  try {
    text = await file.text();
  } catch (error) {
    throw new Error(t("“{name}” could not be read ({error}).", { name: file.name, error: error.message }), { cause: error });
  }
  try {
    return parseIpynb(text, { title: titleFromFileName(file.name) });
  } catch (error) {
    const reason = error instanceof NotebookFormatError ? error.message : String(error);
    throw new Error(t("“{name}” could not be opened: {reason}", { name: file.name, reason }), { cause: error });
  }
}

/*
  Owns the open notebook: its cells, the run queue, browser saving and file opening.
  Used by WorkspaceLayout so the notebook (and its run queue) survive switching to the
  Exam view and back.

  kernel   a PythonKernel (services/python/pythonKernel.js)
  userKey  identifies the signed-in user, so each user has their own saved notebook

  `source` is the lecture id the notebook was loaded from (openMaterial), or null for the
  student's own notebook (a new one, or a file they picked). It is saved in the browser
  too, and follows the notebook: confirming an open takes the new one's.

  Each notebook material has its own working copy in the browser: leaving it for another
  notebook keeps the edits there, and opening the material again brings them back. So
  going from one material's notebook to another's needs no confirmation; only replacing
  the student's own notebook asks first (it has no other copy).
*/
export function useNotebook(kernel, userKey) {
  const [initial] = useState(() => restoreNotebook(userKey));
  const [store] = useState(() => createStore(initialNotebookState(initial.notebook)));
  const state = useSyncExternalStore(store.subscribe, store.getState);

  const [saveInfo, setSaveInfo] = useState({ savedAt: initial.savedAt, error: null, savedChangeId: 0 });
  const [notice, setNotice] = useState(initial.loadError ? { kind: "error", text: initial.loadError } : null);
  const [lastRunFailed, setLastRunFailed] = useState(false);
  const [pendingOpen, setPendingOpen] = useState(null); // notebook from a file, waiting for confirmation
  const pendingSource = useRef(null); // the lecture pendingOpen comes from (or null)
  const [source, setSource] = useState(() => loadNotebookSource(userKey));
  const sourceRef = useRef(source);

  const queueRef = useRef([]); // ids of cells waiting to run, in order
  const processingRef = useRef(false);
  const savedChangeIdRef = useRef(0);

  const dispatch = store.dispatch;

  /* ---------- Saving (browser storage only) ---------- */

  const save = useCallback(() => {
    const { notebook, changeId } = store.getState();
    try {
      const savedAt = saveNotebook(userKey, notebook);
      savedChangeIdRef.current = changeId;
      setSaveInfo({ savedAt, error: null, savedChangeId: changeId });
      return true;
    } catch (error) {
      setSaveInfo((info) => ({ ...info, error: error.message }));
      return false;
    }
  }, [store, userKey]);

  const isDirty = state.changeId !== saveInfo.savedChangeId;

  useEffect(() => {
    if (!isDirty) return undefined;
    const timer = setTimeout(save, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [isDirty, state.changeId, save]);

  // Don't lose the last second of typing when the page closes or the workspace is left.
  useEffect(() => {
    const saveIfDirty = () => {
      if (store.getState().changeId !== savedChangeIdRef.current) save();
    };
    window.addEventListener("beforeunload", saveIfDirty);
    return () => {
      window.removeEventListener("beforeunload", saveIfDirty);
      saveIfDirty();
    };
  }, [store, save]);

  /* ---------- Running cells ---------- */

  const abortQueue = useCallback(() => {
    const waiting = queueRef.current;
    queueRef.current = [];
    if (waiting.length > 0) dispatch({ type: "unqueue", ids: waiting });
  }, [dispatch]);

  const processQueue = useCallback(async () => {
    if (processingRef.current) return;
    processingRef.current = true;
    try {
      while (queueRef.current.length > 0) {
        const id = queueRef.current.shift();
        const cell = store.getState().notebook.cells.find((item) => item.id === id);
        if (!cell || cell.cell_type !== "code") {
          dispatch({ type: "unqueue", ids: [id] });
          continue;
        }

        dispatch({ type: "start", id });
        if (!cell.source.trim()) {
          // Like Jupyter: running an empty cell just clears it.
          dispatch({ type: "finish", id, executionCount: null });
          continue;
        }

        try {
          const result = await kernel.execute(cell.source, {
            onOutput: (output) => dispatch({ type: "output", id, output }),
          });
          dispatch({ type: "finish", id, executionCount: result.executionCount });
          setLastRunFailed(result.status === "error");
          // Like Jupyter: after an error, the remaining queued cells are not run.
          if (result.status === "error") abortQueue();
        } catch {
          // The kernel was restarted or could not start; the kernel status explains why.
          dispatch({ type: "unqueue", ids: [id] });
          abortQueue();
        }
      }
    } finally {
      processingRef.current = false;
    }
  }, [store, dispatch, kernel, abortQueue]);

  const runCells = useCallback(
    (ids) => {
      const codeIds = ids.filter((id) => {
        const cell = store.getState().notebook.cells.find((item) => item.id === id);
        return cell?.cell_type === "code" && !queueRef.current.includes(id) && !store.getState().runState[id];
      });
      if (codeIds.length === 0) return;
      queueRef.current.push(...codeIds);
      dispatch({ type: "queue", ids: codeIds });
      processQueue();
    },
    [store, dispatch, processQueue]
  );

  const runAll = useCallback(() => {
    runCells(store.getState().notebook.cells.map((cell) => cell.id));
  }, [store, runCells]);

  const restartKernel = useCallback(() => {
    abortQueue();
    setLastRunFailed(false);
    return kernel.restart().catch(() => {}); // a failure shows in the kernel status
  }, [kernel, abortQueue]);

  /* ---------- Opening and replacing notebooks ---------- */

  // The working copy of a notebook material (the notebook as the student left it).
  const copyKey = useCallback((lectureId) => `${userKey}:lecture:${lectureId}`, [userKey]);

  /* Keeps the open notebook as its material's working copy; false if the browser refused. */
  const keepCopy = useCallback(() => {
    if (!sourceRef.current) return false;
    try {
      saveNotebook(copyKey(sourceRef.current), store.getState().notebook);
      return true;
    } catch {
      return false;
    }
  }, [store, copyKey]);

  const replaceNotebook = useCallback(
    (notebook, from = null) => {
      if (sourceRef.current !== from) keepCopy();
      abortQueue();
      dispatch({ type: "replace", notebook });
      setPendingOpen(null);
      sourceRef.current = from;
      setSource(from);
      saveNotebookSource(userKey, from);
      setLastRunFailed(false);
      // A different notebook gets a fresh kernel, as in Jupyter.
      if (kernel.getSnapshot().status !== "stopped") kernel.restart().catch(() => {});
    },
    [dispatch, abortQueue, kernel, userKey, keepCopy]
  );

  /* Reads an .ipynb file; opens it directly into an empty notebook, otherwise asks first. */
  const openFile = useCallback(
    async (file) => {
      setNotice(null);
      try {
        const notebook = await readNotebookFile(file);
        // From a material's notebook (kept as its copy) or an empty one: at once.
        if (keepCopy() || store.getState().notebook.cells.length === 0) replaceNotebook(notebook);
        else {
          pendingSource.current = null;
          setPendingOpen(notebook);
        }
      } catch (error) {
        setNotice({ kind: "error", text: error.message });
      }
    },
    [store, keepCopy, replaceNotebook]
  );

  /*
    Opens a notebook material: its working copy if there is one, else the file from
    `getFile()` (which may reject: the caller shows that). Already open: nothing to do.
    From another material's notebook it switches at once (that one is kept as its copy);
    from the student's own notebook with cells it asks first, as openFile does.
  */
  const openMaterial = useCallback(
    async (lectureId, getFile) => {
      setNotice(null);
      if (sourceRef.current === lectureId) return;
      let notebook = null;
      try {
        notebook = loadNotebook(copyKey(lectureId))?.notebook ?? null;
      } catch {
        notebook = null; // an unreadable copy: the material's file instead
      }
      if (!notebook) {
        const file = await getFile();
        try {
          notebook = await readNotebookFile(file);
        } catch (error) {
          setNotice({ kind: "error", text: error.message });
          return;
        }
      }
      const kept = sourceRef.current ? keepCopy() : false;
      if (kept || store.getState().notebook.cells.length === 0) replaceNotebook(notebook, lectureId);
      else {
        pendingSource.current = lectureId;
        setPendingOpen(notebook);
      }
    },
    [store, copyKey, keepCopy, replaceNotebook]
  );

  const actions = useMemo(
    () => ({
      dispatch,
      getCells: () => store.getState().notebook.cells,
      save,
      runCells,
      runAll,
      interrupt: () => kernel.interrupt(),
      restartKernel,
      openFile,
      openMaterial,
      confirmOpen: () => pendingOpen && replaceNotebook(pendingOpen, pendingSource.current),
      cancelOpen: () => setPendingOpen(null),
      newNotebook: () => replaceNotebook(createNotebook()),
      dismissNotice: () => setNotice(null),
    }),
    [dispatch, store, save, runCells, runAll, kernel, restartKernel, openFile, openMaterial, pendingOpen, replaceNotebook]
  );

  return {
    notebook: state.notebook,
    source,
    runState: state.runState,
    saveInfo: { ...saveInfo, isDirty },
    notice,
    lastRunFailed,
    pendingOpen,
    actions,
  };
}
