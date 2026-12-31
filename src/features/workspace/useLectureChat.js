import { useCallback, useEffect, useRef, useState } from "react";

import {
  attachChatLecture,
  createChatSession,
  deleteChatSession,
  detachChatLecture,
  getChatSession,
  listAllChatMessages,
  listChatMessages,
  listChatSessions,
  moveChatToProject,
  removeChatFromProject,
  renameChatSession,
  sendChatMessage,
} from "../../api/services/chat.js";
import { createProjectChat } from "../../api/services/projects.js";
import { t } from "../../i18n/i18n.js";

// Chats in the menu are loaded this many at a time (more as the list is scrolled).
export const SESSIONS_PAGE_SIZE = 50;
// A chat shows its latest messages, this many at a time (older ones as it is scrolled up).
export const MESSAGES_PAGE_SIZE = 100;

/*
  Saved chats (the Lecture Chat API) for the chat-first workspace. Every chat owns its
  materials (session.lectures) and answers from all of them.

  - Loads the student's chat sessions once `enabled` (most recently active first),
    SESSIONS_PAGE_SIZE at a time: loadMoreSessions() adds the next page (the menu calls it
    when scrolled to the end); ensureSession(id) fetches one chat not loaded yet (a link).
  - openSession(id) loads that chat's latest MESSAGES_PAGE_SIZE messages (or a little more,
    so a short last page isn't all that shows); loadOlderMessages() adds the page before
    them (the chat calls it when scrolled to the top). startNewChat() shows an empty new chat.
    A new chat has no session until it needs one: the first question or the first
    material creates it.
  - attachLectures(sessionId | null, ids) adds materials to a chat (null: the new chat,
    which is created with them); detachLecture removes one from a chat.
  - updateLecture / forgetLecture keep the chats' materials in step after a lecture is
    renamed or deleted from the library.
  - createChat(ids, title) creates a chat with those materials (none is fine) without
    opening it; askIn(id, payload) opens a chat (loading its messages) and sends there.
  - Projects: a chat in a project (session.project) has the project's materials; a change of
    them in one chat shows in all the project's chats. createInProject(projectId) creates a
    chat in a project (not opened); moveToProject / removeFromProject move a chat in and out;
    updateProject / forgetProject follow a renamed, changed or deleted project.
  - send() shows the question at once, then replaces it with the saved question and the
    answer. The backend saves nothing when answering fails, so a failed question stays
    visible with the error and can simply be asked again (retry(): "Try again" on the error).

  Messages in state: { id, role: "user" | "assistant" | "system", content, sources, extras }
  (extras: what the student added — notebook cell labels, shown under the question).
*/

/*
  After a timed-out question: the session's saved messages if they end with the answer to
  `question` (the saved question may carry an appended notebook block), else null.
*/
async function findSavedAnswer(sessionId, question) {
  try {
    const list = await listAllChatMessages(sessionId);
    const [asked, answer] = list.slice(-2);
    return asked?.role === "user" && asked.content.startsWith(question) && answer?.role === "assistant" ? list : null;
  } catch {
    return null;
  }
}

const NEW = "new-chat";

