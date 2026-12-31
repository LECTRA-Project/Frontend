import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { makeToken, mockApi, ok, renderApp, saveToken, TEST_USER } from "../../test/helpers.jsx";

/* The teacher's courses (LECTRA-Project/TaskGeneration#207, API from #203). */

let api;

const LECTURES = [
  { id: "l1", title: "Week 1: linear models", file_type: "application/pdf", source_type: "page", source_count: 12, position: 1 },
  { id: "l2", title: "Week 2: perceptrons", file_type: "application/pdf", source_type: "slide", source_count: 1, position: 2 },
];

function course(overrides = {}) {
  return {
    id: "c1",
    title: "Machine learning",
    description: "Weeks 1-4",
    join_code: "ABCD2345",
    lecture_count: 2,
    student_count: 1,
    created_at: "2026-12-14T09:00:00Z",
    updated_at: "2026-12-14T09:00:00Z",
    lectures: LECTURES,
    ...overrides,
  };
}

const { lectures: _lectures, ...SUMMARY } = course();
const STUDENT = { id: "s1", full_name: "Grace Hopper", email: "grace@university.edu", joined_at: "2026-12-14T10:00:00Z" };

beforeEach(() => {
  api = mockApi();
  saveToken(makeToken(1800));
  api.onGet("/users/me").reply(200, ok({ ...TEST_USER, role: "teacher" }));
});
afterEach(() => api.restore());

const body = (method, url) => JSON.parse(api.history[method].find((request) => request.url === url).data);

