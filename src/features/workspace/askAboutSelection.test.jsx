import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { cleanQuote, MAX_QUOTE_LENGTH, parseQuote, selectionText, withQuote } from "../../services/chat/quoteContext.js";
import { parseNotebookContext, withNotebookContext } from "../../services/notebook/cellContext.js";
import { daysAgo, installChatBackend, lectureFixture } from "../../test/chatBackend.js";
import { makeToken, mockApi, renderApp, saveToken } from "../../test/helpers.jsx";

/*
  "Ask about this" (#77): select text in an answer, ask about it.
*/
const KI02 = lectureFixture("l-ki02", "KI 02 Classification Part1", { count: 65 });
const ANSWER = "Hunt's algorithm builds a decision tree greedily. It splits the records on the best attribute.";
const QUOTED =
  "Explain this in simpler words\n\nAbout this part of your earlier answer:\n> It splits the records on the best attribute.";

describe("the quote in the message", () => {
  it("follows the question, and reads back", () => {
    const content = withQuote("Why?", "Line one\n\nLine two");
    expect(content).toBe("Why?\n\nAbout this part of your earlier answer:\n> Line one\n>\n> Line two");
    expect(parseQuote(content)).toEqual({ text: "Why?", quote: "Line one\n\nLine two" });
    expect(parseQuote("Just a question")).toEqual({ text: "Just a question", quote: null });
    expect(withQuote("Why?", null)).toBe("Why?");
  });

  it("works together with the notebook cells, which come last", () => {
    const cell = { id: "c", cellId: "x", cellType: "code", position: 2, source: "print(1)", notebookTitle: "" };
    const content = withNotebookContext(withQuote("Why?", "The error is squared."), [cell]);
    const { text, cells } = parseNotebookContext(content);
    expect(cells).toHaveLength(1);
    expect(parseQuote(text)).toEqual({ text: "Why?", quote: "The error is squared." });
  });

  it("leaves a question alone when the block isn't a quote", () => {
    const content = "Why?\n\nAbout this part of your earlier answer:\nnot quoted";
    expect(parseQuote(content)).toEqual({ text: content, quote: null });
  });

  it("cleans the selection and cuts a long one", () => {
    expect(cleanQuote("  a  \n\n\n\nb \r\n")).toBe("a\n\nb");
    expect(cleanQuote("   ")).toBeNull();
    const long = cleanQuote("x".repeat(MAX_QUOTE_LENGTH + 50));
    expect(long).toHaveLength(MAX_QUOTE_LENGTH);
    expect(long.endsWith("…")).toBe(true);
  });

  it("takes code without its buttons, and formulas as their TeX", () => {
    const box = document.createElement("div");
    box.innerHTML =
      '<p>The loss is <span class="katex" data-tex="x^2"><span class="katex-mathml"><math><mi>x</mi><mn>2</mn></math></span><span class="katex-html" aria-hidden="true">x2</span></span>.</p>' +
      '<div class="chat-code"><button>Copy</button><pre><code>y = 1</code></pre></div>';
    document.body.append(box);
    const range = document.createRange();
    range.selectNodeContents(box);
    expect(cleanQuote(selectionText(range))).toBe("The loss is $x^2$.\ny = 1");
    box.remove();
  });
});

