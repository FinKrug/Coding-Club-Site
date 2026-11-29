import { ObjectId } from "mongodb";
import { withDb } from "@/lib/mongodb";
import { invalidate } from "@/lib/cache";
import { listChallenges } from "@/lib/challenges";
import { clubToday, mondayOf } from "@/lib/clubTime";
import { pointsFor } from "@/lib/judge/languageList.mjs";
import { getAchievement, learnedLanguageKey } from "@/lib/achievements.mjs";
import {
  SWEEP_BONUS,
  SWEEP_MIN_CHALLENGES,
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
} from "@/lib/pointsRules.mjs";

// Awards points for a passing Submit. The rules (what pays, when, and how
// much) are explained at the top of lib/pointsRules.mjs; this file applies
// them to the database.
//
// Records (all with unique indexes from scripts/setup-db.mjs, which is what
// stops double-awarding even if someone double-clicks Submit):
//   solves            one per (user, challenge, language). `points` is what
//                     that solve added: the full amount, a top-up, or 0
//                     (practice, or a language not worth more).
//   challengeCredits  one per (user, challenge): `best`, the most that
//                     challenge has paid them. Only exists for solves made
//                     during the challenge's points week.
//   achievements      one per (user, key), e.g. "learned-rust"
//   bonuses           one per (user, key): "streak:<week>", "sweep:<week>",
//                     "idea:<ideaId>"
//   prizes            one per (user, key): rubber ducks to hand out
// users.points is a running total of solves + achievements + bonuses;
// `npm run points:recalc` rebuilds it if it ever drifts.
//
// Server-only.

const DUPLICATE_KEY = 11000;

// Inserts a document whose unique index might already have it. Returns
// true if this call created it.
async function insertOnce(collection, doc) {
  try {
    await collection.insertOne(doc);
    return true;
  } catch (error) {
    if (error.code === DUPLICATE_KEY) return false;
    throw error;
  }
}

// Raises the member's best payout on a challenge to `worth` and returns
// what it was before (0 if this is their first credited solve), atomically,
// so two submissions at once can't both be paid in full.
async function raiseCredit(credits, filter, worth, week) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const before = await credits.findOneAndUpdate(
        filter,
        { $max: { best: worth }, $setOnInsert: { week, firstAt: new Date() } },
        { upsert: true, returnDocument: "before" }
      );
      return { existed: Boolean(before), best: before?.best ?? 0 };
    } catch (error) {
      // Two first solves at once can both try to create the record; the
      // loser just tries again and finds it.
      if (error.code !== DUPLICATE_KEY || attempt >= 2) throw error;
    }
  }
}

