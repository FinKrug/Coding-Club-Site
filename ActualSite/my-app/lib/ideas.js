import { ObjectId } from "mongodb";
import { withDb } from "@/lib/mongodb";
import { invalidate } from "@/lib/cache";
import { displayName } from "@/lib/leaderboard";
import { IDEA_POINTS } from "@/lib/pointsRules.mjs";

// The ideas board (/ideas): members post ideas for the site, vote on each
// other's, and developers move them through New -> Planned -> In progress
// -> Done (or Declined). When an idea ships, a developer can reward its
// author with points or a rubber duck.
//
// Records:
//   ideas      { authorId, title, description, category, status, statusNote,
//                votes, createdAt, updatedAt, reward }
//   ideaVotes  one per (idea, member), unique index
//   bonuses    "idea:<ideaId>" when the reward is points (counts on the leaderboard)
//   prizes     "duck:idea:<ideaId>" when the reward is a rubber duck
//
// Developers are users with role "dev": `npm run role -- add <email>`.
//
// Server-only.

export const IDEA_CATEGORIES = [
  { key: "feature", label: "Site feature" },
  { key: "challenge", label: "Challenge idea" },
  { key: "bug", label: "Bug" },
];

export const IDEA_STATUSES = [
  { key: "new", label: "New" },
  { key: "planned", label: "Planned" },
  { key: "in-progress", label: "In progress" },
  { key: "done", label: "Done" },
  { key: "declined", label: "Declined" },
  { key: "removed", label: "Removed (hidden)", devOnly: true },
];

export const IDEA_FILTERS = {
  open: ["new", "planned", "in-progress"],
  done: ["done"],
  declined: ["declined"],
  all: ["new", "planned", "in-progress", "done", "declined"],
};

export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 2000;
export const NOTE_MAX = 300;
export const IDEAS_PER_DAY = 3;

const DUPLICATE_KEY = 11000;

export function categoryLabel(key) {
  return IDEA_CATEGORIES.find((c) => c.key === key)?.label || "Idea";
}

export function statusLabel(key) {
  return IDEA_STATUSES.find((s) => s.key === key)?.label || "New";
}

function toObjectId(id) {
  try {
    return new ObjectId(String(id));
  } catch {
    return null;
  }
}

// True if this user is a developer (can change statuses and hand out prizes).
export async function isDev(userId) {
  if (!userId) return false;
  const user = await withDb((db) =>
    db.collection("users").findOne({ _id: new ObjectId(userId) }, { projection: { role: 1 } })
  );
  return user?.role === "dev";
}

// Adds names and the viewer's votes to idea documents.
async function decorate(db, ideas, viewerId) {
  if (!ideas.length) return [];
  const authorIds = [...new Set(ideas.map((i) => String(i.authorId)))].map((id) => new ObjectId(id));
  const [authors, votes] = await Promise.all([
    db.collection("users").find({ _id: { $in: authorIds } }, { projection: { name: 1 } }).toArray(),
    viewerId
      ? db
          .collection("ideaVotes")
          .find({ userId: new ObjectId(viewerId), ideaId: { $in: ideas.map((i) => i._id) } }, { projection: { ideaId: 1 } })
          .toArray()
      : [],
  ]);
  const names = new Map(authors.map((a) => [String(a._id), displayName(a.name)]));
  const voted = new Set(votes.map((v) => String(v.ideaId)));
  return ideas.map((idea) => ({
    id: String(idea._id),
    title: idea.title,
    description: idea.description,
    category: idea.category,
    status: idea.status,
    statusNote: idea.statusNote || "",
    votes: idea.votes || 0,
    createdAt: idea.createdAt,
    updatedAt: idea.updatedAt,
    reward: idea.reward || null,
    author: names.get(String(idea.authorId)) || "Member",
    isMine: Boolean(viewerId && String(idea.authorId) === String(viewerId)),
    youVoted: voted.has(String(idea._id)),
  }));
}

