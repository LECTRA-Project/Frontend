import { fireEvent, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { setCurrentLanguage } from "../../i18n/i18n.js";
import { makeToken, mockApi, ok, renderApp, saveToken, TEST_USER } from "../../test/helpers.jsx";
import {
  isNewStudent,
  lastActivityText,
  minutesText,
  pagesTotalText,
  scoreChangeText,
  streakText,
  studyChangeText,
  weekChangeText,
  weekdayDateLabel,
} from "./overviewText.js";

/*
  Statistics → Overall, against a mocked GET /api/stats/overview: the five cards with their
  values and second lines, real zeros and "—", the streak and last-activity wording, the
  loading, error and new-student states, and a page without sample data.
*/
const token = makeToken();
const HOUR = 3600000;

const OVERVIEW = {
  lectures: 3,
  pages_read: 214,
  pages_total: 340,
  chats: 14,
  questions_asked: 87,
  exams_taken: 12,
  questions_answered: 58,
  average_score_percent: 68,
  correct_percent: 61,
  study_days: 9,
  current_streak: 5,
  last_activity_at: new Date().toISOString(),
};

const NEW_STUDENT = {
  lectures: 0,
  pages_read: 0,
  pages_total: 0,
  chats: 0,
  questions_asked: 0,
  exams_taken: 0,
  questions_answered: 0,
  average_score_percent: null,
  correct_percent: null,
  study_days: 0,
  current_streak: 0,
  last_activity_at: null,
};

const COMPLETION = { lectures: [], overall_percent: 0, weights: { reading: 70, exam: 30 } };

async function overviewSection() {
  return screen.findByRole("region", { name: "Overall" });
}

const CHANGES = {
  exams: { this_week: 5, last_week: 2 },
  pages_read: { this_week: 40, last_week: 40 },
  questions_asked: { this_week: 3, last_week: 9 },
  average_score: { points: -4, weeks: 4 },
};

/* The change line of the card with this label (arrow and words), or null. */
function changeLine(section, label) {
  const term = within(section).getByText(label, { selector: "dt" });
  return term.parentElement.querySelector(".overview__change")?.textContent ?? null;
}

/* The card with this label: { value, note } as text. */
function card(section, label) {
  const term = within(section).getByText(label, { selector: "dt" });
  const [value, note] = term.parentElement.querySelectorAll("dd");
  return { value: value.textContent, note: note.textContent, element: term.parentElement };
}

describe("overview cards on the Statistics page", () => {
  let api;

  beforeEach(() => {
    api = mockApi();
    api.onGet("/users/me").reply(200, ok(TEST_USER));
    api.onGet("/stats/completion").reply(200, ok(COMPLETION));
    saveToken(token);
  });

  afterEach(() => api.restore());

  it("shows the six numbers with their second lines", async () => {
    api.onGet("/stats/overview").reply(200, ok(OVERVIEW));
    renderApp("/statistics");

    const section = await overviewSection();
    await within(section).findByText("Exams taken");
    const labels = [...section.querySelectorAll("dt")].map((term) => term.textContent);
    expect(labels).toEqual(["Exams taken", "Average score", "Pages read", "Study streak", "Questions asked", "Study time"]);

    expect(card(section, "Exams taken")).toMatchObject({ value: "12", note: "58 questions answered" });
    expect(card(section, "Average score")).toMatchObject({ value: "68%", note: "61% of answers correct" });
    expect(card(section, "Pages read")).toMatchObject({ value: "214", note: "of 340 pages in your materials" });
    expect(card(section, "Study streak")).toMatchObject({ value: "5 days", note: "Last activity today" });
    expect(card(section, "Questions asked")).toMatchObject({ value: "87", note: "in 14 chats" });
    // A backend without study time: 0 min, no chart.
    expect(card(section, "Study time")).toMatchObject({ value: "0 min", note: "reading this week" });
    expect(within(section).queryByRole("figure")).not.toBeInTheDocument();
    expect(api.history.get.filter((request) => request.url === "/stats/overview")).toHaveLength(1);
  });

  it("shows real zeros once something was done, and a dash without a graded exam", async () => {
    api.onGet("/stats/overview").reply(
      200,
      ok({
        ...NEW_STUDENT,
        lectures: 1,
        pages_total: 12,
        chats: 1,
        study_days: 1,
        current_streak: 1,
        last_activity_at: new Date(Date.now() - 24 * HOUR).toISOString(),
      })
    );
    renderApp("/statistics");

    const section = await overviewSection();
    await within(section).findByText("Exams taken");
    expect(card(section, "Exams taken")).toMatchObject({ value: "0", note: "No exam submitted yet" });
    expect(card(section, "Pages read")).toMatchObject({ value: "0", note: "of 12 pages in your materials" });
    expect(card(section, "Study streak")).toMatchObject({ value: "1 day", note: "Last activity yesterday" });
    expect(card(section, "Questions asked")).toMatchObject({ value: "0", note: "in 1 chat" });

    // No average yet: a dash, read out as "no score yet".
    const average = card(section, "Average score");
    expect(average.note).toBe("No graded exam yet");
    expect(within(average.element).getByText("—")).toHaveAttribute("aria-hidden", "true");
    expect(within(average.element).getByText("no score yet")).toHaveClass("visually-hidden");
    expect(screen.queryByText("Your numbers will show here")).not.toBeInTheDocument();
  });

  it("names the day of the last activity when the streak has ended", async () => {
    const lastActivity = new Date(Date.now() - 5 * 24 * HOUR);
    api.onGet("/stats/overview").reply(
      200,
      ok({ ...OVERVIEW, current_streak: 0, chats: 0, questions_asked: 0, last_activity_at: lastActivity.toISOString() })
    );
    renderApp("/statistics");

    const section = await overviewSection();
    await within(section).findByText("Study streak");
    const date = lastActivity.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    expect(card(section, "Study streak")).toMatchObject({ value: "0 days", note: `Last activity on ${date}` });
    expect(card(section, "Questions asked")).toMatchObject({ value: "0", note: "No chats yet" });
  });

  it("shows loading first, then an error with Try again that loads again", async () => {
    let fail = true;
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    api.onGet("/stats/overview").reply(async () => {
      await gate;
      return fail ? [500, { status: false, message: "Something went wrong", data: null }] : [200, ok(OVERVIEW)];
    });
    const user = userEvent.setup();
    renderApp("/statistics");

    const section = await overviewSection();
    expect(section).toHaveAttribute("aria-busy", "true");
    expect(within(section).getByRole("status")).toHaveTextContent("Loading your overall numbers…");
    expect(section.querySelector("dl")).toBeNull();
    release();

    const alert = await within(section).findByRole("alert");
    expect(alert).toHaveTextContent("Something went wrong");
    fail = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));

    await within(section).findByText("Exams taken", { selector: "dt" });
    expect(card(section, "Exams taken").value).toBe("12");
    expect(within(section).queryByRole("alert")).not.toBeInTheDocument();
    expect(api.history.get.filter((request) => request.url === "/stats/overview")).toHaveLength(2);
  });

  it("shows a new student how to start instead of a row of zeros", async () => {
    api.onGet("/stats/overview").reply(200, ok(NEW_STUDENT));
    renderApp("/statistics");

    const section = await overviewSection();
    expect(await within(section).findByText("Your numbers will show here")).toBeInTheDocument();
    const steps = within(section).getAllByRole("listitem");
    expect(steps.map((step) => step.textContent)).toEqual([
      expect.stringContaining("Step 1: Upload a lecture"),
      expect.stringContaining("Step 2: Read it"),
      expect.stringContaining("Step 3: Take an exam"),
    ]);
    expect(steps[1]).toHaveTextContent("A page counts once it has been on screen for 2 seconds.");
    // The steps only explain; the "Upload a lecture" button was taken out.
    expect(within(section).queryByRole("link")).not.toBeInTheDocument();
    expect(within(section).queryByText("Exams taken")).not.toBeInTheDocument();
    expect(section.querySelector("dl")).toBeNull();
  });

  it("shows only real numbers: no sample data on the page", async () => {
    api.onGet("/stats/overview").reply(200, ok(OVERVIEW));
    renderApp("/statistics");

    await overviewSection();
    await screen.findByText("Exams taken");
    await screen.findByRole("region", { name: "Course completion" });
    expect(screen.queryByText(/sample data/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/illustrative/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/demo placeholders/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Overall performance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /sample scores/i })).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/sample/i);
  });

  it("says how the numbers move, with an arrow and words", async () => {
    api.onGet("/stats/overview").reply(200, ok({ ...OVERVIEW, changes: CHANGES }));
    renderApp("/statistics");
    const section = await overviewSection();
    await within(section).findByText("Exams taken");
    expect(changeLine(section, "Exams taken")).toBe("▲3 more than last week");
    expect(changeLine(section, "Average score")).toBe("▼4 points lower in 4 weeks");
    expect(changeLine(section, "Pages read")).toBe("=Same as last week");
    expect(changeLine(section, "Questions asked")).toBe("▼6 fewer than last week");
    expect(changeLine(section, "Study streak")).toBeNull();
    // The arrow is decoration: the words carry the meaning.
    expect(section.querySelector(".overview__change-arrow")).toHaveAttribute("aria-hidden", "true");
    // The card's first lines stay as they were.
    expect(card(section, "Exams taken")).toMatchObject({ value: "12", note: "58 questions answered" });
  });

  it("shows no change line without anything to compare", async () => {
    api.onGet("/stats/overview").reply(200, ok({
      ...OVERVIEW,
      average_score_percent: null,
      changes: {
        exams: { this_week: 0, last_week: 0 },
        pages_read: { this_week: 0, last_week: 0 },
        questions_asked: { this_week: 0, last_week: 0 },
        average_score: { points: 5, weeks: 4 }, // but no average to show it under
      },
    }));
    renderApp("/statistics");
    const section = await overviewSection();
    await within(section).findByText("Exams taken");
    expect(section.querySelectorAll(".overview__change")).toHaveLength(0);
  });

  it("shows no change line from a backend without changes", async () => {
    api.onGet("/stats/overview").reply(200, ok(OVERVIEW));
    renderApp("/statistics");
    const section = await overviewSection();
    await within(section).findByText("Exams taken");
    expect(section.querySelectorAll(".overview__change")).toHaveLength(0);
  });

  it("shows the study time this week and per day", async () => {
    const days = Array.from({ length: 28 }, (_, index) => ({ day: new Date(Date.UTC(2026, 9, 21 + index)).toISOString().slice(0, 10), minutes: 0 }));
    days[27].minutes = 25;
    days[20].minutes = 48;
    days[5].minutes = 12;
    api.onGet("/stats/overview").reply(200, ok({ ...OVERVIEW, study_time: { this_week_minutes: 95, last_week_minutes: 60, by_day: days } }));
    renderApp("/statistics");
    const section = await overviewSection();
    await within(section).findByText("Exams taken");
    expect(card(section, "Study time")).toMatchObject({ value: "1 h 35 min", note: "reading this week" });
    expect(changeLine(section, "Study time")).toBe("▲35 min more than last week");

    const chart = within(section).getByRole("figure", { name: "Study time per day, last 4 weeks" });
    expect(within(chart).getByRole("img")).toHaveAccessibleName(
      "Study time per day over the last 4 weeks: 1 h 25 min in all, the longest day Tue 10 Nov with 48 min."
    );
    expect(chart.querySelectorAll(".study-chart__bar")).toHaveLength(3); // no bar for a day without reading
    // Only the longest day carries its value on the chart.
    expect([...chart.querySelectorAll("svg .chart__value")].map((label) => label.textContent)).toEqual(["48 min"]);
    // The table lists the days with reading.
    const rows = within(chart).getAllByRole("row").slice(1).map((row) => row.textContent);
    expect(rows).toEqual(["Mon 26 Oct12 min", "Tue 10 Nov48 min", "Tue 17 Nov25 min"]);
    // Hovering a day names it.
    fireEvent.pointerEnter(chart.querySelectorAll(".study-chart__hit")[27]);
    expect(within(chart).getByText("Tue 17 Nov · 25 min")).toBeInTheDocument();
  });

  it("is in German when the student chose German", async () => {
    localStorage.setItem(`lectra:language:v1:${TEST_USER.id}`, "de");
    api.onGet("/stats/overview").reply(200, ok({ ...OVERVIEW, pages_read: 1214, pages_total: 1340 }));
    renderApp("/statistics");

    const section = await screen.findByRole("region", { name: "Überblick" });
    await within(section).findByText("Abgelegte Prüfungen");
    expect(card(section, "Abgelegte Prüfungen")).toMatchObject({ value: "12", note: "58 Fragen beantwortet" });
    expect(card(section, "Durchschnittsergebnis")).toMatchObject({ value: "68 %", note: "61 % der Antworten richtig" });
    expect(card(section, "Gelesene Seiten")).toMatchObject({ value: "1.214", note: "von 1.340 Seiten in deinen Materialien" });
    expect(card(section, "Lernserie")).toMatchObject({ value: "5 Tage", note: "Zuletzt aktiv: heute" });
    expect(card(section, "Gestellte Fragen")).toMatchObject({ value: "87", note: "in 14 Chats" });
  });

  it("says how the numbers move in German", async () => {
    localStorage.setItem(`lectra:language:v1:${TEST_USER.id}`, "de");
    api.onGet("/stats/overview").reply(200, ok({ ...OVERVIEW, changes: { ...CHANGES, average_score: { points: 1, weeks: 4 } } }));
    renderApp("/statistics");
    const section = await screen.findByRole("region", { name: "Überblick" });
    await within(section).findByText("Abgelegte Prüfungen");
    expect(changeLine(section, "Abgelegte Prüfungen")).toBe("▲3 mehr als letzte Woche");
    expect(changeLine(section, "Durchschnittsergebnis")).toBe("▲1 Punkt höher in 4 Wochen");
    expect(changeLine(section, "Gelesene Seiten")).toBe("=Gleich wie letzte Woche");
    expect(changeLine(section, "Gestellte Fragen")).toBe("▼6 weniger als letzte Woche");
  });
});

