import { dateLocale, t } from "../../i18n/i18n.js";

/* A project's or chat's last activity: "16 Nov" (German "16. Nov."), with the year when it isn't this year. */
export function activityDate(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const options = { day: "numeric", month: "short" };
  if (date.getFullYear() !== now.getFullYear()) options.year = "numeric";
  return date.toLocaleDateString(dateLocale("en-GB"), options);
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

/*
  The last activity relative to now while it is recent: "just now", "5 minutes ago", "22 hours ago",
  "yesterday" (German "gerade eben", "vor 5 Minuten", "vor 22 Stunden", "gestern"); older, the short
  date of activityDate ("17 Nov"). A time slightly in the future (clock skew) counts as now.
*/
export function relativeActivity(value, now = new Date()) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const relative = new Intl.RelativeTimeFormat(dateLocale("en-GB"), { numeric: "auto" });
  const elapsed = Math.max(0, now.getTime() - date.getTime());
  if (elapsed < MINUTE) return t("just now");
  if (elapsed < HOUR) return relative.format(-Math.floor(elapsed / MINUTE), "minute");
  if (elapsed < 24 * HOUR) return relative.format(-Math.floor(elapsed / HOUR), "hour");
  // Calendar days, so "yesterday" is the day before today (not just 24–48 hours ago).
  const day = (moment) => new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();
  if (Math.round((day(now) - day(date)) / (24 * HOUR)) === 1) return relative.format(-1, "day");
  return activityDate(date, now);
}
