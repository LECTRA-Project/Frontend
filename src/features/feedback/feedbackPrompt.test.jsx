import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import FeedbackPrompt, { CHECK_EVERY_MS, SHOW_AFTER_MS } from "./FeedbackPrompt.jsx";
import {
  ASK_AGAIN_AFTER_MS,
  loadPromptState,
  localDay,
  markAsked,
  markDone,
  MAX_ASKS,
  recordActiveDay,
  shouldAsk,
} from "./feedbackPrompt.js";
import AuthProvider from "../auth/AuthProvider.jsx";
import I18nProvider from "../../i18n/I18nProvider.jsx";
import { makeToken, mockApi, ok, renderApp, saveToken, TEST_USER } from "../../test/helpers.jsx";

/*
  The feedback card (#112): the rules kept in the browser, and the card on the page.
*/
const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 11, 3, 10, 0).getTime(); // 3 Dec 2026, 10:00 local time
const KEY = `lectra_feedback_prompt:${TEST_USER.id}`;

const seed = (state) => localStorage.setItem(KEY, JSON.stringify({ days: [], asked: 0, last: null, done: null, ...state }));
// Two earlier days: opening the page today makes the 3rd.
const twoEarlierDays = () => [localDay(NOW - 2 * DAY), localDay(NOW - DAY)];
const card = () => screen.queryByRole("complementary", { name: "How is Lectra working for you?" });

afterEach(() => {
  localStorage.clear();
  vi.useRealTimers();
});

describe("feedback card rules", () => {
  it("counts each local day once and keeps only the days it needs", () => {
    recordActiveDay("u", NOW);
    recordActiveDay("u", NOW + 60_000);
    expect(loadPromptState("u").days).toEqual(["2026-12-03"]);
    recordActiveDay("u", NOW + DAY);
    recordActiveDay("u", NOW + 5 * DAY);
    recordActiveDay("u", NOW + 9 * DAY);
    expect(loadPromptState("u").days).toEqual(["2026-12-03", "2026-12-04", "2026-12-08"]);
  });

  it("asks from the 3rd active day, then after 14 days again, at most 3 times", () => {
    const days = ["a", "b", "c"];
    expect(shouldAsk({ days: ["a", "b"], asked: 0, last: null, done: null }, NOW)).toBe(false);
    expect(shouldAsk({ days, asked: 0, last: null, done: null }, NOW)).toBe(true);
    expect(shouldAsk({ days, asked: 1, last: NOW, done: null }, NOW + ASK_AGAIN_AFTER_MS - 1)).toBe(false);
    expect(shouldAsk({ days, asked: 1, last: NOW, done: null }, NOW + ASK_AGAIN_AFTER_MS)).toBe(true);
    expect(shouldAsk({ days, asked: MAX_ASKS, last: NOW - 100 * DAY, done: null }, NOW)).toBe(false);
  });

  it("never asks again after feedback was sent or after Don't ask again", () => {
    const days = ["a", "b", "c"];
    expect(shouldAsk({ days, asked: 1, last: 0, done: "sent" }, NOW)).toBe(false);
    expect(shouldAsk({ days, asked: 1, last: 0, done: "never" }, NOW)).toBe(false);
  });

  it("keeps each account apart", () => {
    recordActiveDay("ada", NOW);
    markAsked("ada", NOW);
    markDone("ada", "never");
    expect(loadPromptState("ada")).toEqual({ days: ["2026-12-03"], asked: 1, last: NOW, done: "never" });
    expect(loadPromptState("bob")).toEqual({ days: [], asked: 0, last: null, done: null });
  });

  it("reads broken or missing data as nothing saved", () => {
    localStorage.setItem("lectra_feedback_prompt:u", "{not json");
    expect(loadPromptState("u")).toEqual({ days: [], asked: 0, last: null, done: null });
    localStorage.setItem("lectra_feedback_prompt:u", JSON.stringify({ days: "x", asked: -2, last: "y", done: "maybe" }));
    expect(loadPromptState("u")).toEqual({ days: [], asked: 0, last: null, done: null });
  });

  it("reports when the browser doesn't keep anything", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(recordActiveDay("u", NOW)).toBe(false);
    setItem.mockRestore();
  });
});

describe("feedback card on its own", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
  });
  // Signed out (no token): only the translations are needed around the card.
  const inApp = (props) => (
    <AuthProvider>
      <I18nProvider>
        <FeedbackPrompt userId={TEST_USER.id} {...props} />
      </I18nProvider>
    </AuthProvider>
  );
  const renderCard = (props) => render(inApp(props));

  it("waits while busy, then shows once it is calm", async () => {
    seed({ days: twoEarlierDays() });
    const { rerender } = renderCard({ busy: true });
    await act(() => vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + 5 * CHECK_EVERY_MS));
    expect(card()).not.toBeInTheDocument();
    expect(loadPromptState(TEST_USER.id).asked).toBe(0);

    rerender(inApp({ busy: false }));
    await act(() => vi.advanceTimersByTimeAsync(CHECK_EVERY_MS));
    expect(card()).toBeInTheDocument();
  });

  it("does nothing without a signed-in student", async () => {
    seed({ days: twoEarlierDays() });
    renderCard({ userId: null });
    await act(() => vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + CHECK_EVERY_MS));
    expect(card()).not.toBeInTheDocument();
  });
});

