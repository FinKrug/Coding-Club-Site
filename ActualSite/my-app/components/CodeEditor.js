"use client";

// The right-hand side of a challenge page: language picker, Monaco editor
// with IntelliSense, and the Run / Submit buttons. The challenge text itself
// is rendered on the server by app/problems/[id]/page.js.
//
// For challenges with tests:
//   Run Code -> visible tests only (/api/challenges/[id]/run)
//   Submit   -> every test, hidden ones included (/api/challenges/[id]/submit)
// For challenges without tests, Run Code just runs the program as-is.

import { useState, useRef, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { connectLanguageServer } from "@/lib/lspClient";
import { runCode } from "@/lib/judge0Client";
import { getRunnerSettings, subscribeRunnerSettings } from "@/lib/runnerSettings";
import { LANGUAGE_LIST, pointsFor } from "@/lib/judge/languageList.mjs";
import { LEARNED_LANGUAGE_POINTS } from "@/lib/achievements.mjs";
import { topUp } from "@/lib/pointsRules.mjs";
import TestResults from "./TestResults";

const MonacoEditor = dynamic(
  () => import("@monaco-editor/react"),
  {
    ssr: false,
    loading: () => <p>Loading editor...</p>
  }
);

const STATUS_LABELS = {
  "not-applicable": "Built-in IntelliSense active",
  connecting: "IntelliSense: connecting…",
  connected: "IntelliSense: connected",
  disconnected: "IntelliSense: disconnected, retrying…",
  error: "IntelliSense: connection error, retrying…"
};

// Drafts are kept per challenge and language in this browser, so switching
// languages or reloading the page doesn't lose work.
function draftKey(challengeId, languageId) {
  return `ncc:draft:${challengeId}:${languageId}`;
}

function loadDraft(challengeId, languageId) {
  try {
    return window.localStorage.getItem(draftKey(challengeId, languageId));
  } catch {
    return null;
  }
}

function saveDraft(challengeId, languageId, code) {
  try {
    window.localStorage.setItem(draftKey(challengeId, languageId), code);
  } catch {
    // Storage unavailable (private mode etc.): drafts just won't persist.
  }
}

function clearDraft(challengeId, languageId) {
  try {
    window.localStorage.removeItem(draftKey(challengeId, languageId));
  } catch {
    // ignore
  }
}

export default function CodeEditor({
  challengeId,
  hasTests = false,
  starters = {},
  supportedLanguages = null,
  solvedLanguages = [],
  usedLanguages = null, // older name for learnedLanguages (the fair page still passes this)
  learnedLanguages = null, // languages whose "Learned" achievement this member has (null = signed out)
  learnedHere = false, // true if this challenge already unlocked a "Learned" achievement for them
  pointsOpen = true, // false once the challenge's points week is over (practice only)
  creditBest = 0, // the most this challenge has paid them so far
  runtimeNames = {}, // { [languageId]: "Python (3.13.2)" }: the version each language runs on
  basePoints = 10,
  beginner = false, // simpler layout for the club fair page (app/fair)
  onGraded = null, // called with { result, points, mode } after Run / Submit
  signedIn = false,
  guestCanRun = false, // true only for the club fair challenge
  requestedLanguageId = null, // lets a parent switch the language (the fair page's language buttons)
  onLanguageChange = null, // called with the language id whenever it changes
  onCodeChange = null, // called with the editor's code whenever it changes
}) {
  const pathname = usePathname();
  const router = useRouter();

  // Running code costs server time, so guests are sent to sign in first
  // (the fair challenge is the exception for Run Code). Their code is
  // already saved as a draft, so it's waiting for them when they come back.
  const needsSignIn = (mode) => !signedIn && (mode === "submit" || !guestCanRun);
  function goToSignIn() {
    router.push(`/login?returnTo=${encodeURIComponent(pathname || "/")}`);
  }
  // Languages that can't handle this challenge's types are left out entirely.
  const shownLanguages = LANGUAGE_LIST.filter(
    (l) => !hasTests || !supportedLanguages || supportedLanguages.includes(l.id)
  );
  const firstLanguage = (shownLanguages[0] || LANGUAGE_LIST[0]).id;

  const [languageId, setLanguageId] = useState(firstLanguage);
  const [code, setCode] = useState(starters[firstLanguage] || "");
  const [output, setOutput] = useState("");
  const [results, setResults] = useState(null);
  const [resultsTab, setResultsTab] = useState("tests"); // "tests" | "console", kept across runs
  const [points, setPoints] = useState(null);
  const [solved, setSolved] = useState(solvedLanguages);
  const [used, setUsed] = useState(learnedLanguages ?? usedLanguages);
  const [usedHere, setUsedHere] = useState(learnedHere);
  const [best, setBest] = useState(creditBest);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(null); // "run" | "submit" | null
  const [editorReady, setEditorReady] = useState(false);
  const [lspStatus, setLspStatus] = useState("connecting");
  const [settings, setSettings] = useState(null);

  const editorRef = useRef(null);
  const monacoRef = useRef(null);

  useEffect(() => {
    setSettings(getRunnerSettings());
    return subscribeRunnerSettings(setSettings);
  }, []);

  // Restore this browser's saved draft for the starting language.
  useEffect(() => {
    const saved = loadDraft(challengeId, firstLanguage);
    if (saved !== null) setCode(saved);
    if (onCodeChange) onCodeChange(saved !== null ? saved : starters[firstLanguage] || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [challengeId]);

  // A parent asked for a different language (e.g. a language button).
  useEffect(() => {
    if (!requestedLanguageId || requestedLanguageId === languageId) return;
    if (!shownLanguages.some((l) => l.id === requestedLanguageId)) return;
    handleLanguageChange(requestedLanguageId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedLanguageId]);

  const currentLanguage = LANGUAGE_LIST.find((l) => l.id === languageId);

  function handleEditorDidMount(editor, monaco) {
    editorRef.current = editor;
    monacoRef.current = monaco;
    setEditorReady(true);
  }

  useEffect(() => {
    if (!editorReady || !editorRef.current || !monacoRef.current || !settings) return;

    const model = editorRef.current.getModel();
    if (!model) return;

    const lang = currentLanguage?.monaco;
    const gatewayUrl = settings.useLocalLsp ? settings.localLspUrl : undefined;

    const client = connectLanguageServer({
      monaco: monacoRef.current,
      model,
      lang,
      gatewayUrl,
      onStatusChange: setLspStatus
    });

    return () => {
      client.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorReady, languageId, settings?.useLocalLsp, settings?.localLspUrl]);

  // Underline the lines errors point at (compile errors, crashes, and where
  // each failing visible test threw), like an IDE does.
  useEffect(() => {
    const editor = editorRef.current;
    const monaco = monacoRef.current;
    const model = editor && editor.getModel();
    if (!monaco || !model) return;
    const markers = [];
    const add = (line, message) => {
      if (!line || line > model.getLineCount()) return;
      markers.push({
        severity: monaco.MarkerSeverity.Error,
        startLineNumber: line,
        startColumn: model.getLineFirstNonWhitespaceColumn(line) || 1,
        endLineNumber: line,
        endColumn: model.getLineMaxColumn(line),
        message,
      });
    };
    if (results) {
      for (const entry of results.errorLines || []) add(entry.line, entry.message);
      for (const test of results.tests || []) {
        const at = test.trace && test.trace.find((frame) => frame.line > 0);
        if (at && !markers.some((m) => m.startLineNumber === at.line)) add(at.line, `Test ${test.number}: ${test.message}`);
      }
    }
    monaco.editor.setModelMarkers(model, "ncc-results", markers);
  }, [results, editorReady, languageId]);

  // Moves the cursor to a line of the member's code (from an error link).
  function jumpToLine(line) {
    const editor = editorRef.current;
    if (!editor) return;
    editor.revealLineInCenter(line);
    editor.setPosition({ lineNumber: line, column: 1 });
    editor.focus();
  }

  function handleCodeChange(value) {
    const next = value || "";
    // Error underlines are from the last run; once the code changes they'd
    // point at the wrong lines.
    const model = editorRef.current && editorRef.current.getModel();
    if (model && monacoRef.current) monacoRef.current.editor.setModelMarkers(model, "ncc-results", []);
    setCode(next);
    saveDraft(challengeId, languageId, next);
    if (onCodeChange) onCodeChange(next);
  }

  function clearResults() {
    setResults(null);
    setPoints(null);
    setMessage(null);
  }

  function handleLanguageChange(nextId) {
    setLanguageId(nextId);
    const saved = loadDraft(challengeId, nextId);
    const nextCode = saved !== null ? saved : starters[nextId] || "";
    setCode(nextCode);
    clearResults();
    if (onLanguageChange) onLanguageChange(nextId);
    if (onCodeChange) onCodeChange(nextCode);
  }

  function handleReset() {
    clearDraft(challengeId, languageId);
    setCode(starters[languageId] || "");
    clearResults();
    if (onCodeChange) onCodeChange(starters[languageId] || "");
  }

  // Challenges without tests: run the program and show what it prints.
  async function runPlain() {
    setOutput("Running...");
    try {
      const { result, response } = await runCode({ code, languageId, stdin: "" });
      if (response.status === 401 && result.signIn) {
        setOutput("");
        goToSignIn();
        return;
      }
      if (result.compile_output) setOutput(result.compile_output);
      else if (result.stderr) setOutput(result.stderr);
      else if (result.error) setOutput(`Error: ${result.error}${result.details ? `\n\nDetails: ${result.details}` : ""}`);
      else if (result.stdout) setOutput(result.stdout);
      else setOutput("No output.");
    } catch (error) {
      console.error(error);
      setOutput(`Could not connect to compiler server. (${error.message})`);
    }
  }

  async function grade(mode) {
    clearResults();
    try {
      const response = await fetch(`/api/challenges/${challengeId}/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, languageId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        // Signed out (or the session expired): straight to the sign-in page.
        if (data.signIn) {
          goToSignIn();
          return;
        }
        setMessage({ kind: data.signIn ? "signin" : "error", text: data.error || "Something went wrong." });
        return;
      }
      setResults({ ...data.result, mode });
      if (onGraded) onGraded({ result: data.result, points: data.points, mode });
      if (data.points) {
        setPoints({ ...data.points, languageId });
        if (!data.points.error) {
          setSolved((current) => (current.includes(languageId) ? current : [...current, languageId]));
        }
        if (typeof data.points.best === "number") setBest(data.points.best);
        if (data.points.achievements?.length) {
          setUsedHere(true);
          setUsed((current) => (current && !current.includes(languageId) ? [...current, languageId] : current));
        }
        // Tell the navbar to refresh the point total.
        if (data.points.awarded + (data.points.bonus || 0) > 0) window.dispatchEvent(new Event("ncc:points-changed"));
      }
    } catch (error) {
      setMessage({ kind: "error", text: `Could not reach the server. (${error.message})` });
    }
  }

  // "Rust (60 pts +25 for learning it) ✓ solved", "Java (+5 top-up)", "C (practice)"
  function languageLabel(language) {
    let label = language.name;
    if (hasTests) {
      if (!pointsOpen) {
        label += " (practice)";
      } else {
        const worth = pointsFor(basePoints, language.id);
        const extra = topUp(worth, best);
        const parts = [best > 0 ? (extra > 0 ? `+${extra} top-up` : "no extra pts") : `${worth} pts`];
        if (used && !used.includes(language.id) && !usedHere) parts.push(`+${LEARNED_LANGUAGE_POINTS} for learning it`);
        label += ` (${parts.join(" ")})`;
      }
    }
    if (solved.includes(language.id)) label += " ✓ solved";
    return label;
  }

  async function handle(mode) {
    if (needsSignIn(mode)) {
      goToSignIn();
      return;
    }
    setBusy(mode);
    if (hasTests) await grade(mode);
    else await runPlain();
    setBusy(null);
  }

  return (
    <div className="editor">

      <div className="editor-toolbar">
        <h3>Your Solution</h3>
        {hasTests && starters[languageId] && (
          <button type="button" className="editor-reset" onClick={handleReset} title="Replace your code with the starter code">
            Reset code
          </button>
        )}
      </div>

      <select
        value={languageId}
        onChange={(e) => handleLanguageChange(Number(e.target.value))}
      >
        {shownLanguages.map((language) => (
          <option key={language.id} value={language.id}>
            {languageLabel(language)}
          </option>
        ))}
      </select>
      {hasTests && !beginner && (
        <p className="editor-hint">
          {pointsOpen ? (
            <>
              Each challenge pays once, during its week. Languages you don&apos;t learn in class are worth more: C++
              1.25×, JavaScript, TypeScript, C, Rust and Go 1.5×. Solved it already? Re-solve in a language worth more
              to top up. Your first solve in a new language unlocks its &quot;Learned&quot; achievement: +
              {LEARNED_LANGUAGE_POINTS} (one per challenge).
            </>
          ) : (
            <>Practice mode: this challenge&apos;s points week is over. Solves still count toward your week badges.</>
          )}
          {runtimeNames[languageId] ? <> Runs on {runtimeNames[languageId]}.</> : null}
        </p>
      )}

      <div className="monaco-container">
        <MonacoEditor
          height={beginner ? "320px" : "500px"}
          language={currentLanguage?.monaco || "plaintext"}
          value={code}
          onChange={handleCodeChange}
          onMount={handleEditorDidMount}
          theme="vs-dark"
          options={{
            minimap: { enabled: false },
            fontSize: beginner ? 16 : 14,
            automaticLayout: true,
            scrollBeyondLastLine: false,
            tabSize: 4,
            wordWrap: "on",
            // Draw hovers (error messages, IntelliSense info) and suggestion
            // lists relative to the window instead of inside the editor box,
            // so they flip below/sideways to stay on screen instead of being
            // cut off by the page edge or hidden under the navbar.
            fixedOverflowWidgets: true,
          }}
        />
      </div>

      {!beginner && (
        <div className="runner-status-row">
          <span className="status-pill">
            <span className={`status-dot ${lspStatus}`} />
            <span className="lsp-status">{STATUS_LABELS[lspStatus] || ""}</span>
          </span>
        </div>
      )}

      <div className="editor-actions">
        <button
          className={hasTests ? "btn-ghost" : "btn-primary"}
          onClick={() => handle("run")}
          disabled={busy !== null}
        >
          {busy === "run" ? "Running..." : needsSignIn("run") ? "Sign in to Run" : "Run Code"}
        </button>
        {hasTests && (
          <button
            className="btn-primary"
            onClick={() => handle("submit")}
            disabled={busy !== null}
          >
            {busy === "submit" ? "Submitting..." : needsSignIn("submit") ? "Sign in to Submit" : "Submit"}
          </button>
        )}
      </div>
      {hasTests && (
        <p className="editor-hint">
          {beginner
            ? "Run Code tries your code on a couple of names. Submit (needs an account) runs every test and earns points."
            : "Run Code checks the example tests. Submit runs every test, including hidden ones."}
        </p>
      )}

      {message && (
        <div className={`grade-message ${message.kind}`}>
          {message.text}{" "}
          {message.kind === "signin" && (
            <a href={`/login?returnTo=${encodeURIComponent(pathname || "/")}`}>Sign in</a>
          )}
        </div>
      )}

      {hasTests ? (
        results && (
          <TestResults
            results={results}
            points={points}
            tab={resultsTab}
            onTabChange={setResultsTab}
            onJumpToLine={jumpToLine}
          />
        )
      ) : (
        <div className="output">
          <h3>Output</h3>
          <pre>{output}</pre>
        </div>
      )}

    </div>
  );
}
