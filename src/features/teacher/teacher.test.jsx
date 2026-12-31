import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeToken, mockApi, ok, renderApp, saveToken, TEST_USER } from "../../test/helpers.jsx";

/* Roles (LECTRA-Project/TaskGeneration#201): the Teacher entry and /teacher are only for teachers. */

let api;

beforeEach(() => {
  api = mockApi();
  saveToken(makeToken(1800));
});
afterEach(() => api.restore());

function signedInAs(role) {
  api.onGet("/users/me").reply(200, ok({ ...TEST_USER, role }));
  api.onGet("/courses").reply(200, ok([]));
}

const openProfileMenu = async (user) => {
  await user.click(await screen.findByRole("button", { name: "Open profile menu" }));
  return screen.getByRole("menu", { name: "Profile menu" });
};

describe("teacher role", () => {
  it("shows the Teacher entry to a teacher and opens the teacher's page", async () => {
    signedInAs("teacher");
    const user = userEvent.setup();
    const { router } = renderApp("/workspace");

    const menu = await openProfileMenu(user);
    await user.click(within(menu).getByRole("menuitem", { name: "Teacher" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/teacher"));
    expect(screen.getByRole("heading", { level: 1, name: "Teacher" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No courses yet" })).toBeInTheDocument();
  });

  it("opens /teacher directly for a teacher", async () => {
    signedInAs("teacher");
    const { router } = renderApp("/teacher");

    expect(await screen.findByRole("heading", { level: 1, name: "Teacher" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/teacher");
    expect(document.title).toBe("Teacher · LECTRA"); // FE-12
  });

  it("hides the Teacher entry from a student", async () => {
    signedInAs("student");
    const user = userEvent.setup();
    renderApp("/workspace");

    const menu = await openProfileMenu(user);
    expect(within(menu).getByRole("menuitem", { name: "Statistics" })).toBeInTheDocument();
    expect(within(menu).queryByRole("menuitem", { name: "Teacher" })).not.toBeInTheDocument();
  });

  it("sends a student from /teacher to the workspace", async () => {
    signedInAs("student");
    const { router } = renderApp("/teacher");

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
    expect(screen.queryByRole("heading", { level: 1, name: "Teacher" })).not.toBeInTheDocument();
  });

  it("treats an account without a role (an older backend) as a student", async () => {
    const { role: _role, ...withoutRole } = TEST_USER;
    api.onGet("/users/me").reply(200, ok(withoutRole));
    const { router } = renderApp("/teacher");

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
  });
});