export async function awardSolve({ userId, challenge: raw, languageId }) {
  // Same default as lib/challenges.js: no week label means "Week 1".
  const challenge = { ...raw, week: raw.week ? String(raw.week) : "Week 1" };
  const userObjectId = new ObjectId(userId);
  const key = { userId: userObjectId, challengeId: challenge.id, languageId };
  // Released challenges, for streaks, sweeps and "Week complete" badges.
  const released = await listChallenges();
  const weeks = groupByWeek(released);

  return withDb(async (db) => {
    const solves = db.collection("solves");
    const credits = db.collection("challengeCredits");
    const achievements = db.collection("achievements");
    const bonuses = db.collection("bonuses");
    const prizes = db.collection("prizes");
    const users = db.collection("users");

    // 1. Record the solve. A duplicate means it was solved in this language before.
    await insertOnce(solves, { ...key, points: 0, awarded: false, solvedAt: new Date() });

    // 2. Claim it. Only one request can flip awarded false -> true, so
    //    everything below runs once per (challenge, language). A solve whose
    //    points failed to save last time gets another go here.
    const claimed = await solves.findOneAndUpdate(
      { ...key, awarded: false },
      { $set: { awarded: true } },
      { returnDocument: "after" }
    );
    if (!claimed) {
      const user = await users.findOne({ _id: userObjectId });
      return { awarded: 0, bonus: 0, achievements: [], bonuses: [], prizes: [], alreadySolved: true, total: user?.points ?? null };
    }

    const today = clubToday(claimed.solvedAt);
    const week = weekOf(challenge);
    const window = pointsWindow(challenge);
    const paying = earnsPoints(challenge, today);
    const worth = pointsFor(challenge.points, languageId);

    let awarded = 0;
    let previousBest = 0;
    let creditExisted = false;
    const unlocked = []; // achievements
    const extras = []; // bonuses
    const undo = []; // how to roll back if saving the total fails

    if (paying) {
      // 3. One payout per challenge: pay the difference between this
      //    language's worth and the best they've been paid for it.
      const filter = { userId: userObjectId, challengeId: challenge.id };
      const before = await raiseCredit(credits, filter, worth, week);
      creditExisted = before.existed;
      previousBest = before.best;
      awarded = topUp(worth, previousBest);
      if (awarded > 0) {
        await solves.updateOne({ _id: claimed._id }, { $set: { points: awarded } });
        undo.push(() =>
          before.existed
            ? credits.updateOne({ ...filter, best: worth }, { $set: { best: before.best } })
            : credits.deleteOne({ ...filter, best: worth })
        );
      }

      // 4. "Learned <language>": at most one per challenge, so it's up to 3 a week.
      const learned = getAchievement(learnedLanguageKey(languageId));
      if (learned) {
        const alreadyHere = await achievements.countDocuments(
          { userId: userObjectId, challengeId: challenge.id, key: /^learned-/ },
          { limit: 1 }
        );
        if (
          !alreadyHere &&
          (await insertOnce(achievements, {
            userId: userObjectId,
            key: learned.key,
            points: learned.points,
            challengeId: challenge.id,
            languageId,
            unlockedAt: new Date(),
          }))
        ) {
          unlocked.push({ key: learned.key, title: learned.title, points: learned.points });
          undo.push(() => achievements.deleteOne({ userId: userObjectId, key: learned.key }));
        }
      }

      // 5. Weekly check-in and sweep, on the first credited solve of a challenge.
      if (week && !creditExisted) {
        const streakKey = `streak:${week}`;
        const hasStreak = await bonuses.countDocuments({ userId: userObjectId, key: streakKey }, { limit: 1 });
        if (!hasStreak) {
          const last = previousWeek(week, weeks);
          const lastStreak = last ? await bonuses.findOne({ userId: userObjectId, key: `streak:${last}` }) : null;
          const streak = (lastStreak?.streak || 0) + 1;
          const bonus = { key: streakKey, kind: "streak", week, streak, points: streakBonus(streak) };
          if (await insertOnce(bonuses, { userId: userObjectId, ...bonus, awardedAt: new Date() })) {
            extras.push({
              ...bonus,
              title: streak > 1 ? `${streak}-week streak` : "Weekly check-in",
            });
            undo.push(() => bonuses.deleteOne({ userId: userObjectId, key: streakKey }));
          }
        }

        const weekIds = weeks.get(week) || [];
        if (weekIds.length >= SWEEP_MIN_CHALLENGES) {
          const earned = await credits.countDocuments({
            userId: userObjectId,
            challengeId: { $in: weekIds },
            best: { $gt: 0 },
          });
          const sweepKey = `sweep:${week}`;
          if (earned >= weekIds.length) {
            const bonus = { key: sweepKey, kind: "sweep", week, points: SWEEP_BONUS };
            if (await insertOnce(bonuses, { userId: userObjectId, ...bonus, awardedAt: new Date() })) {
              extras.push({ ...bonus, title: "Weekly sweep" });
              undo.push(() => bonuses.deleteOne({ userId: userObjectId, key: sweepKey }));
            }
          }
        }
      }
    }

    // 6. Badges and rubber ducks, from every solve (practice included).
    let weekCompleted = null;
    const earnedPrizes = [];
    if (week) {
      const solvedIds = new Set(
        (
          await solves
            .find({ userId: userObjectId, awarded: { $ne: false } }, { projection: { _id: 0, challengeId: 1 } })
            .toArray()
        ).map((s) => s.challengeId)
      );
      const done = completedWeeks(weeks, solvedIds);
      if (done.includes(week)) {
        // Is this the solve that finished it? Only if they hadn't solved
        // this challenge in another language already.
        const earlier = await solves.countDocuments(
          { userId: userObjectId, challengeId: challenge.id, _id: { $ne: claimed._id }, awarded: { $ne: false } },
          { limit: 1 }
        );
        if (!earlier) weekCompleted = { week, title: `${weekLabel(week, challenge.week)} complete` };
      }
      for (let n = 1; n <= ducksFor(done.length); n += 1) {
        const prize = {
          key: `duck:weeks-${n * WEEKS_PER_DUCK}`,
          kind: "rubber-duck",
          reason: `Completed ${n * WEEKS_PER_DUCK} weeks of challenges`,
        };
        if (await insertOnce(prizes, { userId: userObjectId, ...prize, earnedAt: new Date(), handedOutAt: null })) {
          earnedPrizes.push({ key: prize.key, title: "Rubber duck", reason: prize.reason });
        }
      }
    }

    // 7. Add the points. If that fails, undo the claim and everything above
    //    so the next Submit tries again.
    const bonus = unlocked.reduce((sum, a) => sum + a.points, 0) + extras.reduce((sum, b) => sum + b.points, 0);
    try {
      const user =
        awarded + bonus > 0
          ? await users.findOneAndUpdate(
              { _id: userObjectId },
              { $inc: { points: awarded + bonus } },
              { returnDocument: "after" }
            )
          : await users.findOne({ _id: userObjectId });
      invalidate("leaderboard:");
      invalidate(`solvers:${challenge.id}:`);
      return {
        awarded,
        bonus,
        achievements: unlocked,
        bonuses: extras,
        prizes: earnedPrizes,
        weekCompleted,
        practice: !paying,
        pointsEnd: window?.end ?? null,
        worth,
        best: paying ? Math.max(previousBest, worth) : null,
        previousBest,
        alreadySolved: false,
        total: user?.points ?? null,
      };
    } catch (error) {
      await solves.updateOne({ _id: claimed._id }, { $set: { awarded: false, points: 0 } }).catch(() => {});
      for (const step of undo.reverse()) await Promise.resolve(step()).catch(() => {});
      throw error;
    }
  });
}

