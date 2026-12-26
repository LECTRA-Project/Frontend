/*
  The lecture a student last opened in the viewer, and the chat it was open in, for
  "Continue where you left off" on a new chat (ContinueSection.jsx). The backend doesn't
  record this, so it is kept in this browser, per user: lectra:last-material:v1:<user>.
  Storage errors (private mode, full or blocked storage) are ignored.
*/
const keyFor = (userKey) => `lectra:last-material:v1:${userKey}`;

export function rememberLastMaterial(userKey, { lectureId, chatId, title }) {
  if (!lectureId || !chatId) return;
  try {
    localStorage.setItem(keyFor(userKey), JSON.stringify({ lectureId, chatId, title: title ?? "" }));
  } catch {
    // Not saved: the card just doesn't show next time.
  }
}

/* { lectureId, chatId, title } or null. */
export function readLastMaterial(userKey) {
  try {
    const value = JSON.parse(localStorage.getItem(keyFor(userKey)) ?? "null");
    return value?.lectureId && value?.chatId ? value : null;
  } catch {
    return null;
  }
}
