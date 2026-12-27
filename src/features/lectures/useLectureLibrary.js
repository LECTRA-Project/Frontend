import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  deleteLecture,
  listAllLectures,
  renameLecture,
  reprocessLecture,
  uploadLecture,
} from "../../api/services/lectures.js";
import { detectChat } from "../../api/services/chat.js";
import { isInProgress, titleFromFileName } from "./materialTypes.js";

const POLL_INTERVAL_MS = 3000;

/*
  The signed-in student's lecture library, loaded from the backend.

  - Loads all lectures on mount.
  - While any lecture is still processing, polls every 3 s so statuses move from
    Processing to Completed / Failed without a reload.
  - `uploads` are files currently being sent (with progress %); they become real
    lectures once the backend answers.
*/
export function useLectureLibrary({ pollInterval = POLL_INTERVAL_MS } = {}) {
  const [lectures, setLectures] = useState([]);
  const [uploads, setUploads] = useState([]); // { id, name, chatId, progress, error }
  const [loading, setLoading] = useState(true);
  // Whether the backend has the Lecture Chat API (saved chat sessions), once known.
  const [chatFeature, setChatFeature] = useState(null);
  const [error, setError] = useState(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const refresh = useCallback(async ({ signal } = {}) => {
    try {
      const list = await listAllLectures({ signal });
      if (!mounted.current) return list;
      setLectures(list);
      setError(null);
      return list;
    } catch (err) {
      if (signal?.aborted || err?.name === "CanceledError") return null;
      if (mounted.current) setError(err);
      return null;
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, []);

  // Initial load (state is only set once the request settles, like useApi).
  useEffect(() => {
    const controller = new AbortController();
    detectChat({ signal: controller.signal }).then(setChatFeature, () => {});
    listAllLectures({ signal: controller.signal }).then(
      (list) => {
        setLectures(list);
        setLoading(false);
      },
      (err) => {
        if (controller.signal.aborted) return;
        setError(err);
        setLoading(false);
      }
    );
    return () => controller.abort();
  }, []);

  /*
    { ai, chat } once known: whether the backend has AI processing (and the one-shot
    assistant), and whether it has the Lecture Chat API. A backend without AI processing
    sends its lectures without the processing fields, so the list already says which one
    this is. (This used to be a request for a lecture id that can't exist, which logged a
    404 on every page load.) With no lectures yet nothing depends on it: assume AI until
    a lecture says otherwise.
  */
  const features = useMemo(() => {
    if (chatFeature === null || loading) return null;
    const ai = lectures.length === 0 || lectures.some((lecture) => "processing_status" in lecture);
    return { ai, chat: chatFeature };
  }, [chatFeature, loading, lectures]);

  const anyProcessing = lectures.some(isInProgress);
  useEffect(() => {
    if (!anyProcessing) return undefined;
    const timer = setInterval(() => refresh(), pollInterval);
    return () => clearInterval(timer);
  }, [anyProcessing, pollInterval, refresh]);

  const replaceLecture = useCallback((updated) => {
    setLectures((list) => list.map((item) => (item.id === updated.id ? updated : item)));
  }, []);

  /* Changes some fields of one lecture in place, e.g. { completion_percent } after reading. */
  const patchLecture = useCallback((id, fields) => {
    setLectures((list) => list.map((item) => (item.id === id ? { ...item, ...fields } : item)));
  }, []);

  /*
    Upload files one after another; returns the created lectures. `chatId` tags the
    uploads with the chat they are for (null: a new chat; undefined: the library only);
    `projectId` with the project they are for.
  */
  const upload = useCallback(async (files, { chatId, projectId } = {}) => {
    const pending = files.map((file) => ({ id: crypto.randomUUID(), name: file.name, file, chatId, projectId, progress: 0, error: null }));
    setUploads((list) => [...list, ...pending]);
    const created = [];
    for (const item of pending) {
      try {
        const lecture = await uploadLecture({
          file: item.file,
          title: titleFromFileName(item.name),
          onProgress: (progress) =>
            setUploads((list) => list.map((u) => (u.id === item.id ? { ...u, progress } : u))),
        });
        created.push(lecture);
        setLectures((list) => [lecture, ...list.filter((l) => l.id !== lecture.id)]);
        setUploads((list) => list.filter((u) => u.id !== item.id));
      } catch (err) {
        setUploads((list) => list.map((u) => (u.id === item.id ? { ...u, error: err.message } : u)));
      }
    }
    return created;
  }, []);

  const dismissUpload = useCallback((id) => setUploads((list) => list.filter((u) => u.id !== id)), []);

  const rename = useCallback(
    async (id, title) => {
      const updated = await renameLecture(id, title);
      replaceLecture(updated);
      return updated;
    },
    [replaceLecture]
  );

  const remove = useCallback(async (id) => {
    await deleteLecture(id);
    setLectures((list) => list.filter((item) => item.id !== id));
  }, []);

  const retry = useCallback(
    async (id) => {
      const updated = await reprocessLecture(id);
      replaceLecture(updated);
      return updated;
    },
    [replaceLecture]
  );

  return { lectures, uploads, loading, error, features, refresh, upload, dismissUpload, rename, remove, retry, patchLecture };
}