export function useLectureChat({ enabled }) {
  const [sessions, setSessions] = useState([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState(null);
  const [sessionsPage, setSessionsPage] = useState({ page: 0, totalPages: 0, loadingMore: false });
  // Messages: the oldest page shown so far (0 when all are shown).
  const [olderPage, setOlderPage] = useState(0);
  const [olderLoading, setOlderLoading] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  // Chats waiting for an answer (session ids; NEW for a new chat not created yet).
  const [pending, setPending] = useState(() => new Set());
  const messagesRequest = useRef(null);
  // The chat on screen, readable after an await (a send can finish after the student switched chats).
  const activeRef = useRef(null);
  // The chats loaded, readable in callbacks without depending on them.
  const sessionsRef = useRef(sessions);
  useEffect(() => {
    sessionsRef.current = sessions;
  }, [sessions]);

  const select = useCallback((id) => {
    activeRef.current = id;
    setActiveId(id);
  }, []);

  const loadSessions = useCallback(async ({ signal } = {}) => {
    setSessionsLoading(true);
    try {
      const first = await listChatSessions({ page: 1, pageSize: SESSIONS_PAGE_SIZE, signal });
      setSessions(first.sessions);
      setSessionsPage({ page: 1, totalPages: first.total_pages, loadingMore: false });
      setSessionsError(null);
    } catch (err) {
      if (signal?.aborted || err?.name === "CanceledError") return;
      setSessionsError(err.message || t("Your chats could not be loaded."));
    } finally {
      if (!signal?.aborted) setSessionsLoading(false);
    }
  }, []);

  // Initial load (`sessionsLoading` already starts true, so state is only set once it settles).
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    listChatSessions({ page: 1, pageSize: SESSIONS_PAGE_SIZE, signal: controller.signal }).then(
      (first) => {
        setSessions(first.sessions);
        setSessionsPage({ page: 1, totalPages: first.total_pages, loadingMore: false });
        setSessionsLoading(false);
      },
      (err) => {
        if (controller.signal.aborted) return;
        setSessionsError(err.message || t("Your chats could not be loaded."));
        setSessionsLoading(false);
      }
    );
    return () => controller.abort();
  }, [enabled]);

  useEffect(() => () => messagesRequest.current?.abort(), []);

  const moreSessions = sessionsPage.page < sessionsPage.totalPages;
  const loadingMoreRef = useRef(false);

  /* The next page of chats, added below those shown (chats already listed are skipped). */
  const loadMoreSessions = useCallback(async () => {
    if (loadingMoreRef.current || sessionsPage.page >= sessionsPage.totalPages) return;
    loadingMoreRef.current = true;
    setSessionsPage((current) => ({ ...current, loadingMore: true }));
    try {
      const next = await listChatSessions({ page: sessionsPage.page + 1, pageSize: SESSIONS_PAGE_SIZE });
      setSessions((list) => [...list, ...next.sessions.filter((item) => !list.some((shown) => shown.id === item.id))]);
      setSessionsPage({ page: next.page, totalPages: next.total_pages, loadingMore: false });
    } catch {
      setSessionsPage((current) => ({ ...current, loadingMore: false })); // scrolling again retries
    } finally {
      loadingMoreRef.current = false;
    }
  }, [sessionsPage.page, sessionsPage.totalPages]);

  /*
    A chat that may not be loaded yet (older than the pages shown, e.g. opened from a link):
    fetched and added at the end of the list. Resolves the session, or null if it is not one
    of the student's chats (404, 403, or 422 for an address that isn't an id). Any other
    failure (no connection, a server error) rejects, so the link isn't called unknown.
  */
  const ensureSession = useCallback(
    async (id) => {
      const shown = sessions.find((item) => item.id === id);
      if (shown) return shown;
      try {
        const session = await getChatSession(id);
        setSessions((list) => (list.some((item) => item.id === id) ? list : [...list, session]));
        return session;
      } catch (err) {
        if ([403, 404, 422].includes(err?.status)) return null;
        throw err;
      }
    },
    [sessions]
  );

  const putSession = useCallback((session, { toTop = false } = {}) => {
    setSessions((list) => {
      // The chats of a project share its materials: a change in one shows in all of them.
      const shared = (item) =>
        session.project && item.project?.id === session.project.id
          ? { ...item, project: session.project, lectures: session.lectures, lecture: session.lecture }
          : item;
      const others = list.filter((item) => item.id !== session.id).map(shared);
      if (toTop) return [session, ...others];
      const index = list.findIndex((item) => item.id === session.id);
      if (index === -1) return [session, ...others];
      const next = list.map(shared);
      next[index] = session;
      return next;
    });
  }, []);

  const openSession = useCallback(
    async (id) => {
      messagesRequest.current?.abort();
      const controller = new AbortController();
      messagesRequest.current = controller;
      select(id);
      setMessages([]);
      setOlderPage(0);
      setMessagesLoading(true);
      try {
        // Pages are counted from the oldest message: page 1 tells how many there are, then the
        // last page (and the one before it when the last is short) are the latest messages.
        const signal = controller.signal;
        const first = await listChatMessages(id, { page: 1, pageSize: MESSAGES_PAGE_SIZE, signal });
        let list = first.messages;
        let older = 0;
        if (first.total_pages > 1) {
          const last = await listChatMessages(id, { page: first.total_pages, pageSize: MESSAGES_PAGE_SIZE, signal });
          list = last.messages;
          older = first.total_pages - 1;
          if (list.length < MESSAGES_PAGE_SIZE && older >= 1) {
            const before = older === 1 ? first : await listChatMessages(id, { page: older, pageSize: MESSAGES_PAGE_SIZE, signal });
            list = [...before.messages, ...list];
            older -= 1;
          }
        }
        if (controller.signal.aborted) return;
        // The list was emptied when loading started: what is in it now was asked or answered
        // meanwhile. It stays (after the loaded messages) unless the load already has it (FE-26).
        const loaded = list.map((message) => ({ ...message, extras: [] }));
        const loadedIds = new Set(loaded.map((message) => message.id));
        setMessages((current) => [...loaded, ...current.filter((message) => !loadedIds.has(message.id))]);
        setOlderPage(older);
      } catch (err) {
        if (controller.signal.aborted || err?.name === "CanceledError") return;
        setMessages([{ id: crypto.randomUUID(), role: "system", content: err.message || t("This chat could not be loaded.") }]);
      } finally {
        if (!controller.signal.aborted) setMessagesLoading(false);
      }
    },
    [select]
  );

  /* The page of messages before those shown, added above them. */
  const olderRef = useRef(false);
  const loadOlderMessages = useCallback(async () => {
    const sessionId = activeRef.current;
    if (olderRef.current || olderPage < 1 || !sessionId) return;
    olderRef.current = true;
    setOlderLoading(true);
    try {
      const page = await listChatMessages(sessionId, { page: olderPage, pageSize: MESSAGES_PAGE_SIZE });
      if (activeRef.current !== sessionId) return; // the student opened another chat meanwhile
      setMessages((list) => [
        ...page.messages.filter((message) => !list.some((shown) => shown.id === message.id)).map((message) => ({ ...message, extras: [] })),
        ...list,
      ]);
      setOlderPage(olderPage - 1);
    } catch {
      // Scrolling up again retries.
    } finally {
      olderRef.current = false;
      setOlderLoading(false);
    }
  }, [olderPage]);

  const startNewChat = useCallback(() => {
    messagesRequest.current?.abort();
    select(null);
    setOlderPage(0);
    setMessages([]);
    setMessagesLoading(false);
  }, [select]);

  /* Adds lectures to a chat; `sessionId` null creates the new chat with them. Returns the session. */
  const attachLectures = useCallback(
    async (sessionId, lectureIds) => {
      if (lectureIds.length === 0) return null;
      if (!sessionId) {
        const created = await createChatSession({ lectureIds });
        putSession(created, { toTop: true });
        // Still on the new chat: it now is this session.
        if (activeRef.current === null) select(created.id);
        return created;
      }
      let session = null;
      for (const lectureId of lectureIds) {
        session = await attachChatLecture(sessionId, lectureId);
        putSession(session);
      }
      return session;
    },
    [putSession, select]
  );

  const detachLecture = useCallback(
    async (sessionId, lectureId) => {
      const session = await detachChatLecture(sessionId, lectureId);
      putSession(session);
      return session;
    },
    [putSession]
  );

  /*
    Asks `content` in the open chat (a new chat is created first). `question` is what the
    student typed (shown in the list); `content` is what is sent (it may carry notebook
    context). `model` is the chosen model's id (none: Lectra). `exam` ({ examId, taskId }) marks
    a question about an exam answer. Resolves true once answered, false on failure (the error
    is shown in the chat).
  */
  const send = useCallback(
    async ({ question, content, extras = [], model, exam, lectureId }) => {
      const pendingId = crypto.randomUUID();
      let sessionId = activeRef.current;
      let key = sessionId ?? NEW;
      const mark = (from, to) =>
        setPending((current) => {
          const next = new Set(current);
          next.delete(from);
          if (to) next.add(to);
          return next;
        });
      setMessages((list) => [...list, { id: pendingId, role: "user", content: question, extras, pending: true }]);
      mark(null, key);
      try {
        if (!sessionId) {
          const created = await createChatSession({ lectureIds: [] });
          sessionId = created.id;
          putSession(created, { toTop: true });
          mark(key, sessionId);
          key = sessionId;
          if (activeRef.current === null) select(created.id);
        }
        const result = await sendChatMessage(sessionId, content, { model, lectureId, ...exam });
        putSession(result.session, { toTop: true });
        if (activeRef.current === sessionId) {
          setMessages((list) => [
            ...list.filter((message) => message.id !== pendingId),
            // Show what the student typed, not the notebook block appended to it.
            { ...result.question, content: question, extras },
            // fresh: just arrived, so the chat types it out (see useTypewriter).
            { ...result.answer, extras: [], fresh: true },
          ]);
        }
        return true;
      } catch (err) {
        // Timed out: the backend keeps going and saves the answer, so look for it.
        if (err?.code === "ECONNABORTED" && sessionId) {
          const saved = await findSavedAnswer(sessionId, question);
          if (saved) {
            if (activeRef.current === sessionId) {
              const asked = saved.at(-2).id;
              setOlderPage(0); // the whole chat was just loaded
              const answered = saved.at(-1).id;
              setMessages(
                saved.map((item) =>
                  item.id === asked ? { ...item, content: question, extras } : { ...item, extras: [], fresh: item.id === answered }
                )
              );
            }
            return true;
          }
        }
        const timedOut = err?.code === "ECONNABORTED" && sessionId;
        const message = timedOut
          ? t("The assistant is taking longer than usual. Your answer may still arrive — open this chat again from Chats in a minute.")
          : err.message || t("The assistant could not answer right now.");
        // Only in the chat the question was asked in (sessionId null: the new chat it was asked
        // in could not be created, so the student is still on that new chat or has left it).
        if (sessionId ? activeRef.current === sessionId : activeRef.current === null) {
          setMessages((list) => [
            ...list.map((item) => (item.id === pendingId ? { ...item, pending: false } : item)),
            // retry: what retry() asks again ("Try again" in the chat). Not after a time-out:
            // that answer may still arrive.
            {
              id: crypto.randomUUID(),
              role: "system",
              content: message,
              retry: timedOut ? undefined : { questionId: pendingId, payload: { question, content, extras, model, exam, lectureId } },
            },
          ]);
        }
        return false;
      } finally {
        mark(key, null);
      }
    },
    [putSession, select]
  );

  /*
    "Try again" on a failed question: the failed question and its error (system message
    `failed`) leave the chat and the same question is asked again (with `model`, when given,
    instead of the one it was asked with). Resolves like send().
  */
  const retry = useCallback(
    (failed, { model } = {}) => {
      if (!failed?.retry) return Promise.resolve(false);
      const { questionId, payload } = failed.retry;
      setMessages((list) => list.filter((item) => item.id !== failed.id && item.id !== questionId));
      return send(model === undefined ? payload : { ...payload, model });
    },
    [send]
  );

  /* A new chat with these lectures (and a title), listed first but not opened. */
  const createChat = useCallback(
    async (lectureIds, title) => {
      const created = await createChatSession({ lectureIds, title });
      putSession(created, { toTop: true });
      return created;
    },
    [putSession]
  );

  /* A new chat in project `projectId`, listed first but not opened. */
  const createInProject = useCallback(
    async (projectId) => {
      const created = await createProjectChat(projectId);
      putSession(created, { toTop: true });
      return created;
    },
    [putSession]
  );

  /* Moves chat `id` into a project (it then has the project's materials). Returns the session. */
  const moveToProject = useCallback(
    async (id, projectId, { addMaterials = true } = {}) => {
      const session = await moveChatToProject(id, projectId, { addMaterials });
      putSession(session);
      return session;
    },
    [putSession]
  );

  /* Takes chat `id` out of its project (it keeps a copy of the materials). Returns the session. */
  const removeFromProject = useCallback(
    async (id) => {
      const session = await removeChatFromProject(id);
      putSession(session);
      return session;
    },
    [putSession]
  );

  /*
    A project changed (renamed, or its materials changed on the project page): its chats show
    the new name and materials. `project` is the project as the API returns it.
  */
  const updateProject = useCallback((project) => {
    setSessions((list) =>
      list.map((item) => {
        if (item.project?.id !== project.id) return item;
        const next = { ...item, project: { id: project.id, name: project.name } };
        if (project.lectures) Object.assign(next, { lectures: project.lectures, lecture: project.lectures[0] ?? null });
        return next;
      })
    );
  }, []);

  /* A project was deleted with its chats: they leave the list (the open one: a new chat). */
  const forgetProject = useCallback(
    (projectId) => {
      const gone = sessionsRef.current.filter((item) => item.project?.id === projectId).map((item) => item.id);
      setSessions((list) => list.filter((item) => item.project?.id !== projectId));
      if (gone.includes(activeRef.current)) startNewChat();
    },
    [startNewChat]
  );

  /*
    Opens chat `sessionId` (unless it is open already) and asks there, once its messages are
    loaded, so the question isn't replaced by the loaded list. Resolves like send(); false
    without sending if the student opened another chat meanwhile.
  */
  const askIn = useCallback(
    async (sessionId, payload) => {
      if (activeRef.current !== sessionId) await openSession(sessionId);
      if (activeRef.current !== sessionId) return false;
      return send(payload);
    },
    [openSession, send]
  );

  /* A lecture was renamed: show the new title in every chat that has it. */
  const updateLecture = useCallback((lecture) => {
    const swap = (list) => list.map((item) => (item.id === lecture.id ? { ...item, ...lecture } : item));
    setSessions((list) =>
      list.map((session) => {
        if (!session.lectures?.some((item) => item.id === lecture.id)) return session;
        const lectures = swap(session.lectures);
        return { ...session, lectures, lecture: lectures[0] ?? null };
      })
    );
  }, []);

  /* A lecture was deleted from the library: the backend drops it from every chat too. */
  const forgetLecture = useCallback((lectureId) => {
    setSessions((list) =>
      list.map((session) => {
        if (!session.lectures?.some((item) => item.id === lectureId)) return session;
        const lectures = session.lectures.filter((item) => item.id !== lectureId);
        return { ...session, lectures, lecture: lectures[0] ?? null };
      })
    );
  }, []);

  const rename = useCallback(
    async (id, title) => {
      putSession(await renameChatSession(id, title));
    },
    [putSession]
  );

  const remove = useCallback(
    async (id) => {
      await deleteChatSession(id);
      setSessions((list) => list.filter((item) => item.id !== id));
      if (activeRef.current === id) startNewChat();
    },
    [startNewChat]
  );

  const activeSession = sessions.find((item) => item.id === activeId) ?? null;
  // Only the chat on screen shows that it is waiting for an answer.
  const busy = pending.has(activeId ?? NEW);

  return {
    sessions,
    sessionsLoading,
    sessionsError,
    reloadSessions: loadSessions,
    moreSessions,
    loadingMoreSessions: sessionsPage.loadingMore,
    loadMoreSessions,
    ensureSession,
    olderMessages: olderPage >= 1,
    loadingOlderMessages: olderLoading,
    loadOlderMessages,
    activeId,
    activeSession,
    messages,
    messagesLoading,
    busy,
    openSession,
    startNewChat,
    attachLectures,
    detachLecture,
    send,
    retry,
    createChat,
    createInProject,
    moveToProject,
    removeFromProject,
    updateProject,
    forgetProject,
    askIn,
    rename,
    remove,
    updateLecture,
    forgetLecture,
  };
}