// filter: a key of IDEA_FILTERS. sort: "top" (most votes) or "new".
export async function listIdeas({ filter = "open", sort = "top", viewerId = null } = {}) {
  const statuses = IDEA_FILTERS[filter] || IDEA_FILTERS.open;
  const order = sort === "new" ? { createdAt: -1 } : { votes: -1, createdAt: -1 };
  return withDb(async (db) => {
    const ideas = await db
      .collection("ideas")
      .find({ status: { $in: statuses } })
      .sort(order)
      .limit(200)
      .toArray();
    return decorate(db, ideas, viewerId);
  });
}

// How many ideas are in each filter, for the tab labels.
export async function countIdeas() {
  const rows = await withDb((db) =>
    db
      .collection("ideas")
      .aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
      .toArray()
  );
  const byStatus = new Map(rows.map((r) => [r._id, r.count]));
  return Object.fromEntries(
    Object.entries(IDEA_FILTERS).map(([key, statuses]) => [key, statuses.reduce((n, s) => n + (byStatus.get(s) || 0), 0)])
  );
}

// One idea, or null. Removed ideas are only shown to developers.
export async function getIdea(id, { viewerId = null, dev = false } = {}) {
  const _id = toObjectId(id);
  if (!_id) return null;
  return withDb(async (db) => {
    const idea = await db.collection("ideas").findOne({ _id });
    if (!idea || (idea.status === "removed" && !dev)) return null;
    return (await decorate(db, [idea], viewerId))[0];
  });
}

// Returns { id } or { error } (a message to show the member).
export async function createIdea({ userId, title, description, category }) {
  const cleanTitle = String(title || "").trim().replace(/\s+/g, " ");
  const cleanDescription = String(description || "").trim().replace(/\r\n/g, "\n");
  const cleanCategory = IDEA_CATEGORIES.some((c) => c.key === category) ? category : "feature";
  if (cleanTitle.length < 4) return { error: "Give your idea a short title (at least 4 characters)." };
  if (cleanTitle.length > TITLE_MAX) return { error: `Keep the title under ${TITLE_MAX} characters.` };
  if (cleanDescription.length < 10) return { error: "Add a sentence or two describing the idea." };
  if (cleanDescription.length > DESCRIPTION_MAX) return { error: `Keep the description under ${DESCRIPTION_MAX} characters.` };

  const authorId = new ObjectId(userId);
  return withDb(async (db) => {
    const ideas = db.collection("ideas");
    const recent = await ideas.countDocuments({
      authorId,
      createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
    });
    if (recent >= IDEAS_PER_DAY) {
      return { error: `You can post ${IDEAS_PER_DAY} ideas a day. Try again tomorrow, or vote on other ideas!` };
    }
    const now = new Date();
    const result = await ideas.insertOne({
      authorId,
      title: cleanTitle,
      description: cleanDescription,
      category: cleanCategory,
      status: "new",
      statusNote: "",
      votes: 1,
      createdAt: now,
      updatedAt: now,
      reward: null,
    });
    // Your own idea starts with your vote.
    await db.collection("ideaVotes").insertOne({ ideaId: result.insertedId, userId: authorId, votedAt: now }).catch(() => {});
    return { id: String(result.insertedId) };
  });
}

// Adds the member's vote, or takes it back if they'd already voted.
// Returns true if they now have a vote on it.
export async function toggleVote({ ideaId, userId }) {
  const _id = toObjectId(ideaId);
  if (!_id) return false;
  const voter = new ObjectId(userId);
  return withDb(async (db) => {
    const ideas = db.collection("ideas");
    const idea = await ideas.findOne({ _id, status: { $in: IDEA_FILTERS.all } }, { projection: { _id: 1 } });
    if (!idea) return false;
    const votes = db.collection("ideaVotes");
    try {
      await votes.insertOne({ ideaId: _id, userId: voter, votedAt: new Date() });
      await ideas.updateOne({ _id }, { $inc: { votes: 1 } });
      return true;
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) throw error;
    }
    const removed = await votes.deleteOne({ ideaId: _id, userId: voter });
    if (removed.deletedCount) await ideas.updateOne({ _id }, { $inc: { votes: -1 } });
    return false;
  });
}

