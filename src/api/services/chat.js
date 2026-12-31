import { ApiError } from "../client.js";
import { t } from "../../i18n/i18n.js";
import { del, get, patch, post, put } from "../http.js";

/*
  LECTURE CHAT SERVICE — the Lecture Chat APIs (saved chat sessions).

    POST   /student_profile/chat/sessions                        createChatSession
    GET    /student_profile/chat/sessions                        listChatSessions / listAllChatSessions
    GET    /student_profile/chat/sessions/{id}                   getChatSession
    PATCH  /student_profile/chat/sessions/{id}                   renameChatSession
    DELETE /student_profile/chat/sessions/{id}                   deleteChatSession
    PUT    /student_profile/chat/sessions/{id}/project           moveChatToProject
    DELETE /student_profile/chat/sessions/{id}/project           removeChatFromProject
    POST   /student_profile/chat/sessions/{id}/lectures          attachChatLecture
    DELETE /student_profile/chat/sessions/{id}/lectures/{lid}    detachChatLecture
    POST   /student_profile/chat/sessions/{id}/messages          sendChatMessage
    GET    /student_profile/chat/sessions/{id}/messages          listChatMessages / listAllChatMessages

  Every chat owns its materials: any number of lectures (none for a new chat), and the
  answers come from all of them. Its title is "New chat" until the first question, which
  the backend then turns into the title.

  Shapes (data of the { status, message, data } envelope):
    session  { id, title, lectures: [lecture], lecture: lectures[0] | null,
               project: { id, name } | null, created_at, updated_at }
             each lecture as GET /student_profile/lectures/{id} returns it. A chat in a project
             (see projects.js) answers from the project's materials: its `lectures` are the
             project's, and adding or removing one changes the project.
    message  { id, session_id, role: "user" | "assistant", content, created_at,
               sources: [{ lecture_id, lecture_title, page_number,
                           source_type: "page" | "slide" | "cell", location: "Page 3" }] | null,
               suggestion: string | null, review_suggestion: string | null, asks_choice: boolean }
             An answer with no sources is general knowledge, not from the materials, unless
             it has asks_choice (it asks which next step the student wants).
             suggestion: on answers from the materials, one short offer of the next step
             ("Shall I explain the next section, … (page 4)?"); a "yes" answers it.
             review_suggestion: with weak topics (an exam answer went wrong) the answer offers
             two next steps instead, written as the messages to send: review_suggestion
             ("Review: Gini index, which went wrong in your exam (page 4)") and suggestion
             ("Continue with: … (page 18)"). An unclear "yes" gets a question back
             (asks_choice: true) that keeps both.
*/
const BASE = "/student_profile/chat/sessions";

// Questions longer than this are rejected by the backend (422).
export const MAX_MESSAGE_LENGTH = 2000;
/*
  How long to wait for an answer. The backend tries up to 5 LLM providers in turn
  (LLM_PROVIDERS), each with a 30 s timeout and one retry on invalid JSON — up to about
  5 minutes when the first providers are slow or failing. Giving up earlier shows
  "timed out" although the backend goes on and saves the answer.
*/
export const ANSWER_TIMEOUT_MS = 330000;
// Creating a session is a quick write, but a sleeping Render instance takes ~1 min to wake.
const CREATE_TIMEOUT_MS = 60000;
const MAX_PAGE_SIZE = 100;

function unwrap(response, fallback) {
  if (response?.status !== true) {
    throw new ApiError({ message: response?.message || fallback, data: response });
  }
  return response.data;
}

/* A new chat with the given lectures (none is fine: it then answers from general knowledge). */
export async function createChatSession({ lectureIds = [], title, signal } = {}) {
  const body = { lecture_ids: lectureIds };
  if (title) body.title = title;
  return unwrap(await post(BASE, body, { timeout: CREATE_TIMEOUT_MS, signal }), t("Unable to start a chat."));
}

/* Adds one of the student's lectures to a chat; returns the updated session. */
export async function attachChatLecture(id, lectureId) {
  return unwrap(await post(`${BASE}/${id}/lectures`, { lecture_id: lectureId }), t("Unable to add the material to this chat."));
}

/* Removes a lecture from a chat (the lecture itself is kept); returns the updated session. */
export async function detachChatLecture(id, lectureId) {
  return unwrap(await del(`${BASE}/${id}/lectures/${lectureId}`), t("Unable to remove the material from this chat."));
}

/* One page, most recently active first: { sessions, page, page_size, total, total_pages }. */
export async function listChatSessions({ page = 1, pageSize = 20, signal } = {}) {
  const response = await get(BASE, { params: { page, page_size: pageSize }, signal });
  return unwrap(response, t("Unable to load your chats."));
}

