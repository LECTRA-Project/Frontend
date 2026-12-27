import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeToken, mockApi, renderApp, saveToken, TEST_USER } from "../../test/helpers.jsx";
import { daysAgo, installChatBackend, lectureFixture } from "../../test/chatBackend.js";
import { readLastMaterial, rememberLastMaterial } from "./lastMaterial.js";

/* #131: "Continue where you left off" on a new chat, where sign-in lands. */
const KI02 = lectureFixture("l-ki02", "KI 02 Classification Part1", { count: 65 });
const LAST_KEY = `lectra:last-material:v1:${TEST_USER.id}`;

const exam = (id, title, status) => ({
  id,
  title,
  status,
  question_count: 5,
  difficulty: null,
  questions_ready: 5,
  lectures: [],
  created_at: daysAgo(0),
  updated_at: daysAgo(0),
  submitted_at: null,
});

let api;

function setup({ sessions, exams = [] } = {}) {
  installChatBackend(api, {
    lectures: [KI02],
    sessions: sessions ?? [
      { id: "s-hunt", title: "Hunt's algorithm", lectureIds: [KI02.id], updated_at: daysAgo(0) },
      { id: "s-loan", title: "Bank loans", lectureIds: [], updated_at: daysAgo(2) },
    ],
    messages: {},
  });
  api.onGet("/exams").reply(200, { status: true, data: { exams, total_pages: 1 } });
}

beforeEach(() => {
  api = mockApi();
  saveToken(makeToken(1800));
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
});
afterEach(() => {
  api.restore();
  localStorage.clear();
});

const section = () => screen.queryByRole("region", { name: "Continue where you left off" });

async function openNewChat() {
  const user = userEvent.setup();
  const result = renderApp("/workspace");
  await screen.findByRole("heading", { name: "What are we studying today?" });
  return { user, ...result };
}

describe("continue where you left off", () => {
  it("opens the last chat in one click", async () => {
    setup();
    const { user } = await openNewChat();
    const card = await within(await screen.findByRole("region", { name: "Continue where you left off" })).findByRole("button", {
      name: /Last chat.*Hunt's algorithm.*Active/,
    });

    await user.click(card);
    expect(await screen.findByRole("heading", { level: 1, name: "Hunt's algorithm" })).toBeInTheDocument();
    expect(section()).not.toBeInTheDocument();
  });

  it("lists unfinished exams (not submitted ones) and opens one", async () => {
    setup({
      exams: [exam("e-ready", "Classification quiz", "ready"), exam("e-gen", "Regression exam", "generating"), exam("e-done", "Old exam", "submitted")],
    });
    api.onGet("/exams/e-ready").reply(200, { status: true, data: { ...exam("e-ready", "Classification quiz", "ready"), questions: [] } });
    const { user, router } = await openNewChat();
    const region = await screen.findByRole("region", { name: "Continue where you left off" });
    const ready = await within(region).findByRole("button", { name: /Unfinished exam.*Classification quiz.*Ready to continue/ });
    expect(within(region).getByRole("button", { name: /Regression exam.*Being prepared/ })).toBeInTheDocument();
    expect(within(region).queryByRole("button", { name: /Old exam/ })).not.toBeInTheDocument();

    await user.click(ready);
    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace/exam"));
    await waitFor(() => expect(api.history.get.some((request) => request.url === "/exams/e-ready")).toBe(true));
  });

  it("reopens the last lecture in its chat", async () => {
    setup();
    localStorage.setItem(LAST_KEY, JSON.stringify({ lectureId: KI02.id, chatId: "s-hunt", title: KI02.title }));
    const { user, router } = await openNewChat();
    const card = await within(await screen.findByRole("region", { name: "Continue where you left off" })).findByRole("button", {
      name: /Last opened lecture.*KI 02 Classification Part1/,
    });

    await user.click(card);
    await waitFor(() => expect(router.state.location.search).toBe("?chat=s-hunt&lecture=l-ki02"));
  });

  it("leaves out a lecture or chat that no longer exists", async () => {
    setup();
    localStorage.setItem(LAST_KEY, JSON.stringify({ lectureId: "l-gone", chatId: "s-hunt", title: "Deleted" }));
    await openNewChat();
    const region = await screen.findByRole("region", { name: "Continue where you left off" });
    await within(region).findByRole("button", { name: /Last chat/ });
    expect(within(region).queryByRole("button", { name: /Last opened lecture/ })).not.toBeInTheDocument();
  });

  it("shows nothing for a new student", async () => {
    setup({ sessions: [] });
    await openNewChat();
    await waitFor(() => expect(api.history.get.some((request) => request.url === "/exams")).toBe(true));
    expect(section()).not.toBeInTheDocument();
  });

  it("is in German when the interface is", async () => {
    setup();
    localStorage.setItem(`lectra:language:v1:${TEST_USER.id}`, "de");
    renderApp("/workspace");
    expect(await screen.findByRole("region", { name: "Weitermachen, wo du aufgehört hast" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Letzter Chat.*Hunt's algorithm/ })).toBeInTheDocument();
  });
});

describe("lastMaterial", () => {
  it("is kept per user and needs a lecture and a chat", () => {
    rememberLastMaterial("u1", { lectureId: "l1", chatId: "c1", title: "Intro" });
    rememberLastMaterial("u1", { lectureId: "l2", chatId: null, title: "Not in a chat" });
    expect(readLastMaterial("u1")).toEqual({ lectureId: "l1", chatId: "c1", title: "Intro" });
    expect(readLastMaterial("u2")).toBeNull();
  });

  it("ignores unreadable storage", () => {
    localStorage.setItem("lectra:last-material:v1:u1", "{not json");
    expect(readLastMaterial("u1")).toBeNull();
  });
});
