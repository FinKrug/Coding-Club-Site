// Dates in club time (Neumont is in Utah). Used for meeting countdowns
// and for unlocking each week's challenges at midnight Utah time, no
// matter where the visitor or the server is.

export const CLUB_TIME_ZONE = "America/Denver";
const DAY_MS = 24 * 60 * 60 * 1000;

// Today's date in club time, as "YYYY-MM-DD".
export function clubToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: CLUB_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// "2026-10-05" + 7 -> "2026-10-12" (plain calendar math, no time zones)
export function addDays(iso, days) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day) + days * DAY_MS).toISOString().slice(0, 10);
}

// Day of the week for "YYYY-MM-DD": 0 = Sunday ... 6 = Saturday.
export function dayOfWeek(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

// The Monday on or before "YYYY-MM-DD" (club weeks run Monday to Sunday).
export function mondayOf(iso) {
  return addDays(iso, -((dayOfWeek(iso) + 6) % 7));
}

// Midnight at the start of "YYYY-MM-DD" in club time, as a Date. Handles
// daylight saving (Utah is 6 or 7 hours behind UTC).
export function clubMidnight(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, day);
  const clock = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: CLUB_TIME_ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
    })
      .formatToParts(new Date(guess))
      .map((p) => [p.type, p.value])
  );
  const asIfUtc = Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute);
  return new Date(guess + (guess - asIfUtc));
}