export async function listAllChatSessions({ signal } = {}) {
  const first = await listChatSessions({ page: 1, pageSize: MAX_PAGE_SIZE, signal });
  const sessions = [...first.sessions];
  for (let page = 2; page <= first.total_pages; page += 1) {
    sessions.push(...(await listChatSessions({ page, pageSize: MAX_PAGE_SIZE, signal })).sessions);
  }
  return sessions;
}

export async function getChatSession(id, { signal } = {}) {
  return unwrap(await get(`${BASE}/${id}`, { signal }), t("Unable to load the chat."));
}

export async function renameChatSession(id, title) {
  return unwrap(await patch(`${BASE}/${id}`, { title }), t("Unable to rename the chat."));
}

export async function deleteChatSession(id) {
  return unwrap(await del(`${BASE}/${id}`), t("Unable to delete the chat."));
}

/*
  Asks a question. Returns { question, answer, session } (both messages are saved).
  `model` is an id from GET /users/me/models; without it (or "lectra") Lectra answers.
  A student's own model has no fallback: when it fails, the error says why.
  `lectureId`: the material open beside the chat (it must be one of the chat's, else 404), so
  the backend knows which one the student is looking at (FE-25).
*/
export async function sendChatMessage(id, content, { signal, model, examId, taskId, lectureId } = {}) {
  const body = { content };
  if (model && model !== "lectra") body.model = model;
  if (lectureId) body.lecture_id = lectureId;
  // A question about an answer of a submitted exam: the backend then knows the question,
  // the student's answer and the grading. Both or neither.
  if (examId && taskId) {
    body.exam_id = examId;
    body.task_id = taskId;
  }
  const response = await post(`${BASE}/${id}/messages`, body, { timeout: ANSWER_TIMEOUT_MS, signal });
  return unwrap(response, t("Unable to get an answer."));
}

/*
  Moves a chat into a project: it then answers from the project's materials. With
  addMaterials (default), the chat's own materials the project doesn't have are added to the
  project. Returns the updated session.
*/
export async function moveChatToProject(id, projectId, { addMaterials = true } = {}) {
  const response = await put(`${BASE}/${id}/project`, { project_id: projectId, add_materials: addMaterials });
  return unwrap(response, t("Unable to move the chat to the project."));
}

/* Takes a chat out of its project; it keeps a copy of the project's materials. Returns the session. */
export async function removeChatFromProject(id) {
  return unwrap(await del(`${BASE}/${id}/project`), t("Unable to remove the chat from the project."));
}

/* One page, oldest first: { messages, page, page_size, total, total_pages }. */
export async function listChatMessages(id, { page = 1, pageSize = 50, signal } = {}) {
  const response = await get(`${BASE}/${id}/messages`, { params: { page, page_size: pageSize }, signal });
  return unwrap(response, t("Unable to load the messages."));
}

export async function listAllChatMessages(id, { signal } = {}) {
  const first = await listChatMessages(id, { page: 1, pageSize: MAX_PAGE_SIZE, signal });
  const messages = [...first.messages];
  for (let page = 2; page <= first.total_pages; page += 1) {
    messages.push(...(await listChatMessages(id, { page, pageSize: MAX_PAGE_SIZE, signal })).messages);
  }
  return messages;
}

/*
  Does this backend have the Lecture Chat API? A read-only request: 200 → yes; 404/405 → no.
  Any other failure (network blip, a server still waking up, 500) says nothing about chat, so
  it is asked again after a pause (1 s, growing to 15 s) until there is an answer or `signal`
  aborts. One failed request used to turn chat off until a reload (FE-38).
*/
const DETECT_RETRY_MS = [1000, 2000, 4000, 8000, 15000];

export async function detectChat({ signal, retryMs = DETECT_RETRY_MS } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await listChatSessions({ page: 1, pageSize: 1, signal });
      return true;
    } catch (err) {
      if (err?.name === "CanceledError" || signal?.aborted) throw err;
      if (err?.status === 404 || err?.status === 405) return false;
    }
    await pause(retryMs[Math.min(attempt, retryMs.length - 1)], signal);
  }
}

/* Waits `ms`, or rejects with a CanceledError when `signal` aborts first. */
function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const canceled = () => {
      clearTimeout(timer);
      reject(Object.assign(new Error("canceled"), { name: "CanceledError" }));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", canceled);
      resolve();
    }, ms);
    if (signal?.aborted) canceled();
    else signal?.addEventListener("abort", canceled, { once: true });
  });
}
