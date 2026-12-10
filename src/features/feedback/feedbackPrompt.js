/*
  When the feedback card asks a student how LECTRA is working for them (#112).

  Frontend only: everything is kept in this browser, per account, under
  `lectra_feedback_prompt:<user id>`:
    days    the first ACTIVE_DAYS_NEEDED different local dates the student opened LECTRA
    asked   how many times the card was shown
    last    when it was last shown (ms)
    done    "sent" (feedback sent from the card) or "never" ("Don't ask again"), else null

  Rules:
    - Asked only from the 3rd active day on.
    - Once shown, not again for ASK_AGAIN_AFTER_MS (14 days), and at most MAX_ASKS times.
    - Never again after feedback was sent from the card or after "Don't ask again".
  A browser without storage (private mode, blocked) never shows the card.
*/
export const ACTIVE_DAYS_NEEDED = 3;
export const MAX_ASKS = 3;
export const ASK_AGAIN_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

const PREFIX = "lectra_feedback_prompt:";
const EMPTY = { days: [], asked: 0, last: null, done: null };

const keyOf = (userId) => `${PREFIX}${userId}`;

// The local calendar date, e.g. "2026-11-30" (a day starts at the student's midnight).
export function localDay(now) {
  const date = new Date(now);
  const pad = (value) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function loadPromptState(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(userId)));
    if (!saved || typeof saved !== "object") return { ...EMPTY };
    return {
      days: Array.isArray(saved.days) ? saved.days.filter((day) => typeof day === "string") : [],
      asked: Number.isInteger(saved.asked) && saved.asked > 0 ? saved.asked : 0,
      last: typeof saved.last === "number" ? saved.last : null,
      done: saved.done === "sent" || saved.done === "never" ? saved.done : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

/* Saves the change; false when the browser doesn't keep it (then the card is not shown). */
function update(userId, change) {
  try {
    localStorage.setItem(keyOf(userId), JSON.stringify(change(loadPromptState(userId))));
    return true;
  } catch {
    return false;
  }
}

/* Counts today as an active day (once per day; only the first few days are kept). */
export function recordActiveDay(userId, now = Date.now()) {
  const today = localDay(now);
  return update(userId, (state) =>
    state.days.includes(today) || state.days.length >= ACTIVE_DAYS_NEEDED ? state : { ...state, days: [...state.days, today] }
  );
}

export function shouldAsk(state, now = Date.now()) {
  if (state.done) return false;
  if (state.days.length < ACTIVE_DAYS_NEEDED) return false;
  if (state.asked >= MAX_ASKS) return false;
  return state.last === null || now - state.last >= ASK_AGAIN_AFTER_MS;
}

/* The card was shown: counts as one time asked. */
export function markAsked(userId, now = Date.now()) {
  return update(userId, (state) => ({ ...state, asked: state.asked + 1, last: now }));
}

/* "sent" or "never": the card doesn't ask again. */
export function markDone(userId, done) {
  return update(userId, (state) => ({ ...state, done }));
}
