import { dateLocale, t } from "../../i18n/i18n.js";

/* Texts of the teacher's course pages. */

export function lectureCountText(count = 0) {
  return count === 1 ? t("1 lecture") : t("{count} lectures", { count });
}

export function studentCountText(count = 0) {
  return count === 1 ? t("1 student") : t("{count} students", { count });
}

/* "12 pages", "1 slide", "8 cells", "Image", or "Being read" while nothing was read yet. */
export function lectureSizeText({ source_type: type, source_count: count = 0 }) {
  if (!type) return t("Image");
  if (count === 0) return t("Being read");
  if (type === "slide") return count === 1 ? t("1 slide") : t("{count} slides", { count });
  if (type === "cell") return count === 1 ? t("1 cell") : t("{count} cells", { count });
  return count === 1 ? t("1 page") : t("{count} pages", { count });
}

/* "14 Dec 2026" */
export function joinedDateText(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(dateLocale("en-GB"), { day: "numeric", month: "short", year: "numeric" });
}
