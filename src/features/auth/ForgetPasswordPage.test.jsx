import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { mockApi, ok, renderApp, TEST_USER } from "../../test/helpers.jsx";

/* BUG-005: the success message on /forget-password dismisses without an error. */
let api;

beforeEach(() => {
  api = mockApi();
});
afterEach(() => {
  api.restore();
  vi.useRealTimers();
});

describe("forgot password confirmation", () => {
  it("removes the sent message after three seconds without an error", async () => {
    const message = "If an account with this email exists, a reset link has been sent";
    api.onPost("/auth/forgot-password").reply(200, ok(null, message));
    // Before the message's 3-second timer starts; React's own scheduling stays real.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
    renderApp("/forget-password");

    fireEvent.change(await screen.findByLabelText("Email"), { target: { value: TEST_USER.email } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent(message);
    expect(screen.getByText("Check your inbox and open the link in the email to choose a new password.")).toBeInTheDocument();

    await act(async () => {}); // lets the message start its 3-second timer
    // Before the fix, onDismiss called an undefined setStatus here and threw.
    expect(() => act(() => vi.advanceTimersByTime(3100))).not.toThrow();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByText(/Check your inbox/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send reset link" })).toBeEnabled();
  });
});
