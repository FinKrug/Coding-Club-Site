import { ObjectId } from "mongodb";
import { withDb } from "@/lib/mongodb";
import { cached } from "@/lib/cache";
import { LANGUAGE_LIST } from "@/lib/judge/languageList.mjs";
import { addDays, clubMidnight, clubToday, mondayOf } from "@/lib/clubTime";
import { shortDate } from "@/lib/pointsRules.mjs";

// The leaderboard ranks members by points EARNED (solves + achievements +
// bonuses), worked out from the records rather than users.points. That way
// spending points in the shop never drops anyone down the board, and "this
// week" can count only what was earned since Monday.
//
// What other members see: first name + last initial, points, challenges
// solved and languages used. Never emails. Members can hide themselves
// from the Account page (users.hideFromLeaderboard).
//
// Server-only.

export const LEADERBOARD_SIZE = 50;
// How long a cached leaderboard is reused. A new solve clears it right away
// on the Worker that handled it; other Workers catch up within this time.
const BOARD_TTL_MS = 60 * 1000;

// "Finley Krug" -> "Finley K."   "Finley" -> "Finley"
export function displayName(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "Member";
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

// Midnight on Monday of the current club week (Utah time), as a Date.
export function startOfWeek(now = new Date()) {
  return clubMidnight(mondayOf(clubToday(now)));
}

// "Nov 23 – 29" (or "Nov 30 – Dec 6") for the current club week.
export function weekRange(now = new Date()) {
  const monday = mondayOf(clubToday(now));
  const sunday = addDays(monday, 6);
  const start = shortDate(monday);
  const end = shortDate(sunday);
  return start.split(" ")[0] === end.split(" ")[0] ? `${start} – ${end.split(" ")[1]}` : `${start} – ${end}`;
}

// period: "all" or "week". viewerId: the signed-in member (or null).
// Returns {
//   rows: [{ rank, name, points, challenges, languages, isYou }]  (top 50)
//   you:  your row if you're ranked below the top 50, else null
//   youHidden: true if you've hidden yourself
//   ranked: how many members are on the board
// }
export async function getLeaderboard({ period = "all", viewerId = null } = {}) {
  const since = period === "week" ? startOfWeek() : null;
  // The ranking is the same for everyone, so it's cached (lib/cache.js).
  // Only the "You" marker below depends on who's looking.
  const { ranked, hiddenIds } = await cached(
    `leaderboard:${since ? since.toISOString() : "all"}`,
    BOARD_TTL_MS,
    () => loadRanking(since)
  );

  const viewer = viewerId ? String(viewerId) : null;
  const youHidden = Boolean(viewer && hiddenIds.includes(viewer));
  const all = ranked.map(({ userId, ...row }) => ({ ...row, isYou: userId === viewer }));

  const rows = all.slice(0, LEADERBOARD_SIZE);
  const you = all.slice(LEADERBOARD_SIZE).find((row) => row.isYou) || null;
  return { rows, you, youHidden, ranked: all.length };
}

// Builds the full ranking straight from the database (no viewer involved).
// Returns { ranked: [{ rank, userId, name, points, challenges, languages }], hiddenIds: [userId] }
async function loadRanking(since) {
  const solveMatch = { awarded: { $ne: false }, ...(since && { solvedAt: { $gte: since } }) };
  const achievementMatch = since ? { unlockedAt: { $gte: since } } : {};
  const bonusMatch = since ? { awardedAt: { $gte: since } } : {};

  const { solveTotals, achievementTotals, users } = await withDb(async (db) => {
    const solvesColl = db.collection("solves");
    const [byChallenge, byLanguage, achievementTotals, bonusTotals] = await Promise.all([
      // Points and number of different challenges solved, per member.
      solvesColl
        .aggregate([
          { $match: solveMatch },
          { $group: { _id: { userId: "$userId", challengeId: "$challengeId" }, points: { $sum: "$points" } } },
          { $group: { _id: "$_id.userId", points: { $sum: "$points" }, challenges: { $sum: 1 } } },
        ])
        .toArray(),
      // Number of different languages used, per member.
      solvesColl
        .aggregate([
          { $match: solveMatch },
          { $group: { _id: { userId: "$userId", languageId: "$languageId" } } },
          { $group: { _id: "$_id.userId", languages: { $sum: 1 } } },
        ])
        .toArray(),
      db
        .collection("achievements")
        .aggregate([{ $match: achievementMatch }, { $group: { _id: "$userId", points: { $sum: "$points" } } }])
        .toArray(),
      // Streaks, weekly sweeps and shipped ideas.
      db
        .collection("bonuses")
        .aggregate([{ $match: bonusMatch }, { $group: { _id: "$userId", points: { $sum: "$points" } } }])
        .toArray(),
    ]);
    const languageCounts = new Map(byLanguage.map((t) => [String(t._id), t.languages]));
    const solveTotals = byChallenge.map((t) => ({ ...t, languages: languageCounts.get(String(t._id)) || 0 }));
    const ids = [...new Set([...solveTotals, ...achievementTotals, ...bonusTotals].map((t) => String(t._id)))].map(
      (id) => new ObjectId(id)
    );
    const users = ids.length
      ? await db
          .collection("users")
          .find({ _id: { $in: ids } }, { projection: { name: 1, hideFromLeaderboard: 1, createdAt: 1 } })
          .toArray()
      : [];
    return { solveTotals, achievementTotals: [...achievementTotals, ...bonusTotals], users };
  });

  const byUser = new Map();
  const entry = (id) => {
    const key = String(id);
    if (!byUser.has(key)) byUser.set(key, { userId: key, points: 0, challenges: 0, languages: 0 });
    return byUser.get(key);
  };
  for (const t of solveTotals) {
    const e = entry(t._id);
    e.points += t.points || 0;
    e.challenges = t.challenges;
    e.languages = t.languages;
  }
  for (const t of achievementTotals) entry(t._id).points += t.points || 0;

  const userInfo = new Map(users.map((u) => [String(u._id), u]));
  const hiddenIds = users.filter((u) => u.hideFromLeaderboard).map((u) => String(u._id));

  const board = [...byUser.values()]
    .filter((e) => e.points > 0 && userInfo.has(e.userId) && !userInfo.get(e.userId).hideFromLeaderboard)
    .sort(
      (a, b) =>
        b.points - a.points ||
        b.challenges - a.challenges ||
        new Date(userInfo.get(a.userId).createdAt || 0) - new Date(userInfo.get(b.userId).createdAt || 0)
    );

  // Equal points share a rank: 1, 2, 2, 4.
  let rank = 0;
  const ranked = board.map((e, index) => {
    if (index === 0 || e.points !== board[index - 1].points) rank = index + 1;
    return {
      rank,
      userId: e.userId,
      name: displayName(userInfo.get(e.userId).name),
      points: e.points,
      challenges: e.challenges,
      languages: e.languages,
    };
  });

  return { ranked, hiddenIds };
}

// For a challenge page: how many members have solved it, and the first few
// to do so (earliest passing Submit in any language).
// Returns { solvers, first: [{ name, language, solvedAt }] }
export async function getChallengeSolvers(challengeId, count = 5) {
  return cached(`solvers:${challengeId}:${count}`, BOARD_TTL_MS, () => loadChallengeSolvers(challengeId, count));
}

async function loadChallengeSolvers(challengeId, count) {
  return withDb(async (db) => {
    const solves = await db
      .collection("solves")
      .find(
        { challengeId, awarded: { $ne: false } },
        { projection: { _id: 0, userId: 1, languageId: 1, solvedAt: 1 } }
      )
      .sort({ solvedAt: 1, _id: 1 })
      .toArray();

    const firstByUser = new Map();
    for (const solve of solves) {
      const key = String(solve.userId);
      if (!firstByUser.has(key)) firstByUser.set(key, solve);
    }
    const earliest = [...firstByUser.values()];
    const users = earliest.length
      ? await db
          .collection("users")
          .find(
            { _id: { $in: earliest.slice(0, count * 3).map((s) => s.userId) } },
            { projection: { name: 1, hideFromLeaderboard: 1 } }
          )
          .toArray()
      : [];
    const userInfo = new Map(users.map((u) => [String(u._id), u]));

    const first = earliest
      .filter((s) => userInfo.has(String(s.userId)) && !userInfo.get(String(s.userId)).hideFromLeaderboard)
      .slice(0, count)
      .map((s) => ({
        name: displayName(userInfo.get(String(s.userId)).name),
        language: LANGUAGE_LIST.find((l) => l.id === s.languageId)?.name || "?",
        solvedAt: s.solvedAt,
      }));
    return { solvers: firstByUser.size, first };
  });
}