// Developers only (check isDev first). reward: "none" | "points" | "duck",
// only used when the status is "done", and only once per idea.
// Returns { ok, rewarded: null | "points" | "duck", error? }
export async function updateIdeaStatus({ ideaId, status, note, reward = "none", devId }) {
  const _id = toObjectId(ideaId);
  if (!_id) return { ok: false, error: "Idea not found." };
  if (!IDEA_STATUSES.some((s) => s.key === status)) return { ok: false, error: "Pick a status." };
  const statusNote = String(note || "").trim().slice(0, NOTE_MAX);

  return withDb(async (db) => {
    const ideas = db.collection("ideas");
    const idea = await ideas.findOne({ _id });
    if (!idea) return { ok: false, error: "Idea not found." };
    await ideas.updateOne(
      { _id },
      { $set: { status, statusNote, updatedAt: new Date(), updatedBy: new ObjectId(devId) } }
    );

    if (status !== "done" || !["points", "duck"].includes(reward)) return { ok: true, rewarded: null };

    // Claim the reward slot so it's only given once, even with two devs clicking.
    const claimed = await ideas.findOneAndUpdate(
      { _id, reward: null },
      { $set: { reward: { kind: reward, points: reward === "points" ? IDEA_POINTS : 0, awardedAt: new Date(), awardedBy: new ObjectId(devId) } } },
      { returnDocument: "after" }
    );
    if (!claimed) return { ok: true, rewarded: null, error: "This idea's author was already rewarded." };

    try {
      if (reward === "points") {
        await db.collection("bonuses").insertOne({
          userId: idea.authorId,
          key: `idea:${ideaId}`,
          kind: "idea",
          ideaId: _id,
          points: IDEA_POINTS,
          awardedAt: new Date(),
        });
        await db.collection("users").updateOne({ _id: idea.authorId }, { $inc: { points: IDEA_POINTS } });
        invalidate("leaderboard:");
      } else {
        await db.collection("prizes").insertOne({
          userId: idea.authorId,
          key: `duck:idea:${ideaId}`,
          kind: "rubber-duck",
          reason: `Your idea "${idea.title}" made it onto the site`,
          earnedAt: new Date(),
          handedOutAt: null,
        });
      }
    } catch (error) {
      if (error.code !== DUPLICATE_KEY) {
        await ideas.updateOne({ _id }, { $set: { reward: null } }).catch(() => {});
        throw error;
      }
    }
    return { ok: true, rewarded: reward };
  });
}

// Developers only: rubber ducks to hand out (and recently handed out ones).
// Returns [{ id, name, email, reason, earnedAt, handedOutAt }]
export async function listPrizes({ includeHandedOut = false } = {}) {
  return withDb(async (db) => {
    const prizes = await db
      .collection("prizes")
      .find(includeHandedOut ? {} : { handedOutAt: null })
      .sort({ earnedAt: 1 })
      .limit(300)
      .toArray();
    const ids = [...new Set(prizes.map((p) => String(p.userId)))].map((id) => new ObjectId(id));
    const users = ids.length
      ? await db.collection("users").find({ _id: { $in: ids } }, { projection: { name: 1, email: 1 } }).toArray()
      : [];
    const byId = new Map(users.map((u) => [String(u._id), u]));
    return prizes.map((p) => ({
      id: String(p._id),
      name: byId.get(String(p.userId))?.name || "Member",
      email: byId.get(String(p.userId))?.email || "",
      reason: p.reason,
      earnedAt: p.earnedAt,
      handedOutAt: p.handedOutAt,
    }));
  });
}

// handedOut: true marks it given, false undoes that.
export async function setPrizeHandedOut({ prizeId, handedOut, devId }) {
  const _id = toObjectId(prizeId);
  if (!_id) return false;
  const result = await withDb((db) =>
    db
      .collection("prizes")
      .updateOne(
        { _id },
        { $set: handedOut ? { handedOutAt: new Date(), handedOutBy: new ObjectId(devId) } : { handedOutAt: null } }
      )
  );
  return result.matchedCount > 0;
}
