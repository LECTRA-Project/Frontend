import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import ServerStatusBanner from "../components/ServerStatusBanner.jsx";
import { mockApi, renderApp } from "../test/helpers.jsx";
import { apiClient } from "./client.js";
import {
  getServerStatus,
  isServerTrouble,
  resetServerStatus,
  serverStatusSettings,
  subscribeServerStatus,
  watchServer,
} from "./serverStatus.js";

/* #130: a friendly screen while the backend (Render free plan) wakes up. */
const defaults = { ...serverStatusSettings };
let api;

beforeEach(() => {
  api = mockApi();
  Object.assign(serverStatusSettings, { slowAfterMs: 20, pingTimeoutMs: 200, retryEveryMs: 20, giveUpAfterMs: 200 });
});
afterEach(() => {
  resetServerStatus();
  api.restore();
  Object.assign(serverStatusSettings, defaults);
});

const starting = () => screen.queryByText("Starting the server, this can take up to a minute…");

describe("server status", () => {
  it("shows nothing when the server answers at once", async () => {
    api.onGet("/health").reply(200, { status: "ok" });
    render(<ServerStatusBanner />);
    watchServer(apiClient);
    await waitFor(() => expect(getServerStatus()).toBe("ok"));
    expect(starting()).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("counts any answer below 500 as awake", async () => {
    api.onGet("/health").reply(404);
    watchServer(apiClient);
    await waitFor(() => expect(getServerStatus()).toBe("ok"));
  });

  it("says the server is starting, holds the sign-in button, then lets the student sign in", async () => {
    api.onGet("/health").replyOnce(503).onGet("/health").replyOnce(503).onGet("/health").reply(200, {});
    render(<ServerStatusBanner />);
    renderApp("/login");
    watchServer(apiClient);

    expect(await screen.findByText("Starting the server, this can take up to a minute…")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Waiting for the server…" })).toBeDisabled();

    await waitFor(() => expect(starting()).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("gives up with a Retry button, and Retry waits again", async () => {
    api.onGet("/health").networkError();
    const user = userEvent.setup();
    render(<ServerStatusBanner />);
    watchServer(apiClient);

    expect(await screen.findByRole("alert")).toHaveTextContent("The server can't be reached right now.");

    api.resetHandlers();
    api.onGet("/health").reply(200, {});
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(getServerStatus()).toBe("ok"));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // FE-29: without internet the banner said the server was starting, then gave up.
  it("says the student is offline, keeps waiting, and checks again when back online", async () => {
    let online = false;
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
    try {
      api.onGet("/health").networkError();
      render(<ServerStatusBanner />);
      watchServer(apiClient);

      expect(await screen.findByText("You’re offline. Check your internet connection.")).toBeInTheDocument();
      expect(starting()).not.toBeInTheDocument();
      await new Promise((resolve) => setTimeout(resolve, serverStatusSettings.giveUpAfterMs + 100));
      expect(getServerStatus()).toBe("offline"); // not "down": the server isn't the problem

      api.resetHandlers();
      api.onGet("/health").reply(200, {});
      online = true;
      window.dispatchEvent(new Event("online"));
      await waitFor(() => expect(getServerStatus()).toBe("ok"));
      expect(screen.queryByText(/You’re offline/)).not.toBeInTheDocument();
    } finally {
      delete navigator.onLine; // back to the browser's own value
    }
  });

  it("waits again when a request fails with 503 during use", async () => {
    api.onGet("/health").reply(200, {});
    watchServer(apiClient);
    await waitFor(() => expect(getServerStatus()).toBe("ok"));

    api.resetHandlers();
    // Still down for a few checks (longer than slowAfterMs): then the banner shows.
    api.onGet("/health").replyOnce(503).onGet("/health").replyOnce(503).onGet("/health").replyOnce(503).onGet("/health").reply(200, {});
    api.onGet("/projects").reply(503);
    await expect(apiClient.get("/projects")).rejects.toMatchObject({ status: 503 });
    await waitFor(() => expect(getServerStatus()).toBe("waking"));
    await waitFor(() => expect(getServerStatus()).toBe("ok"));
  });

  it("shows no banner when a slow request times out but the server answers", async () => {
    api.onGet("/health").reply(200, {});
    render(<ServerStatusBanner />);
    watchServer(apiClient);
    await waitFor(() => expect(getServerStatus()).toBe("ok"));

    const seen = [];
    const unsubscribe = subscribeServerStatus(() => seen.push(getServerStatus()));
    api.onPost("/chat").timeout();
    await expect(apiClient.post("/chat", {})).rejects.toMatchObject({ code: "ECONNABORTED" });
    await new Promise((resolve) => setTimeout(resolve, 100));
    unsubscribe();
    expect(seen).not.toContain("waking");
    expect(starting()).not.toBeInTheDocument();
  });

  it("ignores ordinary errors and does nothing before App starts watching", async () => {
    api.onGet("/projects").reply(503);
    await expect(apiClient.get("/projects")).rejects.toMatchObject({ status: 503 });
    expect(getServerStatus()).toBe("unknown");

    expect(isServerTrouble({ response: { status: 500 } })).toBe(false);
    expect(isServerTrouble({ response: { status: 404 } })).toBe(false);
    expect(isServerTrouble({ response: { status: 502 } })).toBe(true);
    expect(isServerTrouble({ code: "ECONNABORTED" })).toBe(true);
    expect(isServerTrouble({ code: "ERR_NETWORK" })).toBe(true);
    expect(isServerTrouble({ code: "ERR_CANCELED" })).toBe(false);
  });
});
