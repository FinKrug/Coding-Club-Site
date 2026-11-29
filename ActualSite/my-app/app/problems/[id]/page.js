import Link from "next/link";
import { notFound } from "next/navigation";
import { getChallenge } from "@/lib/challenges";
import { getSession } from "@/lib/session";
import { getChallengeProgress, getSolveSummary } from "@/lib/points";
import { getChallengeSolvers } from "@/lib/leaderboard";
import { getRuntimeNames } from "@/lib/runtimes";
import { LANGUAGE_LIST, pointsFor } from "@/lib/judge/languageList.mjs";
import { LEARNED_LANGUAGE_POINTS } from "@/lib/achievements.mjs";
import { earnsPoints, pointsWindow, shortDate, weekLabel, weekOf } from "@/lib/pointsRules.mjs";
import { clubToday } from "@/lib/clubTime";
import CodeEditor from "@/components/CodeEditor";
import InlineText from "@/components/InlineText";
import fairInfo from "@/data/fairInfo";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }) {
  const { id } = await params;
  try {
    const problem = await getChallenge(id);
    if (problem) return { title: `${problem.title} — Neumont Coding Club` };
  } catch {
    // Fall through to the default title; the page itself reports the error.
  }
  return { title: "Challenge — Neumont Coding Club" };
}

export default async function ProblemPage({ params }) {
  const { id } = await params;

  let problem;
  try {
    problem = await getChallenge(id);
  } catch (error) {
    console.error("Failed to load challenge:", error);
    return (
      <div className="container">
        <h1>Challenge unavailable</h1>
        <p>We couldn&apos;t load this challenge right now. Please try again in a moment.</p>
      </div>
    );
  }

  if (!problem) notFound();

  // Points only during the challenge's own week (lib/pointsRules.mjs).
  const window = pointsWindow(problem);
  const paying = earnsPoints(problem, clubToday());
  const week = weekOf(problem);

  // Which languages the signed-in member has solved this in, the most this
  // challenge has paid them, and which "Learned <language>" achievements
  // they have.
  let solvedLanguages = [];
  let progress = null;
  const session = await getSession();
  if (session && problem.tests.hasTests) {
    try {
      const [summary, mine] = await Promise.all([
        getSolveSummary(session.userId),
        getChallengeProgress(session.userId, problem.id),
      ]);
      solvedLanguages = summary.byChallenge.get(problem.id) || [];
      progress = mine;
    } catch (error) {
      console.error("Failed to load solves:", error);
    }
  }
  // Which version of each language the code runner uses right now.
  const runtimeNames = problem.tests.hasTests ? await getRuntimeNames() : {};

  // How many members have solved it, and who got there first.
  let solvers = null;
  if (problem.tests.hasTests) {
    try {
      solvers = await getChallengeSolvers(problem.id);
    } catch (error) {
      console.error("Failed to load solvers:", error);
    }
  }

  const solvedNames = LANGUAGE_LIST.filter((l) => solvedLanguages.includes(l.id)).map((l) => l.name);
  const topPoints = Math.max(...LANGUAGE_LIST.map((l) => pointsFor(problem.points, l.id)));

  // Blank lines in the description start a new paragraph. `code` and
  // **bold** work inside the text.
  const paragraphs = problem.description
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  // Hand-written examples win; otherwise show the challenge's visible tests.
  const tests = problem.tests;
  const examples = problem.examples.length
    ? problem.examples
    : tests.visibleTests.map((test) => ({ input: test.call, output: test.expected }));

  return (
    <div className="problem-layout">
      <div className="problem-description">
        <h1>{problem.title}</h1>

        <div className="problem-meta">
          <span className={`difficulty-badge ${problem.difficulty.toLowerCase()}`}>
            {problem.difficulty}
          </span>
          {problem.tests.hasTests && paying && (
            <span className="problem-points">
              {problem.points}–{topPoints} pts depending on language
              {window ? `, until ${shortDate(window.end)}` : ""} · +{LEARNED_LANGUAGE_POINTS} for learning a
              language that&apos;s new to you
            </span>
          )}
          {problem.tests.hasTests && !paying && (
            <span className="problem-points practice">
              Practice · points were for {window ? `${shortDate(window.start)} – ${shortDate(window.end)}` : "its week"}
            </span>
          )}
        </div>

        {solvedNames.length > 0 && (
          <p className="problem-solved">✓ You&apos;ve solved this in {solvedNames.join(", ")}.</p>
        )}

        {problem.tests.hasTests && !paying && (
          <p className="problem-practice-note">
            This challenge&apos;s points week is over, so solving it now doesn&apos;t earn points. It still counts
            toward your <strong>{week ? weekLabel(week, problem.week) : "week"} complete</strong> badge, and finishing whole weeks
            earns rubber ducks. <Link href="/problems">This week&apos;s challenges</Link> are worth points.
          </p>
        )}

        {paragraphs.map((paragraph, index) => (
          <p key={index}>
            <InlineText text={paragraph} />
          </p>
        ))}

        {examples.length > 0 && (
          <h3>{examples.length === 1 ? "Example" : "Examples"}</h3>
        )}

        {examples.map((example, index) => (
          <div key={index} className="problem-example">
            <p>
              <strong>Input:</strong> <code>{example.input}</code>
            </p>
            <p>
              <strong>Output:</strong> <code>{example.output}</code>
            </p>
          </div>
        ))}

        {tests.hasTests && (
          <p className="problem-test-note">
            Your solution is checked against {tests.visibleTests.length} example{" "}
            {tests.visibleTests.length === 1 ? "test" : "tests"}
            {tests.hiddenCount > 0 && (
              <>
                {" "}and {tests.hiddenCount} hidden {tests.hiddenCount === 1 ? "test" : "tests"} (edge cases and
                bigger inputs)
              </>
            )}
            .
          </p>
        )}

        {solvers && (
          <div className="first-solvers">
            <h3>
              {solvers.solvers === 0
                ? "Nobody has solved this yet"
                : `Solved by ${solvers.solvers} ${solvers.solvers === 1 ? "member" : "members"}`}
            </h3>
            {solvers.first.length > 0 ? (
              <ol>
                {solvers.first.map((solver, index) => (
                  <li key={index}>
                    <span className="first-solvers-place">{index + 1}</span>
                    <span className="first-solvers-name">{solver.name}</span>
                    <span className="first-solvers-detail">
                      {solver.language} ·{" "}
                      {new Date(solver.solvedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              solvers.solvers === 0 && <p className="first-solvers-empty">Be the first to solve it!</p>
            )}
            <Link href="/leaderboard" className="first-solvers-link">Full leaderboard →</Link>
          </div>
        )}

        {tests.setupProblems.length > 0 && (
          <p className="problem-setup-warning">
            This challenge&apos;s tests aren&apos;t set up correctly yet, so it can&apos;t be graded:{" "}
            {tests.setupProblems[0]}
          </p>
        )}
      </div>

      <CodeEditor
        challengeId={problem.id}
        hasTests={tests.hasTests}
        starters={tests.starters}
        supportedLanguages={tests.languages}
        solvedLanguages={solvedLanguages}
        learnedLanguages={progress ? progress.learned : null}
        learnedHere={Boolean(progress?.learnedHere)}
        pointsOpen={paying}
        creditBest={progress?.best ?? 0}
        basePoints={problem.points}
        runtimeNames={runtimeNames}
        signedIn={Boolean(session)}
        guestCanRun={fairInfo.enabled && problem.id === fairInfo.challengeId}
      />
    </div>
  );
}
