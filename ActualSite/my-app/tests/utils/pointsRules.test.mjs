import test from "node:test";
import assert from "node:assert/strict";
import {
  completedWeeks,
  ducksFor,
  earnsPoints,
  groupByWeek,
  pointsWindow,
  previousWeek,
  streakBonus,
  topUp,
  weekLabel,
  weekOf,
  WEEKS_PER_DUCK,
} from "../../lib/pointsRules.mjs";
import { clubMidnight, mondayOf } from "../../lib/clubTime.js";

const settings = { week1Start: "2026-10-05" };

test("pointsRules - a challenge pays only during its week", () => {
  const week3 = { id: 9, week: "Week 3" }; // Mon Oct 19
  assert.deepEqual(pointsWindow(week3, settings), { start: "2026-10-19", end: "2026-10-25" });
  assert.equal(earnsPoints(week3, "2026-10-18", settings), false); // not out yet
  assert.equal(earnsPoints(week3, "2026-10-19", settings), true); // Monday
  assert.equal(earnsPoints(week3, "2026-10-25", settings), true); // Sunday
  assert.equal(earnsPoints(week3, "2026-10-26", settings), false); // next Monday: practice
});

test("pointsRules - own releaseDate wins, no date always pays", () => {
  const thursday = { id: 1, week: "Week 1", releaseDate: "2026-11-05" };
  assert.deepEqual(pointsWindow(thursday, settings), { start: "2026-11-05", end: "2026-11-11" });
  assert.equal(weekOf(thursday, settings), "2026-11-02");
  const fair = { id: 3, week: "Club Fair" };
  assert.equal(pointsWindow(fair, settings), null);
  assert.equal(earnsPoints(fair, "2030-01-01", settings), true);
  assert.equal(weekOf(fair, settings), null);
});

test("pointsRules - top-ups pay only the difference", () => {
  assert.equal(topUp(10, 0), 10); // first solve, Python
  assert.equal(topUp(15, 10), 5); // then Rust (1.5x)
  assert.equal(topUp(13, 15), 0); // then C++: worth less, nothing
  assert.equal(topUp(15, 15), 0); // then Go: same, nothing
});

test("pointsRules - streak bonus grows +5 a week up to +25", () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 10].map(streakBonus), [5, 10, 15, 20, 25, 25, 25]);
});

test("pointsRules - weeks, previous week across a break, completed weeks", () => {
  const challenges = [
    { id: 1, week: "Week 1" },
    { id: 2, week: "Week 1" },
    { id: 3, week: "Club Fair" },
    { id: 4, week: "Week 2" },
    { id: 5, week: "Week 5" }, // weeks 3-4 were a break
  ];
  const weeks = groupByWeek(challenges, settings);
  assert.deepEqual([...weeks.keys()], ["2026-10-05", "2026-10-12", "2026-11-02"]);
  assert.deepEqual(weeks.get("2026-10-05"), [1, 2]);
  assert.equal(previousWeek("2026-11-02", weeks), "2026-10-12"); // the break doesn't end a streak
  assert.equal(previousWeek("2026-10-05", weeks), null);
  assert.deepEqual(completedWeeks(weeks, new Set([1, 2, 5])), ["2026-10-05", "2026-11-02"]);
  assert.deepEqual(completedWeeks(weeks, new Set([1, 4])), ["2026-10-12"]);
});

test("pointsRules - ducks and labels", () => {
  assert.equal(ducksFor(WEEKS_PER_DUCK - 1), 0);
  assert.equal(ducksFor(WEEKS_PER_DUCK), WEEKS_PER_DUCK > 0 ? 1 : 0);
  assert.equal(weekLabel("2026-10-19", "Week 3"), "Week 3");
  assert.equal(weekLabel("2026-10-19", "Club Fair"), "Week of Oct 19");
});

test("clubTime - mondayOf and clubMidnight", () => {
  assert.equal(mondayOf("2026-11-29"), "2026-11-23"); // Sunday
  assert.equal(mondayOf("2026-11-23"), "2026-11-23"); // Monday
  assert.equal(mondayOf("2026-11-01"), "2026-10-26"); // across a month
  assert.equal(clubMidnight("2026-11-23").toISOString(), "2026-11-23T07:00:00.000Z"); // MST
  assert.equal(clubMidnight("2026-07-06").toISOString(), "2026-07-06T06:00:00.000Z"); // MDT
});