describe("Ask about this in the chat", () => {
  let api;
  let backend;

  beforeEach(() => {
    api = mockApi();
    saveToken(makeToken(1800));
    backend = installChatBackend(api, {
      lectures: [KI02],
      sessions: [
        { id: "s-hunt", title: "Hunt's algorithm", lectureIds: [KI02.id], updated_at: daysAgo(0) },
        { id: "s-old", title: "Earlier question", lectureIds: [KI02.id], updated_at: daysAgo(1) },
      ],
      messages: {
        "s-hunt": [
          { id: "m1", session_id: "s-hunt", role: "user", content: "Tell me about Hunt's algorithm", sources: null, created_at: daysAgo(0) },
          {
            id: "m2",
            session_id: "s-hunt",
            role: "assistant",
            content: ANSWER,
            sources: [{ lecture_id: KI02.id, lecture_title: KI02.title, page_number: 12, source_type: "page" }],
            created_at: daysAgo(0),
          },
        ],
        "s-old": [{ id: "o1", session_id: "s-old", role: "user", content: QUOTED, sources: null, created_at: daysAgo(1) }],
      },
    });
  });
  afterEach(() => {
    api.restore();
    window.getSelection().removeAllRanges();
    localStorage.clear();
  });

  const menu = () => screen.getByRole("navigation", { name: "Chats and this chat's materials" });
  const input = () => screen.getByLabelText("Message to the study assistant");
  const answer = () => document.querySelector(".chat-msg--assistant .chat-answer");
  const askButton = () => screen.queryByRole("button", { name: "Ask about this" });

  async function openChat(title) {
    const user = userEvent.setup();
    renderApp("/workspace");
    await user.click(await within(await screen.findByRole("navigation", { name: "Chats and this chat's materials" })).findByRole("button", { name: title }));
    await screen.findByRole("heading", { level: 1, name: title });
    return user;
  }

  // Selects `text` inside `element` (in one text node), as a mouse would, and releases.
  async function select(element, text) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node && !node.textContent.includes(text)) node = walker.nextNode();
    const start = node.textContent.indexOf(text);
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, start + text.length);
    fireEvent.mouseDown(element);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    fireEvent.mouseUp(element);
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  }

  it("asks about the selected part: quote card, default question, and the quote in the chat", async () => {
    await openChat("Hunt's algorithm");
    await screen.findByText(/builds a decision tree/);
    await select(answer(), "It splits the records on the best attribute.");

    const ask = askButton();
    expect(ask).toBeInTheDocument();
    expect(answer().contains(ask)).toBe(true); // in the answer, right after its text
    await userEvent.setup().click(ask);
    expect(askButton()).not.toBeInTheDocument();

    // The quote above the input, which has the focus; Send works without typing.
    expect(screen.getByText("It splits the records on the best attribute.", { selector: ".composer__quote-text" })).toBeInTheDocument();
    expect(input()).toHaveFocus();
    expect(input()).toHaveAttribute("placeholder", "Ask about the quoted part…");
    const sendButton = screen.getByRole("button", { name: "Send message" });
    expect(sendButton).toBeEnabled();
    await userEvent.setup().click(sendButton);

    await waitFor(() => expect(backend.sent.map(({ id, content }) => ({ id, content }))).toEqual([{ id: "s-hunt", content: QUOTED }]));
    const quote = await screen.findByText("It splits the records on the best attribute.", { selector: ".chat-quote" });
    expect(quote.closest(".chat-msg--student")).toHaveTextContent("Explain this in simpler words");
    // Sent: the quote card is gone.
    await waitFor(() => expect(document.querySelector(".composer__quote")).toBeNull());
  });

  it("sends the typed question with the quote, and × removes the quote", async () => {
    const user = await openChat("Hunt's algorithm");
    await screen.findByText(/builds a decision tree/);
    await select(answer(), "greedily");
    await user.click(askButton());
    await user.click(screen.getByRole("button", { name: "Remove the quoted text" }));
    expect(document.querySelector(".composer__quote")).toBeNull();
    expect(screen.getByRole("button", { name: "Send message" })).toBeDisabled();

    await select(answer(), "greedily");
    await user.click(askButton());
    await user.type(input(), "What does greedy mean here?");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() =>
      expect(backend.sent.map((item) => item.content)).toEqual(["What does greedy mean here?\n\nAbout this part of your earlier answer:\n> greedily"])
    );
  });

  it("says Thinking… while a question about a quote is answered, not Reading your materials…", async () => {
    // The answer waits until the test lets it through.
    let release;
    api.onPost(/\/chat\/sessions\/[^/]+\/messages$/).reply(() => new Promise((resolve) => (release = resolve)));
    const user = await openChat("Hunt's algorithm");
    await screen.findByText(/builds a decision tree/);
    await select(answer(), "greedily");
    await user.click(askButton());
    await user.click(screen.getByRole("button", { name: "Send message" }));

    expect(await screen.findByText("Thinking…")).toBeInTheDocument();
    expect(screen.queryByText("Reading your materials…")).not.toBeInTheDocument();
    release([500, { status: false, message: "Something went wrong.", data: null }]);
  });

  it("isn't offered for the student's own messages", async () => {
    await openChat("Hunt's algorithm");
    const question = await screen.findByText("Tell me about Hunt's algorithm");
    await select(question, "Hunt's algorithm");
    expect(askButton()).not.toBeInTheDocument();
  });

  it("hides on Escape and when the selection goes", async () => {
    const user = await openChat("Hunt's algorithm");
    await screen.findByText(/builds a decision tree/);
    await select(answer(), "decision tree");
    expect(askButton()).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(askButton()).not.toBeInTheDocument();

    await select(answer(), "decision tree");
    expect(askButton()).toBeInTheDocument();
    window.getSelection().removeAllRanges();
    fireEvent(document, new Event("selectionchange"));
    expect(askButton()).not.toBeInTheDocument();
  });

  it("shows the quote of a question in a reopened chat, and leaves it out of Copy and Edit", async () => {
    const user = await openChat("Earlier question");
    const quote = await screen.findByText("It splits the records on the best attribute.", { selector: ".chat-quote" });
    const bubble = quote.closest(".chat-msg--student");
    expect(within(bubble).getByText("Explain this in simpler words")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit message" }));
    expect(screen.getByLabelText("Edit your message")).toHaveValue("Explain this in simpler words");
    expect(screen.getByText("The quoted part is sent again too.")).toBeInTheDocument();
  });

  it("starts another chat without the quote", async () => {
    const user = await openChat("Hunt's algorithm");
    await screen.findByText(/builds a decision tree/);
    await select(answer(), "greedily");
    await user.click(askButton());
    expect(document.querySelector(".composer__quote")).not.toBeNull();
    await user.click(within(menu()).getByRole("button", { name: "Earlier question" }));
    await screen.findByRole("heading", { level: 1, name: "Earlier question" });
    expect(document.querySelector(".composer__quote")).toBeNull();
  });
});
