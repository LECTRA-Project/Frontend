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

  it("is where unknown URLs go", async () => {
    const { router } = renderApp("/no-such-page");
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });
});
