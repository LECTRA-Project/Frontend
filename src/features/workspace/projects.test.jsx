import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeToken, mockApi, renderApp, saveToken } from "../../test/helpers.jsx";
import { daysAgo, installChatBackend, lectureFixture } from "../../test/chatBackend.js";
import { installExamBackend } from "../../test/examBackend.js";
import { activityDate } from "./projectText.js";

/*
  Projects: the menu's Projects section, the all-projects page, a project's page (its
  materials, its chats and the box that starts a chat in it), project chats in the chat list,
  moving chats in and out, and deleting a project.
*/

const KI02 = lectureFixture("l-ki02", "KI 02 Classification Part1", { count: 65 });
const EX31 = lectureFixture("l-ex31", "Exercise 3-1 Classification", { count: 2 });
const NOTES = lectureFixture("l-notes", "Linear algebra notes", { count: 4 });

let api;
let backend;

function install(overrides = {}) {
  backend = installChatBackend(api, {
    lectures: [KI02, EX31, NOTES],
    projects: [
      { id: "p-ml", name: "Machine Learning", lectureIds: [KI02.id], updated_at: daysAgo(0) },
      { id: "p-la", name: "Linear Algebra", lectureIds: [NOTES.id], updated_at: daysAgo(1) },
      { id: "p-old", name: "Old course", updated_at: daysAgo(5) },
      { id: "p-older", name: "Older course", updated_at: daysAgo(9) },
    ],
    sessions: [
      { id: "s-trees", title: "Decision trees", projectId: "p-ml", updated_at: daysAgo(0, 9) },
      { id: "s-svm", title: "Support vectors", projectId: "p-ml", updated_at: daysAgo(2) },
      { id: "s-free", title: "Exercise help", lectureIds: [EX31.id], updated_at: daysAgo(0, 8) },
    ],
    ...overrides,
  });
}

