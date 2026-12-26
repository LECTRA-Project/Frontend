import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ChatComposer from "./components/ChatComposer.jsx";
import { I18nContext, translate } from "../../i18n/i18n.js";

/* #62: ask the study assistant by voice (browser speech recognition, no backend). */

// A stand-in for the browser's SpeechRecognition: the test says what was "heard".
class FakeRecognition {
  static instances = [];
  constructor() {
    this.started = false;
    FakeRecognition.instances.push(this);
  }
  start() {
    this.started = true;
  }
  stop() {
    this.end();
  }
  abort() {
    this.end();
  }
  end() {
    if (!this.started) return;
    this.started = false;
    act(() => this.onend?.());
  }
  hear(...parts) {
    const results = parts.map((transcript) => [{ transcript }]);
    act(() => this.onresult?.({ results }));
  }
  fail(error) {
    act(() => this.onerror?.({ error }));
    this.end();
  }
}
const latest = () => FakeRecognition.instances.at(-1);

function renderComposer({ language = "en", onSend = vi.fn() } = {}) {
  const value = { language, setLanguage: () => {}, t: (text, vars) => translate(text, vars, language) };
  render(
    <I18nContext.Provider value={value}>
      <ChatComposer onSend={onSend} onAttachClick={() => {}} />
    </I18nContext.Provider>,
  );
  return { onSend, user: userEvent.setup() };
}

const input = () => screen.getByLabelText("Message to the study assistant");

beforeEach(() => {
  FakeRecognition.instances = [];
  window.SpeechRecognition = FakeRecognition;
});
afterEach(() => {
  delete window.SpeechRecognition;
  delete window.webkitSpeechRecognition;
});

describe("voice input in the chat", () => {
  it("fills the input live while the student speaks, and sends nothing by itself", async () => {
    const { user, onSend } = renderComposer();
    await user.click(screen.getByRole("button", { name: "Ask by voice" }));

    expect(latest().lang).toBe("en-US");
    expect(latest().interimResults).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("Listening…");
    expect(screen.getByRole("button", { name: "Stop listening" })).toHaveAttribute("aria-pressed", "true");

    latest().hear("What is");
    expect(input()).toHaveValue("What is");
    latest().hear("What is", " the Gini index");
    expect(input()).toHaveValue("What is the Gini index");

    // A pause ends it: the text stays to edit, the cursor is in the input, nothing was sent.
    latest().end();
    expect(screen.queryByText("Listening…")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ask by voice" })).toHaveAttribute("aria-pressed", "false");
    expect(input()).toHaveFocus();
    expect(onSend).not.toHaveBeenCalled();

    await user.type(input(), "?{Enter}");
    expect(onSend).toHaveBeenCalledWith("What is the Gini index?");
  });

  it("adds the spoken words after text already typed", async () => {
    const { user } = renderComposer();
    await user.type(input(), "Explain");
    await user.click(screen.getByRole("button", { name: "Ask by voice" }));
    latest().hear("entropy please");
    expect(input()).toHaveValue("Explain entropy please");
  });

  it("stops on a second click or with Escape", async () => {
    const { user } = renderComposer();
    await user.click(screen.getByRole("button", { name: "Ask by voice" }));
    await user.click(screen.getByRole("button", { name: "Stop listening" }));
    expect(screen.getByRole("button", { name: "Ask by voice" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ask by voice" }));
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Ask by voice" })).toBeInTheDocument();
  });

  it("listens in German when the interface is German", async () => {
    const { user } = renderComposer({ language: "de" });
    await user.click(screen.getByRole("button", { name: "Per Sprache fragen" }));
    expect(latest().lang).toBe("de-DE");
    expect(screen.getByRole("status")).toHaveTextContent("Hört zu …");
  });

  it("explains a blocked microphone, a missing one, or silence", async () => {
    const { user } = renderComposer();
    const cases = [
      ["not-allowed", "Microphone access is blocked. Allow it for this site in your browser's settings."],
      ["audio-capture", "No microphone was found."],
      ["no-speech", "Nothing was heard. Please try again."],
    ];
    for (const [code, message] of cases) {
      await user.click(screen.getByRole("button", { name: "Ask by voice" }));
      latest().fail(code);
      expect(screen.getByRole("alert")).toHaveTextContent(message);
    }
    // Typing clears the message.
    await user.type(input(), "a");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("works with the prefixed webkitSpeechRecognition (Chrome, Safari)", async () => {
    delete window.SpeechRecognition;
    window.webkitSpeechRecognition = FakeRecognition;
    const { user } = renderComposer();
    await user.click(screen.getByRole("button", { name: "Ask by voice" }));
    expect(latest().started).toBe(true);
  });

  it("has no microphone button in browsers without speech recognition (e.g. Firefox)", () => {
    delete window.SpeechRecognition;
    renderComposer();
    expect(screen.queryByRole("button", { name: "Ask by voice" })).not.toBeInTheDocument();
  });
});
