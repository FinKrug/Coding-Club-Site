import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { IDEA_STATUSES, NOTE_MAX, categoryLabel, getIdea, isDev, statusLabel } from "@/lib/ideas";
import { IDEA_POINTS } from "@/lib/pointsRules.mjs";
import IdeaVote from "@/components/IdeaVote";

export const metadata = {
  title: "Idea — Neumont Coding Club",
};

export const dynamic = "force-dynamic";

const DEV_ERRORS = {
  forbidden: "Only developers can change an idea's status.",
  invalid: "That didn't save. Pick a status and try again.",
  "already-rewarded": "Status saved. This idea's author had already been rewarded, so nothing extra was given.",
  failed: "Couldn't save that just now. Please try again.",
};

export default async function IdeaPage({ params, searchParams }) {
  const { id } = await params;
  const { posted, saved, rewarded, devError } = await searchParams;
  const session = await getSession();
  if (!session) {
    return (
      <div className="container ideas-page">
        <p className="lb-empty">
          <Link href={`/login?returnTo=/ideas/${id}`}>Sign in</Link> to see this idea.
        </p>
      </div>
    );
  }

  let dev = false;
  let idea = null;
  try {
    dev = await isDev(session.userId);
    idea = await getIdea(id, { viewerId: session.userId, dev });
  } catch (error) {
    console.error("Failed to load idea:", error);
    return (
      <div className="container ideas-page">
        <p className="lb-empty">Couldn&apos;t load this idea right now. Try again in a bit.</p>
      </div>
    );
  }
  if (!idea) notFound();

  const paragraphs = idea.description.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

  return (
    <div className="container ideas-page idea-detail">
      <p className="idea-back">
        <Link href="/ideas">← All ideas</Link>
      </p>

      {posted && <p className="points-banner earned">Your idea is up! Share it with the club so people can vote.</p>}

      <div className="idea-card idea-card-large">
        <IdeaVote idea={idea} returnTo={`/ideas/${idea.id}`} />
        <div className="idea-card-body">
          <h1 className="idea-title">{idea.title}</h1>
          <div className="idea-card-meta">
            <span className={`idea-status status-${idea.status}`}>{statusLabel(idea.status)}</span>
            <span>{categoryLabel(idea.category)}</span>
            <span>
              by {idea.author}
              {idea.isMine ? " (you)" : ""}
            </span>
            <span>
              {new Date(idea.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
            </span>
          </div>
          {paragraphs.map((paragraph, index) => (
            <p key={index} className="idea-description">
              {paragraph}
            </p>
          ))}
          {idea.statusNote && (
            <p className="idea-card-note">
              <strong>From the developers:</strong> {idea.statusNote}
            </p>
          )}
          {idea.reward && (
            <p className="idea-reward">
              {idea.reward.kind === "duck"
                ? "🦆 This idea earned its author a rubber duck."
                : `★ This idea earned its author +${idea.reward.points} points.`}
            </p>
          )}
        </div>
      </div>

      {dev && (
        <div className="account-card idea-dev" id="dev">
          <span className="account-card-label">Developer controls</span>
          {saved && (
            <p className="account-card-note idea-dev-saved">
              Saved.
              {rewarded === "points" ? ` ${idea.author} got +${IDEA_POINTS} points.` : ""}
              {rewarded === "duck" ? ` ${idea.author} has a rubber duck waiting (see Prizes).` : ""}
            </p>
          )}
          {devError && <p className="account-card-note account-error">{DEV_ERRORS[devError] || DEV_ERRORS.failed}</p>}
          <form action={`/api/ideas/${idea.id}/status`} method="post" className="idea-form">
            <label className="auth-field">
              <span>Status</span>
              <select name="status" defaultValue={idea.status}>
                {IDEA_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="auth-field">
              <span>Note to members (optional)</span>
              <textarea
                name="note"
                rows={2}
                maxLength={NOTE_MAX}
                defaultValue={idea.statusNote}
                placeholder='e.g. "Planned for next quarter" or why it was declined'
              />
            </label>
            {idea.reward ? (
              <p className="account-card-note">
                Already rewarded ({idea.reward.kind === "duck" ? "rubber duck" : `+${idea.reward.points} points`}).
              </p>
            ) : (
              <label className="auth-field">
                <span>Reward the author when marking Done</span>
                <select name="reward" defaultValue="none">
                  <option value="none">No reward</option>
                  <option value="points">+{IDEA_POINTS} points</option>
                  <option value="duck">Rubber duck</option>
                </select>
                <small>Only used when the status is Done, and only once per idea.</small>
              </label>
            )}
            <button type="submit" className="btn-primary">
              Save
            </button>
          </form>
          <p className="account-card-note">
            <Link href="/dev/prizes">Prizes to hand out →</Link>
          </p>
        </div>
      )}
    </div>
  );
}
