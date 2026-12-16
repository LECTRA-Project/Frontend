import { renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { I18nContext, translate } from "../i18n/i18n.js";
import { makeToken, mockApi, ok, renderApp, saveToken, TEST_USER } from "../test/helpers.jsx";
import useDocumentTitle, { APP_TITLE } from "./useDocumentTitle.js";

/* BUG-014: each page has its own tab title, in the interface language. */

function withLanguage(language) {
  const value = { language, setLanguage: () => {}, t: (text, vars) => translate(text, vars, language) };
  return ({ children }) => <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

describe("useDocumentTitle", () => {
  beforeEach(() => {
    document.title = "Before";
  });

  it("sets the page title, follows changes and puts the previous title back", () => {
    const { rerender, unmount } = renderHook(({ title }) => useDocumentTitle(title), {
      initialProps: { title: "Statistics" },
      wrapper: withLanguage("en"),
    });
    expect(document.title).toBe("Statistics · LECTRA");

    rerender({ title: "Projects" });
    expect(document.title).toBe("Projects · LECTRA");

    unmount();
    expect(document.title).toBe("Before");
  });

  it("is the app title without a page title", () => {
    renderHook(() => useDocumentTitle(""), { wrapper: withLanguage("en") });
    expect(document.title).toBe(APP_TITLE);
  });
});

describe("page titles", () => {
  let api;
  const SLOW = { timeout: 5000 }; // the first app render in a busy full test run can be slow

  beforeEach(() => {
    api = mockApi();
    api.onGet("/users/me").reply(200, ok(TEST_USER));
    saveToken(makeToken(1800));
  });
  afterEach(() => api.restore());

  it("names the Statistics page in English", async () => {
    renderApp("/statistics");
    await screen.findByRole("heading", { level: 1, name: "Statistics" }, SLOW);
    expect(document.title).toBe("Statistics · LECTRA");
  });

  it("names the Statistics page in German", async () => {
    localStorage.setItem(`lectra:language:v1:${TEST_USER.id}`, "de");
    renderApp("/statistics");
    await screen.findByRole("heading", { level: 1, name: "Statistik" }, SLOW);
    expect(document.title).toBe("Statistik · LECTRA");
  });

  it("names My profile and Account settings", async () => {
    const profile = renderApp("/profile");
    await screen.findByRole("heading", { level: 1, name: "My profile" }, SLOW);
    expect(document.title).toBe("My profile · LECTRA");
    profile.unmount();

    localStorage.setItem(`lectra:language:v1:${TEST_USER.id}`, "de");
    renderApp("/settings");
    await waitFor(() => expect(document.title).toBe("Kontoeinstellungen · LECTRA"), SLOW);
  });
});
