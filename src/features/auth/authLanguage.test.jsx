import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeToken, mockApi, ok, renderApp, saveToken, TEST_USER } from "../../test/helpers.jsx";

/*
  BUG-020: the signed-out pages follow the last language chosen in this browser
  (lectra:language:v1:last), and have an EN / DE switch.
*/
const LAST_KEY = "lectra:language:v1:last";
const USER_KEY = `lectra:language:v1:${TEST_USER.id}`;

let api;

beforeEach(() => {
  api = mockApi();
  api.onGet("/users/me").reply(200, ok(TEST_USER));
  api.onGet("/users/me/api-keys").reply(200, ok({ api_keys: [] }));
  api.onGet("/users/me/models").reply(200, ok({ default: "lectra", models: [], unavailable: [] }));
});
afterEach(() => {
  api.restore();
  vi.restoreAllMocks();
});

const languageGroup = () => screen.getByRole("group", { name: /^(Language|Sprache)$/ });

describe("language on the signed-out pages", () => {
  it("is English for a guest without a stored language", async () => {
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Deutsch" })).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.lang).toBe("en");
    expect(document.title).toBe("Sign in · LECTRA");
  });

  it("is German after choosing Deutsch in Account settings and signing out", async () => {
    saveToken(makeToken(1800));
    const user = userEvent.setup();
    const { router } = renderApp("/settings");
    await user.selectOptions(await screen.findByLabelText("Interface language"), "de");
    expect(await screen.findByRole("heading", { level: 1, name: "Kontoeinstellungen" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Profilmenü öffnen" }));
    await user.click(screen.getByRole("menuitem", { name: "Abmelden" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Abmelden?" })).getByRole("button", { name: "Abmelden" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(await screen.findByRole("heading", { name: "Anmelden" })).toBeInTheDocument();
    expect(screen.getByLabelText("E-Mail")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Passwort vergessen?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deutsch" })).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement.lang).toBe("de");
    expect(document.title).toBe("Anmelden · LECTRA");
  });

  it("switches with EN / DE on the sign-in page and keeps the choice after a reload", async () => {
    const user = userEvent.setup();
    const first = renderApp("/login");
    await screen.findByRole("heading", { name: "Sign in" });

    await user.click(screen.getByRole("button", { name: "Deutsch" }));
    expect(screen.getByRole("heading", { name: "Anmelden" })).toBeInTheDocument();
    expect(languageGroup()).toHaveAccessibleName("Sprache");
    expect(screen.getByRole("button", { name: "Deutsch" })).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem(LAST_KEY)).toBe("de");

    // Validation messages follow the language too.
    await user.click(screen.getByRole("button", { name: "Anmelden" }));
    expect(await screen.findByText("Bitte gib deine E-Mail-Adresse ein.")).toBeInTheDocument();

    first.unmount();
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Anmelden" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect(localStorage.getItem(LAST_KEY)).toBe("en");
  });

  it("shows the other signed-out pages in German", async () => {
    localStorage.setItem(LAST_KEY, "de");
    const create = renderApp("/create-account");
    expect(await screen.findByRole("heading", { name: "Konto erstellen" })).toBeInTheDocument();
    expect(screen.getByLabelText("Passwort bestätigen")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Konto erstellen" })).toBeInTheDocument();
    expect(document.title).toBe("Konto erstellen · LECTRA");
    create.unmount();

    const forgot = renderApp("/forget-password");
    expect(await screen.findByRole("heading", { name: "Passwort vergessen?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link zum Zurücksetzen senden" })).toBeInTheDocument();
    expect(document.title).toBe("Passwort vergessen · LECTRA");
    forgot.unmount();

    renderApp("/reset-password");
    expect(await screen.findByRole("heading", { name: "Setze dein Passwort zurück" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Neuen Link anfordern" })).toBeInTheDocument();
    expect(languageGroup()).toBeInTheDocument();
    expect(document.title).toBe("Passwort zurücksetzen · LECTRA");
  });
});

describe("language after signing in", () => {
  it("uses the last language for a user who hasn't chosen one", async () => {
    localStorage.setItem(LAST_KEY, "de");
    saveToken(makeToken(1800));
    renderApp("/settings");
    expect(await screen.findByRole("heading", { level: 1, name: "Kontoeinstellungen" })).toBeInTheDocument();
    expect(localStorage.getItem(USER_KEY)).toBeNull();
  });

  it("keeps a user's own saved language over the last one", async () => {
    localStorage.setItem(LAST_KEY, "de");
    localStorage.setItem(USER_KEY, "en");
    saveToken(makeToken(1800));
    renderApp("/settings");
    expect(await screen.findByRole("heading", { level: 1, name: "Account settings" })).toBeInTheDocument();
    expect(document.documentElement.lang).toBe("en");
  });
});

describe("blocked storage", () => {
  it("still shows the page and switches the language for this visit", async () => {
    // Only the language keys throw: this test is about the language code.
    const blocked = (key) => key.startsWith("lectra:language:");
    const { getItem, setItem } = localStorage;
    vi.spyOn(localStorage, "getItem").mockImplementation((key) => {
      if (blocked(key)) throw new Error("SecurityError");
      return getItem.call(localStorage, key);
    });
    vi.spyOn(localStorage, "setItem").mockImplementation((key, value) => {
      if (blocked(key)) throw new Error("QuotaExceededError");
      return setItem.call(localStorage, key, value);
    });
    const user = userEvent.setup();
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Deutsch" }));
    expect(screen.getByRole("heading", { name: "Anmelden" })).toBeInTheDocument();
  });
});
