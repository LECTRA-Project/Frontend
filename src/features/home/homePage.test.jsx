import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { renderApp } from "../../test/helpers.jsx";

describe("public start page", () => {
  it("explains LECTRA without asking for a password, and links to sign-in", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/");

    expect(screen.getByText(/university course project/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Sign in" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(screen.getByLabelText("Password")).toBeInTheDocument();
  });

  // FE-11: the start page was English only, with no EN / DE switch.
  // FE-12: it also kept the app's general tab title.
  it("has an EN / DE switch and is shown in German", async () => {
    const user = userEvent.setup();
    renderApp("/");
    expect(document.title).toBe("Welcome · LECTRA");

    await user.click(screen.getByRole("button", { name: "Deutsch" }));

    expect(await screen.findByRole("heading", { name: "Lerne mit deinen eigenen Vorlesungsunterlagen" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Anmelden" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Konto erstellen" })).toBeInTheDocument();
    expect(screen.getByText(/Bitte verwende hier nicht dein Uni-Passwort/)).toBeInTheDocument();
    expect(document.title).toBe("Willkommen · LECTRA");
  });

  it("is where unknown URLs go", async () => {
    const { router } = renderApp("/no-such-page");
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});
