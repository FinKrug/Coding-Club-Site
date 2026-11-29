// The rules for earning points, kept free of database code so the browser
// (challenge pages, the editor) and the tests can use them too. The code
// that actually awards points is lib/points.js.
//
// Points are a weekly check-in, not something you can farm in one sitting:
//
// 1. A challenge pays points only during its week: from its release day
//    through the following 6 days (Monday to Sunday for "Week N"
//    challenges), Utah time. After that it's still open for practice and
//    counts toward badges, but pays 0. Challenges with no release date
//    (e.g. the club fair one) always pay.
// 2. One payout per challenge. The language sets how much (multipliers in
//    lib/judge/languageList.mjs). Re-solving it that week in a language
//    worth more tops you up to that language's amount; it never pays twice.
// 3. "Learned <language>" achievements (+25) only unlock from a solve that
//    week, and at most one per challenge, so it's up to 3 a week.
// 4. Weekly check-in: your first points of a week earn a streak bonus,
//    +5 per week in a row (capped at +25). Skip a week and it starts over.
// 5. Weekly sweep: solve every challenge of a week (during that week) for +15.
// 6. Badges: finishing every challenge of a week, whenever you do it, earns
//    that week's "Week complete" badge (no points). Every few completed
//    weeks earns a rubber duck, handed out at club meetings.

import { addDays, mondayOf } from "./clubTime.js";
import { releaseDateOf } from "./challengeSchedule.js";

export const POINTS_WEEK_DAYS = 7;
export const STREAK_STEP = 5; // +5 per week in a row...
export const STREAK_CAP = 25; // ...up to +25
export const SWEEP_BONUS = 15;
export const SWEEP_MIN_CHALLENGES = 2; // a week needs at least this many challenges to have a sweep
export const WEEKS_PER_DUCK = 3; // a rubber duck for every 3 completed weeks. 0 turns ducks off.
export const IDEA_POINTS = 50; // what a dev can award when someone's idea ships (lib/ideas.js)

// The days a challenge pays points: { start, end } ("YYYY-MM-DD", both
// included), or null if it always pays.
export function pointsWindow(challenge, settings) {
  const start = releaseDateOf(challenge, settings);
  return start ? { start, end: addDays(start, POINTS_WEEK_DAYS - 1) } : null;
}

// Does a solve on `today` ("YYYY-MM-DD", club time) earn points?
export function earnsPoints(challenge, today, settings) {
  const window = pointsWindow(challenge, settings);
  return !window || (today >= window.start && today <= window.end);
}

// The club week a challenge belongs to, as its Monday ("YYYY-MM-DD"), or
// null for challenges with no release date. Used for streaks, sweeps and
// badges, so it keeps working across quarters (week numbers restart, the
// dates don't).
export function weekOf(challenge, settings) {
  const date = releaseDateOf(challenge, settings);
  return date ? mondayOf(date) : null;
}

// How many points re-solving in a language worth `worth` adds when the
// member's best so far on this challenge is `best`.
export function topUp(worth, best = 0) {
  return Math.max(0, Math.round(worth) - Math.round(best || 0));
}

// Bonus for checking in on the `streak`th week in a row (1 = first week).
export function streakBonus(streak) {
  return Math.min(STREAK_STEP * Math.max(1, streak), STREAK_CAP);
}

// challenges (released ones) -> Map(week Monday -> [challengeId]), oldest
// week first. Challenges with no release date are left out.
export function groupByWeek(challenges, settings) {
  const weeks = new Map();
  for (const challenge of challenges) {
    const week = weekOf(challenge, settings);
    if (!week) continue;
    if (!weeks.has(week)) weeks.set(week, []);
    weeks.get(week).push(challenge.id);
  }
  return new Map([...weeks.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
}

// The latest week before `week` that had challenges, or null. Weeks with
// no challenges (breaks between quarters) don't break a streak.
export function previousWeek(week, weeks) {
  let previous = null;
  for (const candidate of weeks.keys()) {
    if (candidate < week && (!previous || candidate > previous)) previous = candidate;
  }
  return previous;
}

// Weeks whose every challenge is in `solvedIds` (a Set). Returns week Mondays.
export function completedWeeks(weeks, solvedIds) {
  return [...weeks.entries()]
    .filter(([, ids]) => ids.length > 0 && ids.every((id) => solvedIds.has(id)))
    .map(([week]) => week);
}

// How many rubber ducks `completed` finished weeks are worth.
export function ducksFor(completed) {
  return WEEKS_PER_DUCK > 0 ? Math.floor(completed / WEEKS_PER_DUCK) : 0;
}

// "2026-11-23" -> "Nov 23"
export function shortDate(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
  });
}

// What to call a week: its challenges' label if it has one ("Week 4"),
// otherwise "Week of Nov 23".
export function weekLabel(week, name = null) {
  return name && /^\s*week\s+\d+\s*$/i.test(name) ? name.trim() : `Week of ${shortDate(week)}`;
}