// All of a member's solves: which languages they've solved each challenge
// in, and which languages they've used at all.
// Returns { byChallenge: Map(challengeId -> [languageId]), languages: Set(languageId) }
export async function getSolveSummary(userId) {
  const solves = await withDb((db) =>
    db
      .collection("solves")
      .find({ userId: new ObjectId(userId) }, { projection: { _id: 0, challengeId: 1, languageId: 1 } })
      .toArray()
  );
  const byChallenge = new Map();
  const languages = new Set();
  for (const solve of solves) {
    if (!byChallenge.has(solve.challengeId)) byChallenge.set(solve.challengeId, []);
    byChallenge.get(solve.challengeId).push(solve.languageId);
    languages.add(solve.languageId);
  }
  return { byChallenge, languages };
}

// Which languages a user has solved each challenge in.
// Returns a Map: challengeId -> [languageId, ...]
export async function getSolvedLanguages(userId) {
  return (await getSolveSummary(userId)).byChallenge;
}

// What the editor needs to label each language on one challenge page:
//   best           most this challenge has paid them (0 if nothing yet)
//   learned        languages whose "Learned" achievement they have
//   learnedHere    true if this challenge already unlocked a Learned achievement
export async function getChallengeProgress(userId, challengeId) {
  const userObjectId = new ObjectId(userId);
  const [credit, learned] = await withDb((db) =>
    Promise.all([
      db.collection("challengeCredits").findOne({ userId: userObjectId, challengeId }),
      db
        .collection("achievements")
        .find({ userId: userObjectId, key: /^learned-/ }, { projection: { _id: 0, languageId: 1, challengeId: 1 } })
        .toArray(),
    ])
  );
  return {
    best: credit?.best ?? 0,
    learned: learned.map((a) => a.languageId),
    learnedHere: learned.some((a) => a.challengeId === challengeId),
  };
}

// A member's unlocked achievements, newest first: [{ key, points, unlockedAt }]
export async function getAchievements(userId) {
  return withDb((db) =>
    db
      .collection("achievements")
      .find({ userId: new ObjectId(userId) }, { projection: { _id: 0, key: 1, points: 1, unlockedAt: 1 } })
      .sort({ unlockedAt: -1 })
      .toArray()
  );
}

// Everything the Account page shows about weekly play:
//   streak  { count, active, atRisk }  active = checked in this week;
//           atRisk = streak from last week that ends unless they solve
//           something this week
//   weeks   [{ week, label, total, solved, complete }], newest first
//   ducks   [{ key, reason, earnedAt, handedOutAt }]
//   nextDuck  completed weeks still needed for the next duck (null if ducks are off)
export async function getWeeklyStatus(userId) {
  const userObjectId = new ObjectId(userId);
  const released = await listChallenges();
  const weeks = groupByWeek(released);
  const names = new Map();
  for (const challenge of released) {
    const week = weekOf(challenge);
    if (week && !names.has(week)) names.set(week, challenge.week);
  }

  const [solved, streaks, ducks] = await withDb((db) =>
    Promise.all([
      db
        .collection("solves")
        .find({ userId: userObjectId, awarded: { $ne: false } }, { projection: { _id: 0, challengeId: 1 } })
        .toArray(),
      db
        .collection("bonuses")
        .find({ userId: userObjectId, kind: "streak" }, { projection: { _id: 0, week: 1, streak: 1 } })
        .toArray(),
      db
        .collection("prizes")
        .find({ userId: userObjectId }, { projection: { _id: 0, key: 1, reason: 1, earnedAt: 1, handedOutAt: 1 } })
        .sort({ earnedAt: -1 })
        .toArray(),
    ])
  );

  const solvedIds = new Set(solved.map((s) => s.challengeId));
  const streakByWeek = new Map(streaks.map((s) => [s.week, s.streak]));
  const thisWeek = [...weeks.keys()].filter((w) => w <= mondayOf(clubToday())).pop() || null;
  let streak = { count: 0, active: false, atRisk: false };
  if (thisWeek && streakByWeek.has(thisWeek)) {
    streak = { count: streakByWeek.get(thisWeek), active: true, atRisk: false };
  } else if (thisWeek) {
    const last = previousWeek(thisWeek, weeks);
    if (last && streakByWeek.has(last)) streak = { count: streakByWeek.get(last), active: false, atRisk: true };
  }

  const weekRows = [...weeks.entries()]
    .map(([week, ids]) => {
      const done = ids.filter((id) => solvedIds.has(id)).length;
      return { week, label: weekLabel(week, names.get(week)), total: ids.length, solved: done, complete: done === ids.length };
    })
    .reverse();
  const completed = weekRows.filter((w) => w.complete).length;
  const nextDuck = WEEKS_PER_DUCK > 0 ? WEEKS_PER_DUCK - (completed % WEEKS_PER_DUCK) : null;

  return { streak, weeks: weekRows, ducks, nextDuck };
}
