/*
  A student's study data kept in this browser (localStorage), per user: the notebook and the
  material it came from, unfinished exams, the last material opened and the chosen chat model.
  It stays after signing out so it is there next time; on a shared computer the student can
  remove it when signing out (SignOutDialog, FE-30).

  Settings (language, theme, panel layout) are not study data and stay.
*/
const PREFIXES = [
  "lectra:notebook:v1:",
  "lectra:notebook-source:v1:",
  "lectra:exam:v1:", // lectra:exam:v1:<user>:<exam id>
  "lectra:last-material:v1:",
  "lectra:chat-model:v1:",
];

/* The key the workspace stores a user's data under (as in WorkspaceLayout). */
export function localUserKey(user) {
  return user?.id ?? user?.email ?? "signed-in-user";
}

/* Removes this user's study data from this browser. Returns how many entries were removed. */
export function removeLocalUserData(userKey) {
  let removed = 0;
  try {
    const keys = [];
    for (let index = 0; index < localStorage.length; index += 1) keys.push(localStorage.key(index));
    for (const key of keys) {
      const mine = PREFIXES.some((prefix) => key === `${prefix}${userKey}` || key?.startsWith(`${prefix}${userKey}:`));
      if (mine) {
        localStorage.removeItem(key);
        removed += 1;
      }
    }
  } catch {
    // storage blocked: nothing kept to remove
  }
  return removed;
}