describe("feedback card in the app", () => {
  let api;
  let sent;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
    api = mockApi();
    sent = [];
    saveToken(makeToken(1800));
    api.onGet("/users/me").reply(200, ok(TEST_USER));
    api.onPost("/feedback").reply((config) => {
      const body = JSON.parse(config.data);
      sent.push(body);
      return [201, ok({ id: "f-1", ...body })];
    });
    api.onAny().reply(200, ok({}));
  });
  afterEach(() => api.restore());

  async function openPage() {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderApp("/profile");
    await screen.findByRole("button", { name: "Open profile menu" });
    return user;
  }
  const waitPastDelay = () => act(() => vi.advanceTimersByTimeAsync(SHOW_AFTER_MS + CHECK_EVERY_MS));

  it("is not shown before the 3rd active day", async () => {
    seed({ days: [localDay(NOW - DAY)] });
    await openPage();
    await waitPastDelay();
    expect(card()).not.toBeInTheDocument();
    expect(loadPromptState(TEST_USER.id).days).toEqual([localDay(NOW - DAY), localDay(NOW)]);
  });

  it("shows 30 seconds after the page opens on the 3rd day, without taking the focus", async () => {
    seed({ days: twoEarlierDays() });
    await openPage();
    const focused = document.activeElement;
    await act(() => vi.advanceTimersByTimeAsync(SHOW_AFTER_MS - 1000));
    expect(card()).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(card()).toBeInTheDocument();
    expect(document.activeElement).toBe(focused);
    expect(within(card()).getAllByRole("button", { name: /stars?$/ })).toHaveLength(5);
    // The fake clock also moves with real time, so allow a little more under load.
    const state = loadPromptState(TEST_USER.id);
    expect(state).toMatchObject({ asked: 1, done: null });
    expect(state.last - (NOW + SHOW_AFTER_MS)).toBeGreaterThanOrEqual(0);
    expect(state.last - (NOW + SHOW_AFTER_MS)).toBeLessThan(5000);
  });

  it("waits while the Send feedback dialog is open", async () => {
    seed({ days: twoEarlierDays() });
    const user = await openPage();
    await user.click(screen.getByRole("button", { name: "Open profile menu" }));
    await user.click(screen.getByRole("menuitem", { name: "Send feedback" }));
    await waitPastDelay();
    expect(card()).not.toBeInTheDocument();

    await user.click(within(screen.getByRole("dialog", { name: "Send feedback" })).getByRole("button", { name: "Cancel" }));
    await act(() => vi.advanceTimersByTimeAsync(CHECK_EVERY_MS));
    expect(card()).toBeInTheDocument();
  });

  it("Not now closes it, and it isn't shown again for 14 days", async () => {
    seed({ days: twoEarlierDays() });
    const user = await openPage();
    await waitPastDelay();
    await user.click(within(card()).getByRole("button", { name: "Not now" }));
    expect(card()).not.toBeInTheDocument();
    expect(loadPromptState(TEST_USER.id)).toMatchObject({ asked: 1, done: null });
    expect(shouldAsk(loadPromptState(TEST_USER.id), Date.now() + ASK_AGAIN_AFTER_MS)).toBe(true);
  });

  it("× closes it", async () => {
    seed({ days: twoEarlierDays() });
    const user = await openPage();
    await waitPastDelay();
    await user.click(within(card()).getByRole("button", { name: "Close" }));
    expect(card()).not.toBeInTheDocument();
  });

  it("Esc on the card closes it", async () => {
    seed({ days: twoEarlierDays() });
    const user = await openPage();
    await waitPastDelay();
    within(card()).getByRole("button", { name: "Not now" }).focus();
    await user.keyboard("{Escape}");
    expect(card()).not.toBeInTheDocument();
  });

  it("Don't ask again: never shown again", async () => {
    seed({ days: twoEarlierDays() });
    const user = await openPage();
    await waitPastDelay();
    await user.click(within(card()).getByRole("button", { name: "Don’t ask again" }));
    expect(card()).not.toBeInTheDocument();
    expect(loadPromptState(TEST_USER.id).done).toBe("never");
  });

  it("a star opens Send feedback with the type Feedback and that rating; sending ends the asking", async () => {
    seed({ days: twoEarlierDays() });
    const user = await openPage();
    await waitPastDelay();
    await user.click(within(card()).getByRole("button", { name: "4 stars" }));

    const dialog = screen.getByRole("dialog", { name: "Send feedback" });
    expect(card()).not.toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /Feedback/ })).toBeChecked();
    expect(within(dialog).getByRole("radio", { name: "4 stars" })).toBeChecked();
    const text = within(dialog).getByLabelText("Your feedback");
    expect(text).toHaveFocus();

    await user.type(text, "Helps me revise");
    await user.click(within(dialog).getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByText("Thanks for your feedback")).toBeInTheDocument();
    expect(sent).toEqual([{ tag: "feedback", description: "Helps me revise", rating: 4 }]);
    expect(loadPromptState(TEST_USER.id).done).toBe("sent");
  });

  it("cancelling the dialog from a star counts as Not now", async () => {
    seed({ days: twoEarlierDays() });
    const user = await openPage();
    await waitPastDelay();
    await user.click(within(card()).getByRole("button", { name: "2 stars" }));
    await user.click(within(screen.getByRole("dialog", { name: "Send feedback" })).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
    expect(sent).toEqual([]);
    expect(loadPromptState(TEST_USER.id)).toMatchObject({ asked: 1, done: null });
  });

  it("isn't shown again on the same day after it was asked", async () => {
    seed({ days: twoEarlierDays(), asked: 1, last: NOW - 60_000 });
    await openPage();
    await waitPastDelay();
    expect(card()).not.toBeInTheDocument();
  });
});
