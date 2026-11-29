"use client";

// Shows the outcome of Run Code / Submit for a challenge with tests.

import { LANGUAGE_LIST } from "@/lib/judge/languageList.mjs";

// "Nov 29" for "2026-11-29"
function shortDay(iso) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
}

function Extras({ points, name }) {
  return (
    <>
      {(points.achievements || []).map((achievement) => (
        <div key={achievement.key} className="achievement-banner">
          <span className="achievement-medal" aria-hidden="true">★</span>
          <div>
            <div className="achievement-banner-label">Achievement unlocked</div>
            <div className="achievement-banner-title">{achievement.title}</div>
            <div className="achievement-banner-points">+{achievement.points} points for learning {name}</div>
          </div>
        </div>
      ))}
      {(points.bonuses || []).map((bonus) => (
        <div key={bonus.key} className="achievement-banner bonus">
          <span className="achievement-medal" aria-hidden="true">{bonus.kind === "streak" ? "🔥" : "🧹"}</span>
          <div>
            <div className="achievement-banner-label">{bonus.kind === "streak" ? "Weekly check-in" : "Weekly sweep"}</div>
            <div className="achievement-banner-title">{bonus.title}</div>
            <div className="achievement-banner-points">
              +{bonus.points} points
              {bonus.kind === "streak"
                ? bonus.streak > 1
                  ? ` for ${bonus.streak} weeks in a row. Come back next week to keep it going!`
                  : ". Solve something next week to start a streak!"
                : " for solving every challenge this week"}
            </div>
          </div>
        </div>
      ))}
      {points.weekCompleted && (
        <div className="achievement-banner badge">
          <span className="achievement-medal" aria-hidden="true">✓</span>
          <div>
            <div className="achievement-banner-label">Badge earned</div>
            <div className="achievement-banner-title">{points.weekCompleted.title}</div>
            <div className="achievement-banner-points">You&apos;ve solved every challenge from that week.</div>
          </div>
        </div>
      )}
      {(points.prizes || []).map((prize) => (
        <div key={prize.key} className="achievement-banner prize">
          <span className="achievement-medal" aria-hidden="true">🦆</span>
          <div>
            <div className="achievement-banner-label">Prize earned</div>
            <div className="achievement-banner-title">You earned a rubber duck!</div>
            <div className="achievement-banner-points">{prize.reason}. Pick it up at the next club meeting.</div>
          </div>
        </div>
      ))}
    </>
  );
}

function PointsBanner({ points }) {
  if (!points) return null;
  const language = LANGUAGE_LIST.find((l) => l.id === points.languageId);
  const name = language ? language.name : "this language";
  if (points.error) return <div className="points-banner error">{points.error}</div>;
  if (points.alreadySolved) {
    return <div className="points-banner repeat">You&apos;ve already solved this challenge in {name}.</div>;
  }
  const total = points.total !== null && points.total !== undefined ? ` You now have ${points.total.toLocaleString()}.` : "";
  let main;
  if (points.practice) {
    main = (
      <div className="points-banner repeat">
        Solved! This was a practice solve: this challenge&apos;s points week is over, so it doesn&apos;t earn points.
        It still counts toward your week badges.
      </div>
    );
  } else if (points.awarded > 0) {
    const multiplier = language && language.multiplier !== 1 ? ` (${language.multiplier}× for ${name})` : "";
    main = (
      <div className="points-banner earned">
        {points.previousBest > 0
          ? `+${points.awarded} points! Topped up to ${name}'s ${points.worth} pts.`
          : `+${points.awarded} points${multiplier}!`}
        {total}
        {points.pointsEnd ? ` This week's challenges pay until ${shortDay(points.pointsEnd)}.` : ""}
      </div>
    );
  } else {
    main = (
      <div className="points-banner repeat">
        Solved! You&apos;ve already earned {points.best} pts for this challenge, and {name} isn&apos;t worth more, so no
        extra points. Each challenge pays once.
      </div>
    );
  }
  return (
    <>
      {main}
      <Extras points={points} name={name} />
    </>
  );
}

