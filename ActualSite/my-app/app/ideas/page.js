import Link from "next/link";
import { getSession } from "@/lib/session";
import {
  DESCRIPTION_MAX,
  IDEA_CATEGORIES,
  IDEA_FILTERS,
  IDEAS_PER_DAY,
  TITLE_MAX,
  categoryLabel,
  countIdeas,
  listIdeas,
  statusLabel,
} from "@/lib/ideas";
import { IDEA_POINTS } from "@/lib/pointsRules.mjs";
import IdeaForm from "@/components/IdeaForm";
import IdeaVote from "@/components/IdeaVote";

export const metadata = {
  title: "Ideas — Neumont Coding Club",
};

export const dynamic = "force-dynamic";

const FILTER_LABELS = { open: "Open", done: "Done", declined: "Declined", all: "All" };

export default async function IdeasPage({ searchParams }) {
  const { filter: requestedFilter, sort: requestedSort } = await searchParams;
  const filter = IDEA_FILTERS[requestedFilter] ? requestedFilter : "open";
  const sort = requestedSort === "new" ? "new" : "top";
  const session = await getSession();

  if (!session) {
    return (
      <div className="container ideas-page">
        <section className="hero">
          <span className="eyebrow">Ideas board</span>
          <h1>
            Help build the <span className="accent">site</span>
          </h1>
          <p>
            Club members post ideas for the website, vote on the ones they want most, and our developers build them.
          </p>
        </section>
        <p className="lb-empty">
          <Link href="/login?returnTo=/ideas">Sign in</Link> to see the ideas and share your own.
        </p>
      </div>
    );
  }

  let ideas = null;
  let counts = null;
  try {
    [ideas, counts] = await Promise.all([listIdeas({ filter, sort, viewerId: session.userId }), countIdeas()]);
  } catch (error) {
    console.error("Failed to load ideas:", error);
  }

  const href = (next) => {
    const params = new URLSearchParams();
    const f = next.filter ?? filter;
    const s = next.sort ?? sort;
    if (f !== "open") params.set("filter", f);
    if (s !== "top") params.set("sort", s);
    const query = params.toString();
    return `/ideas${query ? `?${query}` : ""}`;
  };
  const here = href({});

  return (
    <div className="container ideas-page">
      <section className="hero">
        <span className="eyebrow">Ideas board</span>
        <h1>
          Help build the <span className="accent">site</span>
        </h1>
        <p>
          Got an idea for the website or a challenge you&apos;d like to see? Post it here and vote for the ones you
          want most. Developers pick from the top of the list, and if your idea makes it onto the site you can earn
          +{IDEA_POINTS} points or a rubber duck.
        </p>
      </section>

      <div className="ideas-layout">
        <section className="ideas-list">
          <nav className="lb-tabs" aria-label="Which ideas">
            {Object.keys(IDEA_FILTERS).map((key) => (
              <Link
                key={key}
                href={href({ filter: key })}
                className={`lb-tab${filter === key ? " active" : ""}`}
                aria-current={filter === key ? "page" : undefined}
              >
                {FILTER_LABELS[key]}
                {counts ? ` (${counts[key]})` : ""}
              </Link>
            ))}
          </nav>
          <p className="ideas-sort">
            Sort:{" "}
            <Link href={href({ sort: "top" })} className={sort === "top" ? "active" : ""}>
              Most votes
            </Link>{" "}
            ·{" "}
            <Link href={href({ sort: "new" })} className={sort === "new" ? "active" : ""}>
              Newest
            </Link>
          </p>

          {!ideas ? (
            <p className="lb-empty">Couldn&apos;t load ideas right now. Try again in a bit.</p>
          ) : ideas.length === 0 ? (
            <p className="lb-empty">
              {filter === "open" ? "No open ideas yet. Be the first to share one!" : "Nothing here yet."}
            </p>
          ) : (
            <ul className="idea-cards">
              {ideas.map((idea) => (
                <li key={idea.id} className="idea-card">
                  <IdeaVote idea={idea} returnTo={here} />
                  <div className="idea-card-body">
                    <Link href={`/ideas/${idea.id}`} className="idea-card-title">
                      {idea.title}
                    </Link>
                    <div className="idea-card-meta">
                      <span className={`idea-status status-${idea.status}`}>{statusLabel(idea.status)}</span>
                      <span>{categoryLabel(idea.category)}</span>
                      <span>
                        by {idea.author}
                        {idea.isMine ? " (you)" : ""}
                      </span>
                      <span>
                        {new Date(idea.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                      </span>
                    </div>
                    {idea.statusNote && <p className="idea-card-note">{idea.statusNote}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="account-card ideas-new" id="new">
          <span className="account-card-label">Share an idea</span>
          <IdeaForm categories={IDEA_CATEGORIES} titleMax={TITLE_MAX} descriptionMax={DESCRIPTION_MAX} />
          <p className="account-card-note">
            Up to {IDEAS_PER_DAY} ideas a day. Other members see your first name and last initial.
          </p>
        </aside>
      </div>
    </div>
  );
}
