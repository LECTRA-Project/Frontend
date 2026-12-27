import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiClient } from "../../api/client.js";
import { makeToken, mockApi, ok, renderApp, savedToken, saveToken, TEST_USER } from "../../test/helpers.jsx";

/*
  End-to-end UI flows over the real routes, guards and AuthProvider,
  with the HTTP layer mocked to answer like the FastAPI backend.
*/

let api;
let token;

beforeEach(() => {
  api = mockApi();
  token = makeToken(1800);
});
afterEach(() => api.restore());

/* Backend behaviour shared by most tests. */
function backendWithUser({ password = "secret123" } = {}) {
  api.onPost("/auth/login").reply((config) => {
    const body = JSON.parse(config.data);
    return body.email === TEST_USER.email && body.password === password
      ? [200, ok({ token }, "Login successful")]
      : [401, { detail: "Invalid email or password" }];
  });
  api.onGet("/users/me").reply((config) =>
    config.headers.Authorization === `Bearer ${token}` ? [200, ok(TEST_USER)] : [401, { detail: "Invalid or expired token" }]
  );
}

async function fillSignIn(user, email, password) {
  await user.type(screen.getByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

const openProfileMenu = (user) => user.click(screen.getByRole("button", { name: "Open profile menu" }));

describe("sign in", () => {
  it("opens the password reset page from the forgot-password link", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/login");

    await user.click(screen.getByRole("link", { name: "Forgot password?" }));

    expect(router.state.location.pathname).toBe("/forget-password");
    expect(await screen.findByRole("heading", { name: "Forgot your password?" })).toBeInTheDocument();
  });

  it("signs in and opens a new chat in the workspace with the real user", async () => {
    backendWithUser();
    const user = userEvent.setup();
    const { router } = renderApp("/login");

    await fillSignIn(user, TEST_USER.email, "secret123");

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
    expect(router.state.location.search).toBe("");
    expect(await screen.findByRole("heading", { name: "What are we studying today?" })).toBeInTheDocument();
    expect(savedToken()).toBe(token);
    expect(await screen.findByRole("button", { name: "Open profile menu" })).toHaveTextContent("AL");

    await openProfileMenu(user);
    const profileMenu = screen.getByRole("menu", { name: "Profile menu" });
    expect(within(profileMenu).getByText("Ada Lovelace")).toBeInTheDocument();
    expect(within(profileMenu).getByText(TEST_USER.email)).toBeInTheDocument();
  });

  it("shows the backend error for a wrong password and stays on sign-in", async () => {
    backendWithUser();
    const user = userEvent.setup();
    const { router } = renderApp("/login");

    await fillSignIn(user, TEST_USER.email, "wrong-password");

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
    expect(router.state.location.pathname).toBe("/login");
    expect(savedToken()).toBeNull();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });

  it("checks empty fields without calling the backend", async () => {
    const user = userEvent.setup();
    renderApp("/login");

    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(screen.getByText("Please enter your email.")).toBeInTheDocument();
    expect(screen.getByText("Please enter your password.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("shows a connection error when the backend is down", async () => {
    api.onPost("/auth/login").networkError();
    const user = userEvent.setup();
    renderApp("/login");

    await fillSignIn(user, TEST_USER.email, "secret123");

    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server");
  });

  it("returns to the page the guest originally asked for", async () => {
    backendWithUser();
    const user = userEvent.setup();
    const { router } = renderApp("/statistics");

    // Guest is sent to sign-in first…
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    await fillSignIn(user, TEST_USER.email, "secret123");

    // …and lands on /statistics afterwards.
    await waitFor(() => expect(router.state.location.pathname).toBe("/statistics"));
  });
});

describe("forgot password", () => {
  it("sends the email and displays the server confirmation", async () => {
    const message = "If an account with this email exists, a reset link has been sent";
    api.onPost("/auth/forgot-password").reply(200, ok(null, message));
    const user = userEvent.setup();
    renderApp("/forget-password");

    await user.type(screen.getByLabelText("Email"), TEST_USER.email);
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(JSON.parse(api.history.post[0].data)).toEqual({ email: TEST_USER.email });
    expect(await screen.findByRole("status")).toHaveTextContent(message);
  });

  it("validates the email before sending a reset request", async () => {
    const user = userEvent.setup();
    renderApp("/forget-password");

    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(screen.getByText("Please enter your email.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("displays the API error if the reset request fails", async () => {
    api.onPost("/auth/forgot-password").reply(400, { message: "Reset request failed" });
    const user = userEvent.setup();
    renderApp("/forget-password");

    await user.type(screen.getByLabelText("Email"), TEST_USER.email);
    await user.click(screen.getByRole("button", { name: "Send reset link" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Reset request failed");
  });
});

describe("reset password", () => {
  it("resets the password and returns to sign in", async () => {
    api.onPost("/auth/reset-password").reply(200, ok(null, "Password has been reset successfully"));
    const user = userEvent.setup();
    const { router } = renderApp("/reset-password?token=reset-token");

    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(router.state.location.state).toEqual({ resetToken: "reset-token" });
    expect(screen.getByRole("heading", { name: "Reset your password" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("New password"), "StrongerPass1!");
    await user.type(screen.getByLabelText("Confirm password"), "StrongerPass1!");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(JSON.parse(api.history.post[0].data)).toEqual({
      token: "reset-token",
      new_password: "StrongerPass1!",
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Your password has been reset. Please sign in with your new password."
    );
  });

  // FE-37: a session still open in the browser sent /login on to the workspace, so the
  // confirmation never showed and the (possibly other) account stayed signed in.
  it("signs out an open session after a reset and shows the confirmation", async () => {
    backendWithUser();
    saveToken(token);
    api.onPost("/auth/reset-password").reply(200, ok(null, "Password has been reset successfully"));
    const user = userEvent.setup();
    const { router } = renderApp("/reset-password?token=reset-token");
    await screen.findByRole("heading", { name: "Reset your password" });
    await waitFor(() => expect(api.history.get.some((request) => request.url === "/users/me")).toBe(true));

    await user.type(screen.getByLabelText("New password"), "StrongerPass1!");
    await user.type(screen.getByLabelText("Confirm password"), "StrongerPass1!");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Your password has been reset. Please sign in with your new password."
    );
    expect(router.state.location.pathname).toBe("/login");
    expect(savedToken()).toBeNull();
  });

  it("validates matching passwords before sending a reset request", async () => {
    const user = userEvent.setup();
    renderApp("/reset-password?token=reset-token");

    await user.type(screen.getByLabelText("New password"), "StrongerPass1!");
    await user.type(screen.getByLabelText("Confirm password"), "different-secret");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(screen.getByText("The passwords don’t match.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("requires a strong password when resetting", async () => {
    const user = userEvent.setup();
    renderApp("/reset-password?token=reset-token");

    await user.type(screen.getByLabelText("New password"), "weak");
    await user.type(screen.getByLabelText("Confirm password"), "weak");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(screen.getByText("Password must be between 8 and 14 characters.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("keeps a password over 14 characters whole and shows the length error", async () => {
    const user = userEvent.setup();
    renderApp("/reset-password?token=reset-token");

    await user.type(screen.getByLabelText("New password"), "StrongerPass1!xyzw");
    await user.type(screen.getByLabelText("Confirm password"), "StrongerPass1!xyzw");
    expect(screen.getByLabelText("New password")).toHaveValue("StrongerPass1!xyzw");
    expect(screen.getByLabelText("Confirm password")).toHaveValue("StrongerPass1!xyzw");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(screen.getByText("Password must be between 8 and 14 characters.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("shows a reset request error for an invalid token", async () => {
    api.onPost("/auth/reset-password").reply(400, { detail: "Invalid or expired reset token" });
    const user = userEvent.setup();
    renderApp("/reset-password?token=invalid-token");

    await user.type(screen.getByLabelText("New password"), "StrongerPass1!");
    await user.type(screen.getByLabelText("Confirm password"), "StrongerPass1!");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid or expired reset token");
  });

  it("does not submit when the reset token is missing", async () => {
    const user = userEvent.setup();
    renderApp("/reset-password");

    expect(screen.getByRole("button", { name: "Reset password" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Request a new link" })).toHaveAttribute("href", "/forget-password");
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(api.history.post).toHaveLength(0);
  });

  it("keeps the emailed reset route available for authenticated users", async () => {
    api.onGet("/users/me").reply(200, ok(TEST_USER));
    saveToken(token);
    const { router } = renderApp("/reset-password?token=reset-token");

    expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/reset-password");
  });
});

describe("create account", () => {
  async function fillRegister(
    user,
    { fullName = "Ada Lovelace", email = TEST_USER.email, password = "StrongerPass1!", confirm = password } = {}
  ) {
    await user.type(screen.getByLabelText("Full name"), fullName);
    await user.type(screen.getByLabelText("Email"), email);
    await user.type(screen.getByLabelText("Password"), password);
    await user.type(screen.getByLabelText("Confirm password"), confirm);
    await user.click(screen.getByRole("button", { name: "Create account" }));
  }

  it("registers, signs in automatically and opens a new chat in the workspace", async () => {
    backendWithUser({ password: "StrongerPass1!" });
    api.onPost("/auth/register").reply(201, ok(TEST_USER, "User registered successfully"));
    const user = userEvent.setup();
    const { router } = renderApp("/create-account");

    await fillRegister(user);

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
    expect(await screen.findByRole("heading", { name: "What are we studying today?" })).toBeInTheDocument();
    expect(JSON.parse(api.history.post[0].data)).toEqual({
      email: TEST_USER.email,
      password: "StrongerPass1!",
      full_name: "Ada Lovelace",
    });
    expect(api.history.post[1].url).toBe("/auth/login");
    expect(savedToken()).toBe(token);
  });

  it("shows the backend error when the email is already taken", async () => {
    api.onPost("/auth/register").reply(409, { detail: "A user with this email already exists" });
    const user = userEvent.setup();
    const { router } = renderApp("/create-account");

    await fillRegister(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("A user with this email already exists");
    expect(router.state.location.pathname).toBe("/create-account");
    expect(api.history.post).toHaveLength(1); // no login attempt
  });

  it("puts backend validation errors under the right field", async () => {
    api.onPost("/auth/register").reply(422, {
      detail: [{ type: "missing", loc: ["body", "full_name"], msg: "Field required" }],
    });
    const user = userEvent.setup();
    renderApp("/create-account");

    await fillRegister(user);

    await waitFor(() => expect(screen.getByLabelText("Full name")).toHaveAttribute("aria-invalid", "true"));
    expect(screen.getAllByText("Field required").length).toBeGreaterThan(0);
  });

  it("validates the form before calling the backend", async () => {
    const user = userEvent.setup();
    renderApp("/create-account");

    await fillRegister(user, { email: "not-an-email", confirm: "different" });

    expect(screen.getByText("Please enter a valid email.")).toBeInTheDocument();
    expect(screen.getByText("The passwords don’t match.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("requires a strong password when creating an account", async () => {
    const user = userEvent.setup();
    renderApp("/create-account");

    await fillRegister(user, { password: "weak", confirm: "weak" });

    expect(screen.getByText("Password must be between 8 and 14 characters.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("keeps a password over 14 characters whole and shows the length error", async () => {
    const user = userEvent.setup();
    renderApp("/create-account");

    await fillRegister(user, { password: "StrongerPass1!xyzw" });

    expect(screen.getByLabelText("Password")).toHaveValue("StrongerPass1!xyzw");
    expect(screen.getByLabelText("Confirm password")).toHaveValue("StrongerPass1!xyzw");
    expect(screen.getByText("Password must be between 8 and 14 characters.")).toBeInTheDocument();
    expect(api.history.post).toHaveLength(0);
  });

  it("shows password requirements only after typing and updates them live", async () => {
    const user = userEvent.setup();
    renderApp("/create-account");

    expect(screen.queryByRole("list", { name: "Password requirements" })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Password"), "a");

    expect(screen.getByRole("list", { name: "Password requirements" })).toBeInTheDocument();
    expect(screen.getByRole("listitem", { name: "A lowercase letter: met" })).toHaveClass(
      "password-requirements__item--met"
    );
    expect(screen.getByRole("listitem", { name: "An uppercase letter: not met" })).not.toHaveClass(
      "password-requirements__item--met"
    );
    expect(screen.getByRole("listitem", { name: "8–14 characters: not met" }).querySelector("svg")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Password"), "BC12345!");

    for (const requirement of [
      "8–14 characters",
      "An uppercase letter",
      "A lowercase letter",
      "A number",
      "A special character",
    ]) {
      expect(screen.getByRole("listitem", { name: `${requirement}: met` })).toHaveClass(
        "password-requirements__item--met"
      );
    }
  });

  it("sends the user to sign-in if the automatic sign-in fails", async () => {
    api.onPost("/auth/register").reply(201, ok(TEST_USER));
    api.onPost("/auth/login").networkError();
    const user = userEvent.setup();
    const { router } = renderApp("/create-account");

    await fillRegister(user);

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(savedToken()).toBeNull();
    expect(await screen.findByRole("status")).toHaveTextContent("Account created, please sign in.");
  });
});

describe("profile form validation", () => {
  it("validates a profile email before sending an update", async () => {
    backendWithUser();
    saveToken(token);
    const user = userEvent.setup();
    renderApp("/profile");

    await screen.findByRole("heading", { name: "My profile" });
    await user.clear(screen.getByLabelText("Email"));
    await user.type(screen.getByLabelText("Email"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Please enter a valid email.")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("requires complete password-change details and a sufficiently long new password", async () => {
    backendWithUser();
    saveToken(token);
    const user = userEvent.setup();
    renderApp("/profile");

    await screen.findByRole("heading", { name: "My profile" });
    await user.type(screen.getByLabelText("New password"), "short");
    await user.type(screen.getByLabelText("Confirm new password"), "short");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("New password must be between 8 and 14 characters.")).toBeInTheDocument();
    expect(screen.getByText("To change your password, enter your current password.")).toBeInTheDocument();
  });

  it("updates profile details through PATCH /users/me", async () => {
    backendWithUser();
    api.onPatch("/users/me").reply((config) => {
      const body = JSON.parse(config.data);
      return [200, ok({ ...TEST_USER, full_name: body.full_name, email: body.email }, "Profile updated")];
    });
    saveToken(token);
    const user = userEvent.setup();
    renderApp("/profile");

    await screen.findByRole("heading", { name: "My profile" });
    const nameField = screen.getByLabelText("Full name");
    const emailField = screen.getByLabelText("Email");
    const saveButton = screen.getByRole("button", { name: "Save changes" });
    expect(nameField).toHaveValue(TEST_USER.full_name);
    expect(emailField).toHaveValue(TEST_USER.email);
    expect(saveButton).toBeDisabled();

    await user.clear(nameField);
    await user.type(nameField, "Grace Hopper");
    expect(saveButton).toBeEnabled();
    await user.clear(nameField);
    await user.type(nameField, TEST_USER.full_name);
    expect(saveButton).toBeDisabled();
    await user.clear(nameField);
    await user.type(nameField, "Grace Hopper");
    await user.clear(emailField);
    await user.type(emailField, "grace@example.com");
    // Changing the email asks for the current password.
    await user.type(screen.getByLabelText("Password to confirm the new email"), "OldPass#1");
    await user.click(saveButton);

    await waitFor(() => expect(api.history.patch).toHaveLength(1));
    expect(JSON.parse(api.history.patch[0].data)).toEqual({
      full_name: "Grace Hopper",
      email: "grace@example.com",
      current_password: "OldPass#1",
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Profile updated successfully.");
    expect(screen.getByText("grace@example.com")).toBeInTheDocument();
    // The password field goes away with the saved email.
    expect(screen.queryByLabelText("Password to confirm the new email")).not.toBeInTheDocument();
  });

  it("asks for the current password only when the email changes", async () => {
    backendWithUser();
    saveToken(token);
    const user = userEvent.setup();
    renderApp("/profile");

    await screen.findByRole("heading", { name: "My profile" });
    expect(screen.queryByLabelText("Password to confirm the new email")).not.toBeInTheDocument();
    const emailField = screen.getByLabelText("Email");
    await user.clear(emailField);
    await user.type(emailField, "grace@example.com");
    expect(screen.getByLabelText("Password to confirm the new email")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Enter your current password to change your email.")).toBeInTheDocument();
    expect(api.history.patch).toHaveLength(0);
  });

  it("shows the backend's message for a wrong password on an email change", async () => {
    backendWithUser();
    api.onPatch("/users/me").reply(400, { status: false, message: "Current password is incorrect", data: null });
    saveToken(token);
    const user = userEvent.setup();
    renderApp("/profile");

    await screen.findByRole("heading", { name: "My profile" });
    const emailField = screen.getByLabelText("Email");
    await user.clear(emailField);
    await user.type(emailField, "grace@example.com");
    await user.type(screen.getByLabelText("Password to confirm the new email"), "Wrong#Pass1");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect");
    // Still signed in (a 400, not a 401).
    expect(screen.getByRole("heading", { name: "My profile" })).toBeInTheDocument();
  });

  it("changes the password, logs out, and returns to sign in with a transient message", async () => {
    backendWithUser();
    api.onPut("/users/me/password").reply(200, ok(null, "Password changed"));
    saveToken(token);
    const user = userEvent.setup();
    const { router } = renderApp("/profile");

    await screen.findByRole("heading", { name: "My profile" });
    await user.type(screen.getByLabelText("Current password"), "secret123");
    await user.type(screen.getByLabelText("New password"), "StrongerPass1!");
    await user.type(screen.getByLabelText("Confirm new password"), "StrongerPass1!");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(api.history.put).toHaveLength(1));
    expect(JSON.parse(api.history.put[0].data)).toEqual({
      current_password: "secret123",
      new_password: "StrongerPass1!",
    });
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(savedToken()).toBeNull();
    expect(await screen.findByRole("status")).toHaveTextContent("Your password has been changed. Please sign in again.");
    await waitFor(() => expect(screen.queryByRole("status")).not.toBeInTheDocument(), { timeout: 4000 });

    // Signing in again opens a new chat, not My profile.
    await fillSignIn(user, TEST_USER.email, "secret123");
    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
    expect(router.state.location.search).toBe("");
  });

  it("shows a password-change API error without claiming success", async () => {
    backendWithUser();
    api.onPut("/users/me/password").reply(400, { detail: "Current password is incorrect" });
    saveToken(token);
    const user = userEvent.setup();
    renderApp("/profile");

    await screen.findByRole("heading", { name: "My profile" });
    await user.type(screen.getByLabelText("Current password"), "wrong-password");
    await user.type(screen.getByLabelText("New password"), "StrongerPass1!");
    await user.type(screen.getByLabelText("Confirm new password"), "StrongerPass1!");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Current password is incorrect");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("session", () => {
  it("shows the chat menu beside the chat, collapses it to an icon rail and opens it again", async () => {
    backendWithUser();
    saveToken(token);
    const user = userEvent.setup();
    renderApp("/workspace");

    const menu = await screen.findByRole("navigation", { name: "Chats and this chat's materials" });
    expect(within(menu).getByRole("heading", { name: "Materials in this chat" })).toBeInTheDocument();
    expect(within(menu).queryByText("Ada Lovelace")).not.toBeInTheDocument(); // no name / Settings footer
    // On a wide screen the header has no menu button; the menu has its own.
    expect(screen.queryByRole("button", { name: "Open menu", expanded: false })).not.toBeInTheDocument();

    await user.click(within(menu).getByRole("button", { name: "Collapse menu" }));
    const rail = screen.getByRole("navigation", { name: "Menu" });
    expect(screen.queryByRole("navigation", { name: "Chats and this chat's materials" })).not.toBeInTheDocument();
    expect(within(rail).getByRole("button", { name: "New chat" })).toBeInTheDocument();

    await user.click(within(rail).getByRole("button", { name: "Open menu" }));
    expect(screen.getByRole("navigation", { name: "Chats and this chat's materials" })).toBeInTheDocument();
  });

  it("restores a saved session on reload and skips the sign-in page", async () => {
    backendWithUser();
    saveToken(token);
    const { router } = renderApp("/login");

    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
    expect(screen.getByRole("button", { name: "Open profile menu" })).toHaveTextContent("AL");
  });

  it("keeps guests out of every protected page", async () => {
    for (const path of ["/workspace", "/workspace/exam", "/profile", "/settings", "/statistics", "/teacher"]) {
      const { router, unmount } = renderApp(path);
      expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/login");
      unmount();
    }
    expect(api.history.get).toHaveLength(0);
  });

  it("drops an expired saved token without calling the backend", async () => {
    saveToken(makeToken(-60));
    renderApp("/workspace");

    expect(await screen.findByText("Your session has expired. Please sign in again.")).toBeInTheDocument();
    expect(savedToken()).toBeNull();
    expect(api.history.get).toHaveLength(0);
  });

  it("signs out when the backend rejects the saved token", async () => {
    backendWithUser();
    saveToken(makeToken(900)); // valid-looking, but not the token the backend issued
    renderApp("/workspace");

    expect(await screen.findByText("Your session has expired. Please sign in again.")).toBeInTheDocument();
    expect(savedToken()).toBeNull();
  });

  it("signs out when any later request comes back 401", async () => {
    backendWithUser();
    api.onGet("/materials").reply(401, { detail: "Invalid or expired token" });
    saveToken(token);
    const { router } = renderApp("/workspace");
    await screen.findByRole("button", { name: "Open profile menu" });

    await act(() => apiClient.get("/materials").catch(() => {}));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(screen.getByText("Your session has expired. Please sign in again.")).toBeInTheDocument();
  });

  it("resumes a session whose access token expired, using the refresh token", async () => {
    backendWithUser();
    api.onPost("/auth/refresh").reply((config) =>
      JSON.parse(config.data).refresh_token === "refresh-1"
        ? [200, ok({ token, refresh_token: "refresh-2" })]
        : [401, { detail: "Your session has expired" }]
    );
    saveToken(makeToken(-60));
    localStorage.setItem("lectra.refreshToken", "refresh-1");
    const { router } = renderApp("/workspace");

    expect(await screen.findByRole("button", { name: "Open profile menu" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/workspace");
    expect(savedToken()).toBe(token);
    expect(localStorage.getItem("lectra.refreshToken")).toBe("refresh-2");
  });

  it("stays signed in when a request 401s and the refresh succeeds", async () => {
    backendWithUser();
    const renewed = makeToken(1800);
    api.onPost("/auth/refresh").reply(200, ok({ token: renewed, refresh_token: "refresh-2" }));
    api.onGet("/materials").reply((config) =>
      config.headers.Authorization === `Bearer ${renewed}` ? [200, ok([])] : [401, { detail: "expired" }]
    );
    saveToken(token);
    localStorage.setItem("lectra.refreshToken", "refresh-1");
    const { router } = renderApp("/workspace");
    await screen.findByRole("button", { name: "Open profile menu" });

    const response = await act(() => apiClient.get("/materials"));

    expect(response.status).toBe(200);
    expect(router.state.location.pathname).toBe("/workspace");
    expect(screen.queryByText(/session has expired/)).not.toBeInTheDocument();
  });

  it("signs out when the refresh token has expired too", async () => {
    api.onPost("/auth/refresh").reply(401, { detail: "Your session has expired" });
    saveToken(makeToken(-60));
    localStorage.setItem("lectra.refreshToken", "old-refresh");
    renderApp("/workspace");

    expect(await screen.findByText("Your session has expired. Please sign in again.")).toBeInTheDocument();
    expect(savedToken()).toBeNull();
    expect(localStorage.getItem("lectra.refreshToken")).toBeNull();
  });

  it("signs out when another tab signs out", async () => {
    backendWithUser();
    saveToken(token);
    const { router } = renderApp("/workspace");
    await screen.findByRole("button", { name: "Open profile menu" });

    act(() => {
      localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: "lectra.authToken", newValue: null }));
    });

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });

  describe("when another tab saves a new token", () => {
    const originalLocation = window.location;
    let reload;
    beforeEach(() => {
      reload = vi.fn();
      Object.defineProperty(window, "location", { configurable: true, value: { ...originalLocation, reload } });
    });
    afterEach(() => {
      Object.defineProperty(window, "location", { configurable: true, value: originalLocation });
    });

    async function otherTabSavesToken(newToken, otherUser) {
      api.onGet("/users/me").reply((config) =>
        config.headers.Authorization === `Bearer ${newToken}` ? [200, ok(otherUser)] : [401, { detail: "expired" }]
      );
      act(() => {
        localStorage.setItem("lectra.authToken", newToken);
        window.dispatchEvent(new StorageEvent("storage", { key: "lectra.authToken", newValue: newToken }));
      });
      await waitFor(() => expect(api.history.get.filter((r) => r.url === "/users/me")).toHaveLength(2));
    }

    it("reloads the tab when another tab signed in as a different user", async () => {
      backendWithUser();
      saveToken(token);
      renderApp("/profile");
      await screen.findByRole("button", { name: "Open profile menu" });

      await otherTabSavesToken(makeToken(1800), { ...TEST_USER, id: "user-2", email: "grace@university.edu" });

      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    });

    it("stays put when the other tab only renewed the same user's token", async () => {
      backendWithUser();
      saveToken(token);
      const { router } = renderApp("/profile");
      await screen.findByRole("button", { name: "Open profile menu" });

      await otherTabSavesToken(makeToken(1800), TEST_USER);

      await act(() => Promise.resolve());
      expect(reload).not.toHaveBeenCalled();
      expect(router.state.location.pathname).toBe("/profile");
    });
  });

  it("sign out from the profile menu ends the session", async () => {
    backendWithUser();
    saveToken(token);
    const user = userEvent.setup();
    const { router } = renderApp("/workspace");
    await screen.findByRole("button", { name: "Open profile menu" });

    await openProfileMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Sign out?" })).getByRole("button", { name: "Sign out" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(savedToken()).toBeNull();
    expect(screen.queryByText(/session has expired/)).not.toBeInTheDocument();

    // The workspace is closed again.
    await act(() => router.navigate("/workspace"));
    expect(router.state.location.pathname).toBe("/login");
  });

  // FE-30: the notebook and other study data stayed in the browser after signing out.
  describe("the study data kept in this browser", () => {
    const mine = {
      [`lectra:notebook:v1:${TEST_USER.id}`]: "{}",
      [`lectra:notebook-source:v1:${TEST_USER.id}`]: "l1",
      [`lectra:exam:v1:${TEST_USER.id}:e1`]: "{}",
      [`lectra:last-material:v1:${TEST_USER.id}`]: "{}",
      [`lectra:chat-model:v1:${TEST_USER.id}`]: "lectra",
    };
    const others = { "lectra:notebook:v1:someone-else": "{}", [`lectra:language:v1:${TEST_USER.id}`]: "en", "lectra:theme:v1": "dark" };

    async function signOutWith(button) {
      backendWithUser();
      for (const [key, value] of Object.entries({ ...mine, ...others })) localStorage.setItem(key, value);
      saveToken(token);
      const user = userEvent.setup();
      const { router } = renderApp("/workspace");
      await screen.findByRole("button", { name: "Open profile menu" });
      await openProfileMenu(user);
      await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
      await user.click(within(await screen.findByRole("dialog", { name: "Sign out?" })).getByRole("button", { name: button }));
      await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    }

    it("stays when signing out normally", async () => {
      await signOutWith("Sign out");
      for (const key of Object.keys({ ...mine, ...others })) expect(localStorage.getItem(key)).not.toBeNull();
    });

    it("is removed on request, without touching other users' data or settings", async () => {
      await signOutWith("Remove my data and sign out");
      for (const key of Object.keys(mine)) expect(localStorage.getItem(key)).toBeNull();
      for (const key of Object.keys(others)) expect(localStorage.getItem(key)).not.toBeNull();
      expect(savedToken()).toBeNull();
    });
  });

  it("signing in again after signing out from a profile page opens a new chat", async () => {
    backendWithUser();
    saveToken(token);
    const user = userEvent.setup();
    const { router } = renderApp("/settings");
    await screen.findByRole("button", { name: "Open profile menu" });

    await openProfileMenu(user);
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Sign out?" })).getByRole("button", { name: "Sign out" }));
    await screen.findByRole("heading", { name: "Sign in" });

    await fillSignIn(user, TEST_USER.email, "secret123");
    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
  });

  it("profile pages still open for a signed-in user", async () => {
    backendWithUser();
    saveToken(token);
    const user = userEvent.setup();
    const { router } = renderApp("/workspace");
    await screen.findByRole("button", { name: "Open profile menu" });

    for (const [label, path, heading] of [
      ["My profile", "/profile", "My profile"],
      ["Account settings", "/settings", "Account settings"],
      ["Statistics", "/statistics", "Statistics"],
    ]) {
      await openProfileMenu(user);
      await user.click(screen.getByRole("menuitem", { name: label }));
      await waitFor(() => expect(router.state.location.pathname).toBe(path));
      expect(screen.getByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
      if (path === "/profile") expect(screen.getByText(TEST_USER.email)).toBeInTheDocument();
    }
  });
});
