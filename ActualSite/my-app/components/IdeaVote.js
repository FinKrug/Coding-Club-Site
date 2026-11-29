// The ▲ vote button on the ideas board. A plain form, so it works without
// JavaScript: POST /api/ideas/[id]/vote, then back to `returnTo`.

export default function IdeaVote({ idea, returnTo }) {
  return (
    <form action={`/api/ideas/${idea.id}/vote`} method="post" className="idea-vote">
      <input type="hidden" name="returnTo" value={returnTo} />
      <button
        type="submit"
        className={`idea-vote-button${idea.youVoted ? " voted" : ""}`}
        aria-pressed={idea.youVoted}
        title={idea.youVoted ? "Take back your vote" : "Vote for this idea"}
      >
        <span aria-hidden="true">▲</span>
        <span className="idea-vote-count">{idea.votes}</span>
        <span className="sr-only">{idea.youVoted ? "votes, you voted. Click to take back your vote" : "votes. Click to vote"}</span>
      </button>
    </form>
  );
}