beforeEach(() => {
  api = mockApi();
  saveToken(makeToken(1800));
  Object.defineProperty(window, "innerWidth", { configurable: true, value: 1440 });
  install();
});
afterEach(() => {
  api.restore();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const menu = () => screen.getByRole("navigation", { name: "Chats and this chat's materials" });
const recent = () => within(menu()).getByRole("list", { name: "Recent projects" });
// The project names in the menu (each row also has its fold arrow and + New chat).
const projectNames = () => [...recent().querySelectorAll(".cf-project")].map((button) => button.textContent);

// The page's styles: hover and focus rules can't be seen in jsdom, so the tests read them.
const projectsCss = readFileSync(join(import.meta.dirname, "projects.css"), "utf8");
const hoursAgo = (hours) => new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();

async function openWorkspace(path = "/workspace") {
  const user = userEvent.setup();
  renderApp(path);
  await within(await screen.findByRole("navigation", { name: "Chats and this chat's materials" })).findByRole("list", {
    name: "Recent projects",
  });
  return user;
}

describe("projects in the menu", () => {
  it("lists the 3 most recently active projects; the Projects row opens all of them and is highlighted there", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/workspace");
    await within(await screen.findByRole("navigation", { name: "Chats and this chat's materials" })).findByRole("list", {
      name: "Recent projects",
    });
    expect(projectNames()).toEqual(["Machine Learning", "Linear Algebra", "Old course"]);
    // No "View all projects" any more (there are 4 projects): the Projects row replaces it.
    expect(within(menu()).queryByText("View all projects")).not.toBeInTheDocument();

    // A real link, reached with Tab and followed with Enter.
    const row = within(menu()).getByRole("link", { name: "Projects" });
    expect(row).toHaveAttribute("href", "/workspace/projects");
    expect(row).not.toHaveAttribute("aria-current");
    row.focus();
    await user.keyboard("{Enter}");

    expect(await screen.findByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/workspace/projects");
    expect(within(menu()).getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page");
    expect(row.closest(".cf-projects__head")).toHaveClass("cf-projects__head--current");
    const grid = await screen.findByRole("list", { name: "Projects" });
    expect(within(grid).getAllByRole("listitem")).toHaveLength(4);
    expect(within(grid).getByRole("button", { name: /^Machine Learning/ })).toHaveTextContent("2 chats · 1 material");

    // A project's page is not "all projects": the row is no longer highlighted.
    await user.click(within(grid).getByRole("button", { name: /^Linear Algebra/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Linear Algebra" })).toBeInTheDocument();
    expect(within(menu()).getByRole("link", { name: "Projects" })).not.toHaveAttribute("aria-current");
  });

  it("opens the New project dialog from the + of the Projects row without leaving the page", async () => {
    const user = userEvent.setup();
    const { router } = renderApp("/workspace");
    await within(await screen.findByRole("navigation", { name: "Chats and this chat's materials" })).findByRole("list", {
      name: "Recent projects",
    });
    const plus = within(menu()).getByRole("button", { name: "New project" });
    // The + sits at the end of the row, beside the link (not inside it).
    expect(plus.closest(".cf-projects__head")).toBe(within(menu()).getByRole("link", { name: "Projects" }).closest(".cf-projects__head"));
    expect(plus.closest("a")).toBeNull();

    await user.click(plus);
    expect(screen.getByRole("dialog", { name: "New project" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/workspace");
    expect(within(menu()).getByRole("link", { name: "Projects" })).not.toHaveAttribute("aria-current");
  });

  it("creates a project with a name and opens its page", async () => {
    const user = await openWorkspace();
    // "New project" is the + of the Projects section only (none under New chat).
    expect(within(menu()).getAllByRole("button", { name: "New project" })).toHaveLength(1);
    await user.click(within(menu()).getByRole("button", { name: "New project" }));
    const dialog = screen.getByRole("dialog", { name: "New project" });
    await user.type(within(dialog).getByLabelText("Project name"), "  Statistics  ");
    await user.click(within(dialog).getByRole("button", { name: "Create project" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Statistics" })).toBeInTheDocument();
    expect(backend.projects.at(-1).name).toBe("Statistics");
    // No chats yet: the new-chat welcome, in the Chats tab, with the composer and tabs as usual.
    const chatsPanel = screen.getByRole("tabpanel", { name: "Chats" });
    expect(await within(chatsPanel).findByRole("heading", { level: 2, name: "What are we studying today?" })).toBeInTheDocument();
    expect(chatsPanel).toHaveTextContent("Every chat in it answers from the project’s materials.");
    expect(chatsPanel).toHaveTextContent("No materials in this project yet.");
    expect(screen.getByRole("tab", { name: "Sources" })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Start a new chat in Statistics…")).toBeInTheDocument();
    await waitFor(() => expect(projectNames()[0]).toBe("Statistics"));
    // Its page is open, so it is unfolded in the menu, ready for its first chat.
    const chats = within(menu()).getByRole("list", { name: "Chats in Statistics" });
    expect(within(chats).getByText("No chats yet")).toBeInTheDocument();
    expect(within(chats).getByRole("button", { name: "New chat in Statistics" })).toHaveTextContent("New chat");
  });

  it("unfolds a project to show its chats, which open from there", async () => {
    const user = await openWorkspace();
    expect(within(menu()).queryByRole("list", { name: "Chats in Machine Learning" })).not.toBeInTheDocument();
    const toggle = within(menu()).getByRole("button", { name: "Show the chats in Machine Learning" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);

    expect(within(menu()).getByRole("button", { name: "Hide the chats in Machine Learning" })).toHaveAttribute("aria-expanded", "true");
    const chats = within(menu()).getByRole("list", { name: "Chats in Machine Learning" });
    expect([...chats.querySelectorAll("button.cf-project-chat:not(.cf-project-chat--new)")].map((item) => item.textContent)).toEqual([
      "Decision trees",
      "Support vectors",
    ]);
    await user.click(within(chats).getByRole("button", { name: "Support vectors" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Support vectors" })).toBeInTheDocument();
    expect(within(chats).getByRole("button", { name: "Support vectors" })).toHaveAttribute("aria-current", "page");

    await user.click(within(menu()).getByRole("button", { name: "Hide the chats in Machine Learning" }));
    expect(within(menu()).queryByRole("list", { name: "Chats in Machine Learning" })).not.toBeInTheDocument();
  });

  it("starts more chats in a project from the menu, each opened at once in the project", async () => {
    const user = await openWorkspace();
    const before = backend.sessions.filter((item) => item.projectId === "p-ml").length;

    // Only New chat inside the unfolded project (the project row has no +).
    await user.click(within(menu()).getByRole("button", { name: "Show the chats in Machine Learning" }));
    const chats = within(menu()).getByRole("list", { name: "Chats in Machine Learning" });
    expect(within(menu()).getAllByRole("button", { name: "New chat in Machine Learning" })).toHaveLength(1);
    await user.click(within(chats).getByRole("button", { name: "New chat in Machine Learning" }));
    await waitFor(() => expect(backend.sessions.filter((item) => item.projectId === "p-ml")).toHaveLength(before + 1));
    expect(await within(menu()).findByRole("heading", { name: "Materials in Machine Learning" })).toBeInTheDocument();

    // And again: another one.
    await user.click(within(within(menu()).getByRole("list", { name: "Chats in Machine Learning" })).getByRole("button", { name: "New chat in Machine Learning" }));
    await waitFor(() => expect(backend.sessions.filter((item) => item.projectId === "p-ml")).toHaveLength(before + 2));
    expect(screen.getByRole("button", { name: "Open the project Machine Learning" })).toBeInTheDocument();
  });

  it("removes a project from its ⋯ in the menu after naming the consequences; Cancel keeps it", async () => {
    // A chat outside the project is open: it stays open after the project is removed.
    const user = await openWorkspace("/workspace?chat=s-free");
    await screen.findByRole("heading", { level: 1, name: "Exercise help" });

    await user.click(within(recent()).getByRole("button", { name: "Actions for Machine Learning" }));
    await user.click(screen.getByRole("menuitem", { name: "Remove project" }));
    let dialog = screen.getByRole("dialog", { name: "Delete project?" });
    expect(dialog).toHaveTextContent("“Machine Learning” will be deleted.");
    expect(dialog).toHaveTextContent("All 2 chats in it and their messages will be deleted permanently.");
    expect(dialog).toHaveTextContent("Its materials stay in your library.");
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.history.delete).toHaveLength(0);
    expect(projectNames()).toContain("Machine Learning");

    await user.click(within(recent()).getByRole("button", { name: "Actions for Machine Learning" }));
    await user.click(screen.getByRole("menuitem", { name: "Remove project" }));
    dialog = screen.getByRole("dialog", { name: "Delete project?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete project" }));

    expect(await screen.findByText("Project “Machine Learning” and its 2 chats were deleted.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(backend.projects.map((item) => item.id)).not.toContain("p-ml");
    expect(backend.sessions.map((item) => item.id)).toEqual(["s-free"]);
    expect(backend.lectures).toHaveLength(3);
    await waitFor(() => expect(projectNames()).not.toContain("Machine Learning"));
    expect(screen.getByRole("heading", { level: 1, name: "Exercise help" })).toBeInTheDocument();
  });

  it("shows only the latest 3 chats of a project", async () => {
    install({
      sessions: Array.from({ length: 5 }, (_, index) => ({
        id: `s-${index}`,
        title: `Chat ${index + 1}`,
        projectId: "p-ml",
        updated_at: daysAgo(index),
      })),
    });
    const user = await openWorkspace();
    await user.click(within(menu()).getByRole("button", { name: "Show the chats in Machine Learning" }));
    const chats = within(menu()).getByRole("list", { name: "Chats in Machine Learning" });
    expect(within(chats).getAllByRole("button", { name: /^Chat \d$/ }).map((button) => button.textContent)).toEqual(["Chat 1", "Chat 2", "Chat 3"]);
    expect(within(chats).queryByRole("button", { name: /chats in the project/ })).not.toBeInTheDocument();
  });

  it("renames a project from its ⋯ in the menu", async () => {
    const user = await openWorkspace();
    await user.click(within(recent()).getByRole("button", { name: "Actions for Linear Algebra" }));
    await user.click(screen.getByRole("menuitem", { name: "Rename project" }));
    const field = within(screen.getByRole("dialog", { name: "Rename project" })).getByLabelText("Project name");
    expect(field).toHaveValue("Linear Algebra");
    await user.clear(field);
    await user.type(field, "Linear Algebra II{Enter}");
    await waitFor(() => expect(within(recent()).getByRole("button", { name: "Linear Algebra II" })).toBeInTheDocument());
    expect(backend.projects.find((item) => item.id === "p-la").name).toBe("Linear Algebra II");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("keeps the project and shows the error when removing it fails", async () => {
    const user = await openWorkspace();
    api.onDelete("/student_profile/projects/p-la").replyOnce(500, { status: false, message: "Could not delete the project." });
    api.handlers.unshift(api.handlers.pop()); // checked before the fake backend's handler

    await user.click(within(recent()).getByRole("button", { name: "Actions for Linear Algebra" }));
    await user.click(screen.getByRole("menuitem", { name: "Remove project" }));
    const dialog = screen.getByRole("dialog", { name: "Delete project?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete project" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Could not delete the project.");
    expect(backend.projects.map((item) => item.id)).toContain("p-la");
    expect(projectNames()).toContain("Linear Algebra");
  });

  it("lists a project's chats only under the project, each with its own ⋯ menu", async () => {
    const user = await openWorkspace();
    // Not in the Chats list: only the normal chat is there.
    const chatsList = within(menu()).getByRole("heading", { name: "Chats" }).closest("section");
    expect(within(chatsList).queryByRole("button", { name: /Decision trees/ })).not.toBeInTheDocument();
    expect(within(chatsList).getByRole("button", { name: "Exercise help" })).toBeInTheDocument();
    // Under the project, without an icon, with ⋯ (Rename, Move, Remove from project, Remove).
    await user.click(within(menu()).getByRole("button", { name: "Show the chats in Machine Learning" }));
    const projectChats = within(menu()).getByRole("list", { name: "Chats in Machine Learning" });
    await user.click(within(projectChats).getByRole("button", { name: "Actions for Decision trees" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([
      "Rename",
      "Move to project…",
      "Remove from project",
      "Remove",
    ]);
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    const field = within(screen.getByRole("dialog", { name: "Rename chat" })).getByLabelText("Chat title");
    await user.clear(field);
    await user.type(field, "Trees{Enter}");
    await waitFor(() => expect(within(projectChats).getByRole("button", { name: "Trees" })).toBeInTheDocument());
  });

  it("shows a project chat under its project; the row opens the chat", async () => {
    const user = await openWorkspace();
    await user.click(within(menu()).getByRole("button", { name: "Show the chats in Machine Learning" }));
    const row = within(within(menu()).getByRole("list", { name: "Chats in Machine Learning" })).getByRole("button", { name: "Decision trees" });
    await user.click(row);
    expect(await screen.findByRole("heading", { level: 1, name: "Decision trees" })).toBeInTheDocument();
    // Its materials are the project's.
    expect(within(menu()).getByRole("heading", { name: "Materials in Machine Learning" })).toBeInTheDocument();
    expect(within(menu()).getByRole("button", { name: "Open KI 02 Classification Part1 beside the chat" })).toBeInTheDocument();
    // Removing a material here asks first: it leaves the whole project.
    await user.click(within(menu()).getByRole("button", { name: "Remove KI 02 Classification Part1 from this chat" }));
    const ask = screen.getByRole("dialog", { name: "Remove from the project?" });
    expect(ask).toHaveTextContent("will be removed from the project Machine Learning");
    await user.click(within(ask).getByRole("button", { name: "Cancel" }));
    expect(backend.projects.find((item) => item.id === "p-ml").lectureIds).toEqual([KI02.id]);
    // The tag in the bar opens the project.
    await user.click(screen.getByRole("button", { name: "Open the project Machine Learning" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Machine Learning" })).toBeInTheDocument();
  });
});

describe("a project's page", () => {
  it("starts a chat in the project from its input box and opens it with the answer", async () => {
    const user = await openWorkspace("/workspace/projects/p-ml");
    expect(await screen.findByRole("heading", { level: 1, name: "Machine Learning" })).toBeInTheDocument();
    const chats = await screen.findByRole("list", { name: "Chats in this project" });
    expect(within(chats).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Decision trees"),
      expect.stringContaining("Support vectors"),
    ]);

    await user.type(screen.getByLabelText("Message to the study assistant"), "What is pruning?{Enter}");
    expect(await screen.findByRole("heading", { level: 1, name: "What is pruning?" }, { timeout: 4000 })).toBeInTheDocument();
    expect(await screen.findByText(/Hunt's algorithm grows a tree/, {}, { timeout: 4000 })).toBeInTheDocument();
    const created = backend.sessions.find((item) => item.title === "What is pruning?");
    expect(created.projectId).toBe("p-ml");
    expect(backend.sent).toEqual([{ id: created.id, content: "What is pruning?" }]);
    // The answer cites the project's material.
    expect(within(screen.getByRole("list", { name: "Messages" })).getByRole("button", { name: /KI 02 Classification Part1/ })).toBeInTheDocument();

    // Back on the project, the new chat leads its Chats tab (most recently active first).
    await user.click(within(recent()).getByRole("button", { name: "Machine Learning" }));
    const listed = await screen.findByRole("list", { name: "Chats in this project" });
    await waitFor(() =>
      expect(within(listed).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
        expect.stringContaining("What is pruning?"),
        expect.stringContaining("Decision trees"),
        expect.stringContaining("Support vectors"),
      ])
    );
  });

  it("shows the project's chats and sources in two tabs; switching keeps the typed text", async () => {
    const user = await openWorkspace("/workspace/projects/p-ml");
    const tabs = await screen.findByRole("tablist", { name: "Project content" });
    const chatsTab = within(tabs).getByRole("tab", { name: "Chats" });
    const sourcesTab = within(tabs).getByRole("tab", { name: "Sources" });
    expect(chatsTab).toHaveAttribute("aria-selected", "true");
    expect(sourcesTab).toHaveAttribute("aria-selected", "false");

    // Chats: only this project's, most recently active first (not s-free, a normal chat).
    const chats = await screen.findByRole("list", { name: "Chats in this project" });
    expect(within(chats).getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Decision trees"),
      expect.stringContaining("Support vectors"),
    ]);
    expect(screen.queryByRole("list", { name: "Materials in this project" })).not.toBeInTheDocument();
    // With chats, the list shows instead of the new-chat welcome.
    expect(screen.queryByRole("heading", { name: "What are we studying today?" })).not.toBeInTheDocument();

    const input = screen.getByPlaceholderText("Start a new chat in Machine Learning…");
    await user.type(input, "Half a question");
    const requests = api.history.get.length;

    // Sources: only this project's materials (not Linear Algebra's notes, not a chat's own).
    await user.click(sourcesTab);
    expect(sourcesTab).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByRole("list", { name: "Chats in this project" })).not.toBeInTheDocument();
    const sources = screen.getByRole("list", { name: "Materials in this project" });
    expect(within(sources).getAllByRole("button", { name: /^Open / }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Open KI 02 Classification Part1 beside the project",
    ]);
    expect(screen.getByRole("button", { name: "Add sources" })).toBeInTheDocument();

    // Back to Chats with the keyboard: same list, the text is still typed, nothing reloaded.
    sourcesTab.focus();
    await user.keyboard("{ArrowLeft}");
    expect(chatsTab).toHaveAttribute("aria-selected", "true");
    expect(chatsTab).toHaveFocus();
    expect(within(screen.getByRole("list", { name: "Chats in this project" })).getAllByRole("listitem")).toHaveLength(2);
    expect(input).toHaveValue("Half a question");
    expect(api.history.get.length).toBe(requests);
    expect(api.history.post).toHaveLength(0); // no chat was created by switching
  });

  it("lists the chats as rows with their last message, divided by thin lines; a row opens its chat", async () => {
    install({
      sessions: [
        { id: "s-trees", title: "Decision trees", projectId: "p-ml", updated_at: hoursAgo(22) },
        { id: "s-svm", title: "Support vectors", projectId: "p-ml", updated_at: daysAgo(9) },
      ],
    });
    const user = await openWorkspace("/workspace/projects/p-ml");
    const chats = await screen.findByRole("list", { name: "Chats in this project" });
    const rows = within(chats).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector(".project__chat-title").textContent)).toEqual(["Decision trees", "Support vectors"]);
    expect(rows[0]).toHaveTextContent("Last message 22 hours ago");
    expect(rows[1]).toHaveTextContent(`Last message ${activityDate(daysAgo(9))}`);
    rows.forEach((row) => expect(row).toHaveClass("project__chat-row"));

    // A 1px line between rows (none above the first), and a highlight on hover.
    expect(projectsCss).toMatch(/\.project__chat-row \+ \.project__chat-row::before \{[^}]*border-top: 1px solid var\(--border-default\)/);
    expect(projectsCss).toMatch(/\.project__chat-row:hover,\s*\.project__chat-row:focus-within \{[^}]*background: var\(--accent-soft\)/);

    await user.click(within(rows[0]).getByRole("button", { name: /^Decision trees/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Decision trees" })).toBeInTheDocument();
  });

  it("shows an uploaded file in Sources at once, and empty states in both tabs", async () => {
    // A project without chats or materials.
    const user = await openWorkspace("/workspace/projects/p-old");
    await screen.findByRole("heading", { level: 1, name: "Old course" });
    expect(await screen.findByRole("heading", { level: 2, name: "What are we studying today?" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Sources" }));
    await user.click(screen.getByRole("button", { name: "Upload a PDF, slides or a notebook for this project" }));
    const dialog = screen.getByRole("dialog");
    await user.upload(within(dialog).getByTestId("upload-input"), new File(["%PDF-1.4"], "Week 1.pdf", { type: "application/pdf" }));
    await user.click(within(dialog).getByRole("button", { name: /Upload/ }));

    const sources = await screen.findByRole("list", { name: "Materials in this project" });
    expect(await within(sources).findByRole("button", { name: "Open Week 1 beside the project" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Sources" })).toHaveAttribute("aria-selected", "true");
    expect(backend.projects.find((item) => item.id === "p-old").lectureIds).toHaveLength(1);
    // The welcome counts the new material.
    await user.click(screen.getByRole("tab", { name: "Chats" }));
    expect(screen.getByRole("tabpanel", { name: "Chats" })).toHaveTextContent("1 material in this project.");
  });

  it("keeps the box that starts a chat at the bottom, outside the scrolling chats and materials", async () => {
    await openWorkspace("/workspace/projects/p-ml");
    await screen.findByRole("list", { name: "Chats in this project" });
    const input = screen.getByPlaceholderText("Start a new chat in Machine Learning…");
    const dock = input.closest(".chat__dock");
    const scroll = document.querySelector(".project__scroll");
    // Docked like in a chat: below the scrolling content, not inside it.
    expect(dock).not.toBeNull();
    expect(scroll.contains(dock)).toBe(false);
    expect(scroll.compareDocumentPosition(dock) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(scroll).toContainElement(screen.getByRole("tablist", { name: "Project content" }));
    expect(scroll).toContainElement(screen.getByRole("list", { name: "Chats in this project" }));
  });

  it("lists the project's sources with the latest upload first", async () => {
    const old = lectureFixture("l-old", "Week 1 slides", { uploadedAt: "2026-10-01T10:00:00Z" });
    const mid = lectureFixture("l-mid", "Week 2 slides", { uploadedAt: "2026-10-08T10:00:00Z" });
    const recent = lectureFixture("l-new", "Week 3 slides", { uploadedAt: "2026-10-15T10:00:00Z" });
    install({
      lectures: [old, mid, recent],
      projects: [{ id: "p-ml", name: "Machine Learning", lectureIds: [old.id, recent.id, mid.id], updated_at: daysAgo(0) }],
    });
    const user = await openWorkspace("/workspace/projects/p-ml");
    await user.click(await screen.findByRole("tab", { name: "Sources" }));
    const sources = await screen.findByRole("list", { name: "Materials in this project" });
    expect(within(sources).getAllByRole("button", { name: /^Open / }).map((button) => button.getAttribute("aria-label"))).toEqual([
      "Open Week 3 slides beside the project",
      "Open Week 2 slides beside the project",
      "Open Week 1 slides beside the project",
    ]);
  });

  it("adds and removes the project's materials; its chats follow", async () => {
    const user = await openWorkspace("/workspace/projects/p-ml");
    await user.click(await screen.findByRole("tab", { name: "Sources" }));
    const materials = await screen.findByRole("list", { name: "Materials in this project" });
    expect(within(materials).getByRole("button", { name: "Open KI 02 Classification Part1 beside the project" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add sources" }));
    expect(screen.getByRole("menuitem", { name: "Upload materials" })).toBeInTheDocument();
    await user.click(screen.getByRole("menuitem", { name: "Exercise 3-1 Classification" }));
    await waitFor(() => expect(backend.projects.find((item) => item.id === "p-ml").lectureIds).toEqual([KI02.id, EX31.id]));
    expect(within(materials).getByRole("button", { name: "Open Exercise 3-1 Classification beside the project" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Remove KI 02 Classification Part1 from this project" }));
    // It asks first, naming what happens.
    const ask = screen.getByRole("dialog", { name: "Remove from the project?" });
    expect(ask).toHaveTextContent("none of its chats answer from it any more. The file stays in your library.");
    expect(backend.projects.find((item) => item.id === "p-ml").lectureIds).toEqual([KI02.id, EX31.id]);
    await user.click(within(ask).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(backend.projects.find((item) => item.id === "p-ml").lectureIds).toEqual([EX31.id]));

    // A chat of the project now has the project's new materials.
    await user.click(screen.getByRole("tab", { name: "Chats" }));
    await user.click(within(screen.getByRole("list", { name: "Chats in this project" })).getByRole("button", { name: /^Decision trees/ }));
    await screen.findByRole("heading", { level: 1, name: "Decision trees" });
    expect(within(menu()).getByRole("button", { name: "Open Exercise 3-1 Classification beside the chat" })).toBeInTheDocument();
    expect(within(menu()).queryByRole("button", { name: "Open KI 02 Classification Part1 beside the chat" })).not.toBeInTheDocument();
  });

  it("renames the project", async () => {
    const user = await openWorkspace("/workspace/projects/p-la");
    await screen.findByRole("heading", { level: 1, name: "Linear Algebra" });
    await user.click(screen.getByRole("button", { name: "Project actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Rename project" }));
    const field = within(screen.getByRole("dialog")).getByLabelText("Project name");
    await user.clear(field);
    await user.type(field, "Linear Algebra II{Enter}");
    expect(await screen.findByRole("heading", { level: 1, name: "Linear Algebra II" })).toBeInTheDocument();
    await waitFor(() => expect(within(recent()).getByRole("button", { name: "Linear Algebra II" })).toBeInTheDocument());
  });

  it("deletes the project and its chats after naming the consequences", async () => {
    const user = await openWorkspace("/workspace/projects/p-ml");
    await screen.findByRole("heading", { level: 1, name: "Machine Learning" });
    await screen.findByRole("list", { name: "Chats in this project" });
    await user.click(screen.getByRole("button", { name: "Project actions" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete project" }));

    const dialog = screen.getByRole("dialog", { name: "Delete project?" });
    expect(dialog).toHaveTextContent("All 2 chats in it and their messages will be deleted permanently.");
    expect(dialog).toHaveTextContent("Its materials stay in your library.");
    expect(dialog).toHaveTextContent("Your exams and statistics are not affected.");
    await user.click(within(dialog).getByRole("button", { name: "Delete project" }));

    expect(await screen.findByText("Project “Machine Learning” and its 2 chats were deleted.")).toBeInTheDocument();
    expect(backend.projects.map((item) => item.id)).not.toContain("p-ml");
    expect(backend.sessions.map((item) => item.id)).toEqual(["s-free"]);
    expect(backend.lectures).toHaveLength(3);
    await waitFor(() => expect(within(menu()).queryByRole("button", { name: /Decision trees/ })).not.toBeInTheDocument());
    expect(within(menu()).getByRole("button", { name: "Exercise help" })).toBeInTheDocument();
  });

  it("opens the Exam view with the project's materials and goes back to the project", async () => {
    installExamBackend(api);
    const user = await openWorkspace("/workspace/projects/p-ml");
    await screen.findByRole("heading", { level: 1, name: "Machine Learning" });
    await user.click(screen.getByRole("button", { name: "Exam" }));
    const group = await screen.findByRole("group", { name: "Materials in Machine Learning" }, { timeout: 4000 });
    expect(within(group).getByRole("checkbox", { name: /KI 02 Classification Part1/ })).toBeChecked();
    expect(screen.getByText(/Questions are generated from the materials of Machine Learning/)).toBeInTheDocument();
    // No chat is open, so the menu shows no chat materials.
    expect(within(menu()).queryByRole("heading", { name: "Materials in this chat" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Back to project" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Machine Learning" })).toBeInTheDocument();
  });

  it("tells when the project is not the student's", async () => {
    await openWorkspace("/workspace/projects/p-missing");
    expect(await screen.findByText("That project isn’t in your projects.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "New chat" })).toBeInTheDocument();
  });

  it("treats a project address that isn't an id (422) like an unknown project", async () => {
    // Registered before the backend so it answers first, as the backend does for a non-UUID id.
    api.restore();
    api = mockApi();
    api.onGet("/student_profile/projects/nonexistent").reply(422, {
      detail: [{ type: "uuid_parsing", loc: ["path", "project_id"], msg: "Input should be a valid UUID" }],
    });
    install();
    await openWorkspace("/workspace/projects/nonexistent");
    expect(await screen.findByText("That project isn’t in your projects.")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1, name: "New chat" })).toBeInTheDocument();
    expect(screen.queryByText(/valid UUID/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  // FE-06: the Exam view with an unknown ?project= said nothing and offered "Back to project".
  it("tells when the Exam view's project is not the student's, and opens the exam without it", async () => {
    installExamBackend(api);
    const { router } = renderApp("/workspace/exam?project=p-missing");
    expect(await screen.findByText("That project isn’t in your projects.")).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(router.state.location.pathname).toBe("/workspace/exam");
    expect(await screen.findByRole("link", { name: "Back to chat" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Back to project" })).not.toBeInTheDocument();
  });
});

describe("moving chats in and out of projects", () => {
  it("moves a chat into a project, adding its materials when ticked", async () => {
    const user = await openWorkspace();
    await user.click(within(menu()).getByRole("button", { name: "Exercise help" }));
    await screen.findByRole("heading", { level: 1, name: "Exercise help" });
    await user.click(within(menu()).getByRole("button", { name: "Actions for Exercise help" }));
    await user.click(screen.getByRole("menuitem", { name: "Move to project…" }));

    const dialog = screen.getByRole("dialog", { name: "Move to project" });
    expect(dialog).toHaveTextContent("“Exercise help” will answer from the project’s materials");
    await within(dialog).findByRole("radio", { name: "Linear Algebra" });
    const extra = within(dialog).getByRole("checkbox", { name: /Also add this chat’s material to the project/ });
    expect(extra).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: "Linear Algebra" }));
    await user.click(within(dialog).getByRole("button", { name: "Move" }));

    expect(await screen.findByText("Chat moved to Linear Algebra.")).toBeInTheDocument();
    expect(backend.moved).toEqual([{ id: "s-free", body: { project_id: "p-la", add_materials: true } }]);
    expect(within(menu()).getByRole("heading", { name: "Materials in Linear Algebra" })).toBeInTheDocument();
    expect(within(menu()).getByRole("button", { name: "Open Exercise 3-1 Classification beside the chat" })).toBeInTheDocument();
    expect(within(menu()).getByRole("button", { name: "Open Linear algebra notes beside the chat" })).toBeInTheDocument();
    expect(within(within(menu()).getByRole("list", { name: "Chats in Linear Algebra" })).getByRole("button", { name: "Exercise help" })).toBeInTheDocument();
  });

  it("can move without the chat's materials, into a new project", async () => {
    const user = await openWorkspace();
    await user.click(within(menu()).getByRole("button", { name: "Actions for Exercise help" }));
    await user.click(screen.getByRole("menuitem", { name: "Move to project…" }));
    const dialog = screen.getByRole("dialog", { name: "Move to project" });
    await user.click(await within(dialog).findByRole("radio", { name: "New project" }));
    await user.type(within(dialog).getByLabelText("Project name"), "Exercises");
    await user.click(within(dialog).getByRole("checkbox", { name: /Also add/ }));
    await user.click(within(dialog).getByRole("button", { name: "Move" }));

    expect(await screen.findByText("Chat moved to Exercises.")).toBeInTheDocument();
    const created = backend.projects.find((item) => item.name === "Exercises");
    expect(backend.moved).toEqual([{ id: "s-free", body: { project_id: created.id, add_materials: false } }]);
    expect(created.lectureIds).toEqual([]);
  });

  it("removes a chat from its project; it keeps a copy of the materials", async () => {
    const user = await openWorkspace("/workspace?chat=s-trees");
    await screen.findByRole("heading", { level: 1, name: "Decision trees" });
    await user.click(within(within(menu()).getByRole("list", { name: "Chats in Machine Learning" })).getByRole("button", { name: "Actions for Decision trees" }));
    await user.click(screen.getByRole("menuitem", { name: "Remove from project" }));

    expect(await screen.findByText("Chat removed from Machine Learning. It keeps a copy of the materials.")).toBeInTheDocument();
    expect(within(menu()).getByRole("heading", { name: "Materials in this chat" })).toBeInTheDocument();
    expect(within(menu()).getByRole("button", { name: "Open KI 02 Classification Part1 beside the chat" })).toBeInTheDocument();
    expect(within(menu()).getByRole("button", { name: "Decision trees" })).toBeInTheDocument();
    expect(backend.sessions.find((item) => item.id === "s-trees")).toMatchObject({ projectId: null, lectureIds: [KI02.id] });
  });
});

describe("all projects", () => {
  // The names on the cards, in their order.
  const cardNames = () => [...screen.getByRole("list", { name: "Projects" }).querySelectorAll(".projects__name")].map((name) => name.textContent);

  it("loads every page of projects, so all of them show as cards", async () => {
    install({
      projects: Array.from({ length: 35 }, (_, index) => ({
        id: `p-${index}`,
        name: `Course ${String(index + 1).padStart(2, "0")}`,
        updated_at: daysAgo(index),
      })),
      sessions: [],
    });
    const user = await openWorkspace("/workspace/projects");
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Projects" })).getAllByRole("listitem")).toHaveLength(35));
    expect(cardNames()[0]).toBe("Course 01");
    expect(cardNames().at(-1)).toBe("Course 35");
    // Two pages were read (30 + 5); there is no page navigation.
    expect(api.history.get.filter((request) => request.url === "/student_profile/projects" && request.params?.page_size === 30).map((request) => request.params.page)).toEqual(
      expect.arrayContaining([1, 2])
    );
    expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();

    await user.click(within(screen.getByRole("list", { name: "Projects" })).getByRole("button", { name: /^Course 35/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Course 35" })).toBeInTheDocument();
  });

  it("shows each project as a card with its last activity, title on the left and the tools on the right", async () => {
    install({
      projects: [
        { id: "p-ml", name: "Machine Learning", lectureIds: [KI02.id], updated_at: hoursAgo(22) },
        { id: "p-old", name: "Old course", updated_at: daysAgo(9) },
      ],
    });
    await openWorkspace("/workspace/projects");
    const grid = await screen.findByRole("list", { name: "Projects" });
    expect(grid).toHaveClass("projects__grid");
    const [ml, old] = within(grid).getAllByRole("listitem");
    expect(ml).toHaveTextContent("Machine Learning");
    expect(ml).toHaveTextContent("22 hours ago");
    expect(ml).toHaveTextContent("2 chats · 1 material");
    expect(old).toHaveTextContent(activityDate(daysAgo(9)));
    expect(old).toHaveTextContent("0 chats · 0 materials");

    const head = screen.getByRole("heading", { level: 1, name: "Projects" }).closest(".projects__head");
    expect(within(head).getByRole("button", { name: "Search projects" })).toBeInTheDocument();
    expect(within(head).getByRole("button", { name: "Sort projects: Last active" })).toBeInTheDocument();
    expect(within(head).getByRole("button", { name: "New project" })).toHaveClass("btn--primary");
    // 2 columns, 1 on narrow screens.
    expect(projectsCss).toMatch(/\.projects__grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    expect(projectsCss).toMatch(/@media \(max-width: 640px\) \{\s*\.projects__grid \{\s*grid-template-columns: minmax\(0, 1fr\)/);
  });

  it("filters the cards by name while typing; Escape clears and closes the search", async () => {
    const user = await openWorkspace("/workspace/projects");
    await screen.findByRole("list", { name: "Projects" });
    const searchButton = screen.getByRole("button", { name: "Search projects" });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();

    await user.click(searchButton);
    const search = screen.getByRole("searchbox", { name: "Search projects" });
    expect(search).toHaveFocus();
    await user.type(search, "COURSE");
    expect(cardNames()).toEqual(["Old course", "Older course"]);

    await user.type(search, " xyz");
    expect(screen.queryByRole("list", { name: "Projects" })).not.toBeInTheDocument();
    expect(screen.getByText("No projects match “COURSE xyz”.")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(cardNames()).toEqual(["Machine Learning", "Linear Algebra", "Old course", "Older course"]);
    expect(screen.getByRole("button", { name: "Search projects" })).toHaveFocus();
  });

  it("sorts the cards by last activity (default) or by name", async () => {
    const user = await openWorkspace("/workspace/projects");
    await screen.findByRole("list", { name: "Projects" });
    expect(cardNames()).toEqual(["Machine Learning", "Linear Algebra", "Old course", "Older course"]);

    await user.click(screen.getByRole("button", { name: "Sort projects: Last active" }));
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Last active", "Name (A–Z)"]);
    await user.click(screen.getByRole("menuitem", { name: "Name (A–Z)" }));
    expect(cardNames()).toEqual(["Linear Algebra", "Machine Learning", "Old course", "Older course"]);
    expect(screen.getByRole("button", { name: "Sort projects: Name (A–Z)" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sort projects: Name (A–Z)" }));
    await user.click(screen.getByRole("menuitem", { name: "Last active" }));
    expect(cardNames()).toEqual(["Machine Learning", "Linear Algebra", "Old course", "Older course"]);
  });

  it("offers Rename and Delete in a card's ⋯, shown on hover or focus", async () => {
    const user = await openWorkspace("/workspace/projects");
    const grid = await screen.findByRole("list", { name: "Projects" });
    const card = within(grid).getAllByRole("listitem")[1];
    const more = within(card).getByRole("button", { name: "More actions for Linear Algebra" });
    // Hidden with a mouse until the card is hovered or focused (or its list is open).
    expect(projectsCss).toMatch(/\.projects__more > \.icon-btn \{\s*opacity: 0;/);
    expect(projectsCss).toMatch(
      /\.projects__card:hover \.projects__more > \.icon-btn,\s*\.projects__card:focus-within \.projects__more > \.icon-btn,\s*\.projects__more > \.icon-btn\[aria-expanded="true"\] \{\s*opacity: 1;/
    );
    expect(projectsCss).toMatch(/\.projects__card:hover,\s*\.projects__card:focus-within,\s*\.projects__card:has\(\.menu__list\) \{\s*background: var\(--bg-sunken\)/);

    // Only the actions the app has: rename and delete.
    await user.click(more);
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual(["Rename project", "Delete project"]);
    await user.click(screen.getByRole("menuitem", { name: "Rename project" }));
    const field = within(screen.getByRole("dialog", { name: "Rename project" })).getByLabelText("Project name");
    await user.clear(field);
    await user.type(field, "Linear Algebra II{Enter}");
    await waitFor(() => expect(cardNames()).toContain("Linear Algebra II"));
    expect(backend.projects.find((item) => item.id === "p-la").name).toBe("Linear Algebra II");
    // Opening ⋯ didn't open the project.
    expect(screen.getByRole("heading", { level: 1, name: "Projects" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "More actions for Old course" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete project" }));
    const dialog = screen.getByRole("dialog", { name: "Delete project?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete project" }));
    await waitFor(() => expect(cardNames()).not.toContain("Old course"));
    expect(backend.projects.some((item) => item.id === "p-old")).toBe(false);
  });

  it("invites to create the first project", async () => {
    install({ projects: [], sessions: [] });
    const user = userEvent.setup();
    renderApp("/workspace/projects");
    expect(await screen.findByRole("heading", { name: "No projects yet" })).toBeInTheDocument();
    const empty = screen.getByRole("heading", { name: "No projects yet" }).closest(".chat__empty");
    await user.click(within(empty).getByRole("button", { name: "New project" }));
    expect(screen.getByRole("dialog", { name: "New project" })).toBeInTheDocument();
  });
});
