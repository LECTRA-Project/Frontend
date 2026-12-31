import { useSyncExternalStore } from "react";

/*
  SERVER STATUS — is the backend awake?

  On Render's free plan the backend sleeps when idle and takes up to a minute to wake.
  Without this, a student's first sign-in just times out. App.jsx calls watchServer() once:
  it pings GET /health and, if the answer is slow, the status becomes "waking" so the
  banner (ServerStatusBanner.jsx) can say the server is starting and the sign-in button
  can wait. The ping repeats until the server answers ("ok") or gives up after
  settings.giveUpAfterMs ("down", with a Retry button).

  Later, a timeout, network error or 502/503/504 on any request calls
  reportServerTrouble(), which checks again the same way (the banner only if /health is slow
  too) and waits while the server recovers.

  Any HTTP answer below 500 counts as awake: the server is there, even if the route says no.

  Without an internet connection (navigator.onLine false) the status is "offline" instead of
  "waking" (FE-29): the server isn't starting, the student is offline. The wait then doesn't
  give up, and checks again as soon as the browser is back online.

  Status: "unknown" (not checked yet) | "ok" | "waking" | "offline" | "down".
*/

export const serverStatusSettings = {
  slowAfterMs: 2000, // show "starting" if the first ping hasn't answered by then
  pingTimeoutMs: 10000, // one ping's timeout
  retryEveryMs: 3000, // pause between failed pings
  giveUpAfterMs: 90000, // then "down" with a Retry button
};

let status = "unknown";
let watching = false; // set by watchServer(); off in tests that don't render App
let run = 0; // increases with each wait, so an old wait's late answers are ignored
let client = null;
let onlineListener = null;
const listeners = new Set();

function setStatus(next) {
  if (status === next) return;
  status = next;
  for (const listener of listeners) listener();
}

export function getServerStatus() {
  return status;
}

export function subscribeServerStatus(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/* Re-renders when the status changes. */
export function useServerStatus() {
  return useSyncExternalStore(subscribeServerStatus, getServerStatus, getServerStatus);
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;
// What a server that doesn't answer is shown as.
const troubleStatus = () => (isOffline() ? "offline" : "waking");

async function ping() {
  try {
    await client.get("/health", { skipAuth: true, skipAuthRefresh: true, skipServerStatus: true, timeout: serverStatusSettings.pingTimeoutMs });
    return true;
  } catch (error) {
    const httpStatus = error?.status ?? error?.response?.status ?? null;
    return httpStatus !== null && httpStatus < 500;
  }
}

/* Pings until the server answers or the wait gives up. `waking` shows the banner at once. */
async function waitForServer({ waking = false } = {}) {
  const thisRun = ++run;
  const { slowAfterMs, retryEveryMs, giveUpAfterMs } = serverStatusSettings;
  let started = Date.now();
  if (waking) setStatus(troubleStatus());
  // Not answered within slowAfterMs (status may still be "ok" from before): show the banner.
  const slowTimer = setTimeout(() => {
    if (thisRun === run) setStatus(troubleStatus());
  }, slowAfterMs);

  try {
    for (;;) {
      const up = await ping();
      if (thisRun !== run) return;
      if (up) return setStatus("ok");
      if (isOffline()) {
        // Offline: keep waiting, and count the minute to "down" from when the connection is back.
        setStatus("offline");
        started = Date.now();
      } else if (status === "offline") {
        setStatus("waking");
      }
      if (Date.now() - started >= giveUpAfterMs) return setStatus("down");
      await wait(retryEveryMs);
      if (thisRun !== run) return;
    }
  } finally {
    clearTimeout(slowTimer);
  }
}

/* Called once by App.jsx: checks the server now and turns on reportServerTrouble(). */
export function watchServer(apiClient) {
  client = apiClient;
  if (watching) return;
  watching = true;
  if (!onlineListener && typeof window !== "undefined") {
    // Back online: check now rather than at the next retry.
    onlineListener = () => {
      if (watching && (status === "offline" || status === "down")) waitForServer();
    };
    window.addEventListener("online", onlineListener);
  }
  waitForServer();
}

/* The Retry button: starts a new wait, showing "starting" straight away. */
export function retryServer() {
  if (watching) waitForServer({ waking: true });
}

/*
  A request failed in a way that may mean the server is asleep or restarting. Check first:
  a slow answer from the AI times out while the server itself is fine, so the banner only
  shows if /health doesn't answer within settings.slowAfterMs either.
*/
export function reportServerTrouble() {
  if (watching && status !== "waking" && status !== "offline") waitForServer();
}

/* Is this failure a sign the server is unreachable (rather than an ordinary error)? */
export function isServerTrouble(error) {
  if (error?.config?.skipServerStatus) return false;
  if (!error?.response) return error?.code !== "ERR_CANCELED";
  return [502, 503, 504].includes(error.response.status);
}

/* Tests: back to the start. */
export function resetServerStatus() {
  run++;
  watching = false;
  client = null;
  status = "unknown";
  listeners.clear();
}