describe("overview texts", () => {
  beforeEach(() => setCurrentLanguage("en"));
  afterEach(() => setCurrentLanguage("en"));

  const NOW = new Date("2026-11-16T09:30:00Z");

  it("words the last activity in UTC days, like the streak", () => {
    expect(lastActivityText("2026-11-16T00:05:00+00:00", NOW)).toBe("Last activity today");
    expect(lastActivityText("2026-11-15T23:55:00+00:00", NOW)).toBe("Last activity yesterday");
    // 00:30 in Berlin on the 16th is still the 15th in UTC.
    expect(lastActivityText("2026-11-16T00:30:00+01:00", NOW)).toBe("Last activity yesterday");
    expect(lastActivityText("2026-11-12T18:00:00+00:00", NOW)).toBe("Last activity on 12 Nov");
    expect(lastActivityText("2025-12-30T18:00:00+00:00", NOW)).toBe("Last activity on 30 Dec 2025");
    // A clock a little ahead of the device's: still today.
    expect(lastActivityText("2026-11-16T09:31:00+00:00", NOW)).toBe("Last activity today");
    expect(lastActivityText(null, NOW)).toBe("No activity yet");
    expect(lastActivityText("not a date", NOW)).toBe("No activity yet");

    setCurrentLanguage("de");
    expect(lastActivityText("2026-11-15T12:00:00+00:00", NOW)).toBe("Zuletzt aktiv: gestern");
    expect(lastActivityText("2026-11-12T18:00:00+00:00", NOW)).toBe("Zuletzt aktiv am 12. Nov.");
  });

  it("counts the streak in days, and the pages of the materials", () => {
    expect(streakText(0)).toBe("0 days");
    expect(streakText(1)).toBe("1 day");
    expect(streakText(12)).toBe("12 days");
    expect(pagesTotalText(0)).toBe("No pages to read yet");
    expect(pagesTotalText(1)).toBe("of 1 page in your materials");
    setCurrentLanguage("de");
    expect(streakText(1)).toBe("1 Tag");
    expect(streakText(3)).toBe("3 Tage");
  });

  it("knows a new student: no lectures and nothing done", () => {
    expect(isNewStudent(NEW_STUDENT)).toBe(true);
    expect(isNewStudent({ ...NEW_STUDENT, chats: 1 })).toBe(false);
    expect(isNewStudent({ ...NEW_STUDENT, study_days: 1, last_activity_at: "2026-11-01T10:00:00+00:00" })).toBe(false);
    expect(isNewStudent({ ...NEW_STUDENT, exams_taken: 1 })).toBe(false);
    expect(isNewStudent(null)).toBe(false);
  });

  it("words how a weekly count and the average score moved", () => {
    expect(weekChangeText({ this_week: 1203, last_week: 3 })).toEqual({ direction: "up", text: "1,200 more than last week" });
    expect(weekChangeText({ this_week: 0, last_week: 2 })).toEqual({ direction: "down", text: "2 fewer than last week" });
    expect(weekChangeText({ this_week: 4, last_week: 4 })).toEqual({ direction: "same", text: "Same as last week" });
    expect(weekChangeText({ this_week: 0, last_week: 0 })).toBeNull();
    expect(weekChangeText(undefined)).toBeNull();
    expect(scoreChangeText({ points: 9, weeks: 4 })).toEqual({ direction: "up", text: "9 points higher in 4 weeks" });
    expect(scoreChangeText({ points: -1, weeks: 4 })).toEqual({ direction: "down", text: "1 point lower in 4 weeks" });
    expect(scoreChangeText({ points: 0, weeks: 4 })).toEqual({ direction: "same", text: "No change in 4 weeks" });
    expect(scoreChangeText(null)).toBeNull();
  });

  it("words study time in minutes and hours", () => {
    expect([0, 1, 59, 60, 95, 120, 1505].map(minutesText)).toEqual(["0 min", "1 min", "59 min", "1 h", "1 h 35 min", "2 h", "25 h 5 min"]);
    expect(studyChangeText({ this_week_minutes: 30, last_week_minutes: 90 })).toEqual({ direction: "down", text: "1 h less than last week" });
    expect(studyChangeText({ this_week_minutes: 0, last_week_minutes: 0 })).toBeNull();
    expect(studyChangeText(undefined)).toBeNull();
    expect(weekdayDateLabel("2026-11-17")).toBe("Tue 17 Nov");
    setCurrentLanguage("de");
    expect(minutesText(95)).toBe("1 Std. 35 Min.");
  });
});