const STATUS_TEXT = {
  passed: "Passed",
  failed: "Wrong answer",
  error: "Error",
  timeout: "Too slow",
  crashed: "Crashed",
  "not-run": "Not run",
};

function Summary({ results }) {
  if (results.status === "compile-error") {
    return <div className="test-summary failed">Your code didn&apos;t compile</div>;
  }
  if (results.status === "no-tests") {
    return <div className="test-summary">There are no example tests to run. Use Submit to run the full test set.</div>;
  }
  const all = results.passed === results.total;
  const label = results.mode === "submit" ? "tests" : "example tests";
  return (
    <div className={`test-summary ${all ? "passed" : "failed"}`}>
      {all
        ? results.mode === "submit"
          ? `All ${results.total} tests passed. Nice work!`
          : `All ${results.total} ${label} passed. Now try Submit.`
        : `${results.passed} of ${results.total} ${label} passed`}
    </div>
  );
}

// "line 7" button that moves the editor's cursor there.
function LineLink({ line, onJumpToLine, children }) {
  if (!line) return <span>{children}</span>;
  return (
    <button type="button" className="line-link" onClick={() => onJumpToLine && onJumpToLine(line)}>
      {children || `line ${line}`}
    </button>
  );
}

// An error's message, where it happened in the member's code, and a hint.
function ErrorDetails({ test, onJumpToLine }) {
  return (
    <>
      {test.message && <p className="test-message">{test.message}</p>}
      {test.trace && test.trace.length > 0 && (
        <ul className="test-trace">
          {test.trace.map((frame, index) => (
            <li key={index}>
              {index === 0 ? "Happened " : "called from "}
              {frame.line > 0 ? <LineLink line={frame.line} onJumpToLine={onJumpToLine} /> : null}
              {frame.line > 0 && frame.fn ? " in " : frame.fn ? "in " : ""}
              {frame.fn && <code>{frame.fn}</code>}
            </li>
          ))}
        </ul>
      )}
      {test.hint && <p className="test-hint">💡 {test.hint}</p>}
    </>
  );
}

// Where the compiler (or a crash before the tests) says the problem is.
function ErrorLines({ lines, onJumpToLine }) {
  if (!lines || lines.length === 0) return null;
  return (
    <ul className="test-trace">
      {lines.map((entry) => (
        <li key={entry.line}>
          <LineLink line={entry.line} onJumpToLine={onJumpToLine} />: {entry.message}
        </li>
      ))}
    </ul>
  );
}

// Everything the member's code printed, test by test (Run Code only).
function ConsolePanel({ results }) {
  if (results.mode === "submit") {
    return (
      <p className="console-note">
        Printed output isn&apos;t shown on Submit, since it could reveal the hidden tests. Press Run Code to see
        what your code prints on the example tests.
      </p>
    );
  }
  const tests = (results.tests || []).filter((t) => !t.hidden);
  const printedTests = tests.filter((t) => t.printed);
  const nothing = !results.printed && printedTests.length === 0 && !results.stderr;
  return (
    <div className="console">
      {nothing && (
        <p className="console-note">
          Nothing printed. Add a print statement (print, System.out.println, Console.WriteLine, console.log, cout,
          printf, println!, fmt.Println) and press Run Code to see it here.
        </p>
      )}
      {results.printed && (
        <div className="console-block">
          <div className="console-label">Before the tests ran</div>
          <pre className="console-output">{results.printed}</pre>
        </div>
      )}
      {printedTests.map((test) => (
        <div key={test.number} className="console-block">
          <div className="console-label">
            Test {test.number} · <code>{test.call}</code>
          </div>
          <pre className="console-output">{test.printed}</pre>
        </div>
      ))}
      {results.stderr && (
        <div className="console-block">
          <div className="console-label error">Error output</div>
          <pre className="console-output error">{results.stderr}</pre>
        </div>
      )}
    </div>
  );
}

