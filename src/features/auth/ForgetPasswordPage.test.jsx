import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, ok, renderApp, TEST_USER } from "../../test/helpers.jsx";

/* The confirmation on /forget-password (BUG-005, FE-28). */
let api;

beforeEach(() => {
  api = mockApi();
});
afterEach(() => {
  api.restore();
  vi.useRealTimers();
});

describe("forgot password confirmation", () => {
  // FE-28: the message used to vanish after a few seconds with the email still filled in, so
  // students pressed again and got a second email. It now stays, and the form is put away.
  it("keeps the sent message, puts the form away, and brings it back on request", async () => {
    const message = "If an account with this email exists, a reset link has been sent";
    api.onPost("/auth/forgot-password").reply(200, ok(null, message));
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    renderApp("/forget-password");

    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: TEST_USER.email } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(message);
    expect(screen.getByText("Check your inbox and open the link in the email to choose a new password.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send reset link" })).not.toBeInTheDocument();

    await act(async () => {});
    expect(() => act(() => vi.advanceTimersByTime(10_000))).not.toThrow();
    expect(screen.getByRole("status")).toHaveTextContent(message);

    fireEvent.click(screen.getByRole("button", { name: "Use another email" }));
    expect(screen.getByLabelText("Email")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(api.history.post).toHaveLength(1);
  });
});