describe("the teacher's courses", () => {
  it("lists the courses with their lectures, students and code", async () => {
    api.onGet("/courses").reply(200, ok([SUMMARY, { ...SUMMARY, id: "c2", title: "Statistics", lecture_count: 1, student_count: 0 }]));
    renderApp("/teacher");

    const list = await screen.findByRole("list", { name: "Courses" });
    const [first, second] = within(list).getAllByRole("listitem");
    expect(within(first).getByRole("link", { name: /Machine learning/ })).toHaveAttribute("href", "/teacher/courses/c1");
    expect(first).toHaveTextContent("2 lectures · 1 student");
    expect(first).toHaveTextContent("ABCD2345");
    expect(second).toHaveTextContent("1 lecture · 0 students");
  });

  it("shows an empty state and an error", async () => {
    api.onGet("/courses").replyOnce(200, ok([]));
    const { unmount } = renderApp("/teacher");
    expect(await screen.findByRole("heading", { name: "No courses yet" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New course" })).toBeInTheDocument();
    unmount();

    api.onGet("/courses").replyOnce(500, { status: false, message: "Something went wrong. Please try again later." });
    const user = userEvent.setup();
    renderApp("/teacher");
    expect(await screen.findByRole("alert")).toHaveTextContent("Something went wrong");

    // FE-21: Try again instead of reloading the page.
    api.onGet("/courses").replyOnce(200, ok([course()]));
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Machine learning")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("makes a new course and opens it", async () => {
    api.onGet("/courses").reply(200, ok([]));
    api.onPost("/courses").reply(201, ok(course({ lectures: [], lecture_count: 0, student_count: 0 })));
    api.onGet("/courses/c1").reply(200, ok(course({ lectures: [], lecture_count: 0, student_count: 0 })));
    const user = userEvent.setup();
    const { router } = renderApp("/teacher");

    await user.click(await screen.findByRole("button", { name: "New course" }));
    const dialog = screen.getByRole("dialog", { name: "New course" });
    expect(within(dialog).getByRole("button", { name: "Create course" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Course title"), "  Machine learning ");
    await user.type(within(dialog).getByLabelText("Description (optional)"), "Weeks 1-4");
    await user.click(within(dialog).getByRole("button", { name: "Create course" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/teacher/courses/c1"));
    expect(body("post", "/courses")).toEqual({ title: "Machine learning", description: "Weeks 1-4" });
    expect(await screen.findByRole("heading", { level: 1, name: "Machine learning" })).toBeInTheDocument();
    expect(screen.getByText("No lectures yet")).toBeInTheDocument();
  });

  // FE-20: Escape, the background or X closed the dialog mid-save; the error was then lost.
  it("keeps the dialog open while saving, so a failure is shown in it", async () => {
    api.onGet("/courses").reply(200, ok([]));
    let answer;
    api.onPost("/courses").reply(() => new Promise((resolve) => (answer = resolve)));
    const user = userEvent.setup();
    const { router } = renderApp("/teacher");

    await user.click(await screen.findByRole("button", { name: "New course" }));
    const dialog = screen.getByRole("dialog", { name: "New course" });
    await user.type(within(dialog).getByLabelText("Course title"), "Machine learning");
    await user.click(within(dialog).getByRole("button", { name: "Create course" }));
    await waitFor(() => expect(answer).toBeDefined());

    await user.keyboard("{Escape}");
    expect(within(dialog).getByRole("button", { name: "Close" })).toBeDisabled();
    expect(screen.getByRole("dialog", { name: "New course" })).toBeInTheDocument();

    answer([500, { status: false, message: "Database unavailable", data: null }]);
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Database unavailable");
    expect(router.state.location.pathname).toBe("/teacher");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("edits and deletes a course from its card", async () => {
    api.onGet("/courses").reply(200, ok([SUMMARY]));
    api.onPatch("/courses/c1").reply(200, ok(course({ title: "Deep learning" })));
    api.onDelete("/courses/c1").reply(200, ok(null));
    const user = userEvent.setup();
    renderApp("/teacher");

    await user.click(await screen.findByRole("button", { name: "More actions for Machine learning" }));
    await user.click(screen.getByRole("menuitem", { name: "Edit course" }));
    const edit = screen.getByRole("dialog", { name: "Edit course" });
    const title = within(edit).getByLabelText("Course title");
    await user.clear(title);
    await user.type(title, "Deep learning");
    await user.click(within(edit).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("link", { name: /Deep learning/ })).toBeInTheDocument();
    expect(body("patch", "/courses/c1")).toEqual({ title: "Deep learning", description: "Weeks 1-4" });

    await user.click(screen.getByRole("button", { name: "More actions for Deep learning" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete course" }));
    const confirm = screen.getByRole("dialog", { name: "Delete course?" });
    expect(confirm).toHaveTextContent("Its lectures stay in your library");
    await user.click(within(confirm).getByRole("button", { name: "Delete course" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: /Deep learning/ })).not.toBeInTheDocument());
    expect(api.history.delete).toHaveLength(1);
  });
});

describe("one course", () => {
  beforeEach(() => {
    api.onGet("/courses/c1").reply(200, ok(course()));
  });

  it("shows the join code, copies it and makes a new one after a warning", async () => {
    api.onPost("/courses/c1/join-code").reply(200, ok(course({ join_code: "WXYZ6789" })));
    const user = userEvent.setup();
    renderApp("/teacher/courses/c1");

    expect(await screen.findByLabelText("Join code ABCD2345")).toHaveTextContent("ABCD2345");
    expect(document.title).toBe("Machine learning · LECTRA"); // FE-12: the course's own tab title
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(await navigator.clipboard.readText()).toBe("ABCD2345");
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New code" }));
    const dialog = screen.getByRole("dialog", { name: "Make a new code?" });
    expect(dialog).toHaveTextContent("The code ABCD2345 stops working at once");
    expect(dialog).toHaveTextContent("Students who already joined stay in the course.");
    await user.click(within(dialog).getByRole("button", { name: "Make a new code" }));
    expect(await screen.findByLabelText("Join code WXYZ6789")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("lists the lectures in order and changes the order", async () => {
    api.onPatch("/courses/c1/lectures").reply(200, ok(course({ lectures: [{ ...LECTURES[1], position: 1 }, { ...LECTURES[0], position: 2 }] })));
    const user = userEvent.setup();
    renderApp("/teacher/courses/c1");

    const list = await screen.findByRole("list", { name: "Lectures" });
    const rows = within(list).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Week 1: linear models");
    expect(rows[0]).toHaveTextContent("12 pages");
    expect(rows[1]).toHaveTextContent("1 slide");
    expect(within(rows[0]).getByRole("button", { name: "Move Week 1: linear models up" })).toBeDisabled();
    expect(within(rows[1]).getByRole("button", { name: "Move Week 2: perceptrons down" })).toBeDisabled();

    await user.click(within(rows[0]).getByRole("button", { name: "Move Week 1: linear models down" }));
    expect(body("patch", "/courses/c1/lectures")).toEqual({ lecture_ids: ["l2", "l1"] });
    await waitFor(() => expect(within(screen.getByRole("list", { name: "Lectures" })).getAllByRole("listitem")[0]).toHaveTextContent("Week 2"));
  });

  it("adds some of the teacher's uploads", async () => {
    api.onGet("/student_profile/lectures").reply(200, ok({
      lectures: [{ id: "l1", title: "Week 1: linear models" }, { id: "l3", title: "Week 3: trees" }, { id: "l4", title: "Week 4: SVMs" }],
      page: 1, page_size: 100, total: 3, total_pages: 1,
    }));
    api.onPost("/courses/c1/lectures").reply(200, ok(course({ lecture_count: 4 })));
    const user = userEvent.setup();
    renderApp("/teacher/courses/c1");

    await user.click(await screen.findByRole("button", { name: "Add lectures" }));
    const dialog = screen.getByRole("dialog", { name: "Add lectures" });
    const choices = await within(dialog).findByRole("list", { name: "Your lectures" });
    // Lectures already in the course aren't offered.
    expect(within(choices).queryByText("Week 1: linear models")).not.toBeInTheDocument();
    await user.click(within(choices).getByLabelText("Week 4: SVMs"));
    await user.click(within(choices).getByLabelText("Week 3: trees"));
    await user.click(within(dialog).getByRole("button", { name: "Add 2 lectures" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(body("post", "/courses/c1/lectures")).toEqual({ lecture_ids: ["l4", "l3"] });
  });

  // FE-22: a teacher without uploads was told all their lectures were already in the course.
  it("says so when the teacher hasn't uploaded any lectures", async () => {
    api.onGet("/student_profile/lectures").reply(200, ok({ lectures: [], page: 1, page_size: 100, total: 0, total_pages: 1 }));
    const user = userEvent.setup();
    renderApp("/teacher/courses/c1");

    await user.click(await screen.findByRole("button", { name: "Add lectures" }));
    const dialog = screen.getByRole("dialog", { name: "Add lectures" });
    expect(await within(dialog).findByText(/You haven’t uploaded any lectures yet\./)).toBeInTheDocument();
    expect(within(dialog).queryByText(/All your lectures are in this course/)).not.toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Upload a lecture in the workspace" })).toBeInTheDocument();
  });

  it("removes a lecture after asking", async () => {
    api.onDelete("/courses/c1/lectures/l1").reply(200, ok(course({ lectures: [{ ...LECTURES[1], position: 1 }], lecture_count: 1 })));
    const user = userEvent.setup();
    renderApp("/teacher/courses/c1");

    await user.click(await screen.findByRole("button", { name: "Remove Week 1: linear models from the course" }));
    const dialog = screen.getByRole("dialog", { name: "Remove lecture?" });
    expect(dialog).toHaveTextContent("Its tasks published to this course are taken back");
    await user.click(within(dialog).getByRole("button", { name: "Remove lecture" }));
    await waitFor(() => expect(screen.queryByText("Week 1: linear models")).not.toBeInTheDocument());
    expect(screen.getByText(/1 lecture ·/)).toBeInTheDocument();
  });

  it("shows the students and removes one after asking", async () => {
    api.onGet("/courses/c1/students").reply(200, ok([STUDENT]));
    api.onDelete("/courses/c1/students/s1").reply(200, ok(null));
    const user = userEvent.setup();
    renderApp("/teacher/courses/c1");

    await user.click(await screen.findByRole("tab", { name: "Students" }));
    const list = await screen.findByRole("list", { name: "Students" });
    expect(list).toHaveTextContent("Grace Hopper");
    expect(list).toHaveTextContent("grace@university.edu · joined 14 Dec 2026");

    await user.click(within(list).getByRole("button", { name: "Remove Grace Hopper from the course" }));
    const dialog = screen.getByRole("dialog", { name: "Remove student?" });
    expect(dialog).toHaveTextContent("make a new code to keep them out");
    await user.click(within(dialog).getByRole("button", { name: "Remove student" }));
    expect(await screen.findByText("No students yet")).toBeInTheDocument();
    expect(screen.getByText(/0 students/)).toBeInTheDocument();
  });

  it("moves between the tabs with the arrow keys", async () => {
    api.onGet("/courses/c1/students").reply(200, ok([]));
    const user = userEvent.setup();
    renderApp("/teacher/courses/c1");

    const lectures = await screen.findByRole("tab", { name: "Lectures" });
    expect(lectures).toHaveAttribute("aria-selected", "true");
    lectures.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Students" })).toHaveAttribute("aria-selected", "true");
    expect(await screen.findByText("No students yet")).toBeInTheDocument();
  });

  it("deletes the course from its page and goes back to the list", async () => {
    api.onDelete("/courses/c1").reply(200, ok(null));
    api.onGet("/courses").reply(200, ok([]));
    const user = userEvent.setup();
    const { router } = renderApp("/teacher/courses/c1");

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(within(screen.getByRole("dialog", { name: "Delete course?" })).getByRole("button", { name: "Delete course" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/teacher"));
  });

  it("says when the course isn't the teacher's", async () => {
    api.onGet("/courses/c9").reply(404, { status: false, message: "Course not found", data: null });
    renderApp("/teacher/courses/c9");
    expect(await screen.findByRole("heading", { name: "Course not found" })).toBeInTheDocument();
  });

  it("is not for students", async () => {
    api.onGet("/users/me").reply(200, ok({ ...TEST_USER, role: "student" }));
    const { router } = renderApp("/teacher/courses/c1");
    await waitFor(() => expect(router.state.location.pathname).toBe("/workspace"));
    expect(api.history.get.some((request) => request.url === "/courses/c1")).toBe(false);
  });
});