function countLines(results) {
  if (results.mode === "submit") return 0;
  const texts = [results.printed, results.stderr, ...(results.tests || []).map((t) => t.printed)].filter(Boolean);
  return texts.reduce((sum, text) => sum + String(text).split("\n").length, 0);
}

// tab / onTabChange: "tests" or "console" (kept by the editor across runs).
// onJumpToLine(line): move the editor to a line of the member's code.
export default function TestResults({ results, points = null, tab = "tests", onTabChange = null, onJumpToLine = null }) {
  const visible = (results.tests || []).filter((t) => !t.hidden);
  const hidden = (results.tests || []).filter((t) => t.hidden);
  const lines = countLines(results);
  const showConsole = tab === "console" && results.status !== "compile-error";

  return (
    <div className="test-results">
      <Summary results={results} />
      <PointsBanner points={points} />

      {results.status !== "compile-error" && (
        <div className="results-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={!showConsole}
            className={`results-tab${showConsole ? "" : " active"}`}
            onClick={() => onTabChange && onTabChange("tests")}
          >
            Tests
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showConsole}
            className={`results-tab${showConsole ? " active" : ""}`}
            onClick={() => onTabChange && onTabChange("console")}
          >
            Console{lines > 0 ? ` (${lines} ${lines === 1 ? "line" : "lines"})` : ""}
          </button>
        </div>
      )}

      {results.status === "compile-error" && (
        <>
          <ErrorLines lines={results.errorLines} onJumpToLine={onJumpToLine} />
          <pre className="test-pre">{results.compileOutput}</pre>
        </>
      )}

      {showConsole ? (
        <ConsolePanel results={results} />
      ) : (
        <>
          {results.status !== "compile-error" && results.errorLines && results.errorLines.length > 0 && (
            <div className="test-case error">
              <div className="test-case-header">
                <span>Your program stopped before the tests</span>
              </div>
              <ErrorLines lines={results.errorLines} onJumpToLine={onJumpToLine} />
            </div>
          )}

          {visible.map((test) => (
            <div key={test.number} className={`test-case ${test.status}`}>
              <div className="test-case-header">
                <span>Test {test.number}</span>
                <span className="test-status">{STATUS_TEXT[test.status] || test.status}</span>
              </div>
              <dl>
                <dt>Input</dt>
                <dd><code>{test.call}</code></dd>
                <dt>Expected</dt>
                <dd><code>{test.expected}</code></dd>
                {test.actual !== undefined && (
                  <>
                    <dt>Your answer</dt>
                    <dd><code>{test.actual}</code></dd>
                  </>
                )}
              </dl>
              <ErrorDetails test={test} onJumpToLine={onJumpToLine} />
              {test.printed && (
                <button type="button" className="line-link console-peek" onClick={() => onTabChange && onTabChange("console")}>
                  See what it printed →
                </button>
              )}
            </div>
          ))}

          {hidden.length > 0 && (
            <div className="hidden-tests">
              <div className="hidden-tests-title">
                Hidden tests: {results.hiddenPassed} of {results.hiddenTotal} passed
              </div>
              <div className="hidden-chips">
                {hidden.map((test) => (
                  <span key={test.number} className={`hidden-chip ${test.status}`} title={test.message || ""}>
                    #{test.number} {STATUS_TEXT[test.status] || test.status}
                  </span>
                ))}
              </div>
              {hidden.some((t) => t.status === "timeout") && (
                <p className="test-message">
                  A hidden test timed out. Hidden tests can use much bigger inputs, so check your solution is efficient.
                </p>
              )}
              {hidden.find((t) => t.hint) && <p className="test-hint">💡 {hidden.find((t) => t.hint).hint}</p>}
            </div>
          )}
        </>
      )}
    </div>
  );
}
