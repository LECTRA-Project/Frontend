import { afterEach, describe, expect, it } from "vitest";

import { setCurrentLanguage } from "../../i18n/i18n.js";
import { relativeActivity } from "./projectText.js";

// Tuesday 17 Nov 2026, 12:00 local time.
const NOW = new Date(2026, 10, 17, 12, 0);
const before = (minutes) => new Date(NOW.getTime() - minutes * 60 * 1000).toISOString();

describe("relativeActivity", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("says how long ago a recent activity was", () => {
    expect(relativeActivity(before(0.5), NOW)).toBe("just now");
    expect(relativeActivity(before(1), NOW)).toBe("1 minute ago");
    expect(relativeActivity(before(5), NOW)).toBe("5 minutes ago");
    expect(relativeActivity(before(60), NOW)).toBe("1 hour ago");
    expect(relativeActivity(before(22 * 60), NOW)).toBe("22 hours ago");
  });

  it("says yesterday for the day before today, else the short date", () => {
    expect(relativeActivity(new Date(2026, 10, 16, 9, 0).toISOString(), NOW)).toBe("yesterday");
    expect(relativeActivity(new Date(2026, 10, 15, 23, 0).toISOString(), NOW)).toBe("15 Nov");
    expect(relativeActivity(new Date(2025, 10, 8, 10, 0).toISOString(), NOW)).toBe("8 Nov 2025");
  });

  it("counts a time slightly in the future as now, and ignores an invalid one", () => {
    expect(relativeActivity(new Date(NOW.getTime() + 5000).toISOString(), NOW)).toBe("just now");
    expect(relativeActivity("not a date", NOW)).toBe("");
  });

  it("speaks German in German", () => {
    setCurrentLanguage("de");
    expect(relativeActivity(before(0.5), NOW)).toBe("gerade eben");
    expect(relativeActivity(before(22 * 60), NOW)).toBe("vor 22 Stunden");
    expect(relativeActivity(new Date(2026, 10, 16, 9, 0).toISOString(), NOW)).toBe("gestern");
    expect(relativeActivity(new Date(2026, 10, 15, 9, 0).toISOString(), NOW)).toBe("15. Nov.");
  });
});
