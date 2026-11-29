import test from "node:test";
import assert from "node:assert/strict";
import { errorLines, hintFor, statusHint } from "../../lib/judge/explain.mjs";
import { parseOutput, splitError } from "../../lib/judge/types.mjs";
import { compareVersions, planFor, versionsFor } from "../../lib/judge/runtimeCheck.mjs";

test("explain - hints for common mistakes", () => {
  assert.match(hintFor("IndexError: list index out of range"), /index past the end/);
  assert.match(hintFor("ArrayIndexOutOfBoundsException: Index 7 out of bounds for length 3"), /index past the end/);
  assert.match(hintFor("TypeError: Cannot read properties of undefined (reading 'x')"), /null/);
  assert.match(hintFor("RecursionError: maximum recursion depth exceeded"), /base case/);
  assert.match(hintFor("ZeroDivisionError: division by zero"), /divided by zero/);
  assert.equal(hintFor("AssertionError"), null);
  assert.match(statusHint(5), /infinite loop/);
});

test("explain - error lines from each compiler's format, inside the member's code only", () => {
  const lines = (out, n = 10) => errorLines(out, n).map((e) => e.line);
  assert.deepEqual(lines('  File "script.py", line 3\n    return a[i\nSyntaxError: \'[\' was never closed'), [3]);
  assert.deepEqual(lines("Main.java:5: error: ';' expected"), [5]);
  assert.deepEqual(lines("Main.cs(4,9): error CS1525: Unexpected symbol"), [4]);
  assert.deepEqual(lines("main.cpp:3:16: error: expected ';' before '}' token"), [3]);
  assert.deepEqual(lines("./main.go:5:2: undefined: x"), [5]);
  assert.deepEqual(lines("error[E0308]: mismatched types\n --> main.rs:2:5"), [2]);
  assert.deepEqual(lines("script.ts(2,5): error TS2322: Type 'string' is not assignable"), [2]);
  assert.deepEqual(lines("/box/script.js:2\n    return a[i;\n\nSyntaxError: Unexpected token ';'"), [2]);
  assert.deepEqual(lines("Main.java:40: error: in the runner", 10), []); // past the member's code
  assert.equal(errorLines("main.cpp:3:16: error: expected ';'", 10)[0].message, "error: expected ';'");
});

test("types - console output is split by test, errors carry where they happened", () => {
  const n = "nccabc";
  const out = ["setup line", `${n} 0 START`, "hi from 0", `${n} 0 OK 5`, `${n} 1 START`, "hi from 1", `${n} 1 ERR ${Buffer.from("IndexError: x\n@5 helper\n@10 main").toString("hex")}`].join("\n");
  const { results, printed, printedByTest } = parseOutput(out, n, { returns: "int" });
  assert.equal(printed, "setup line");
  assert.equal(printedByTest.get(0), "hi from 0");
  assert.equal(printedByTest.get(1), "hi from 1");
  assert.deepEqual(results.get(1), { status: "error", message: "IndexError: x", trace: [{ line: 5, fn: "helper" }, { line: 10, fn: "main" }] });
  assert.deepEqual(splitError("plain"), { message: "plain", trace: [] });
});

test("runtimeCheck - picks the newest version of the right compiler", () => {
  const judge0 = [
    { id: 71, name: "Python (3.8.1)" }, { id: 109, name: "Python (3.13.2)" }, { id: 70, name: "Python (2.7.17)" },
    { id: 54, name: "C++ (GCC 9.2.0)" }, { id: 76, name: "C++ (Clang 7.0.1)" }, { id: 105, name: "C++ (GCC 14.1.0)" },
  ];
  assert.ok(compareVersions("3.13.2", "3.8.1") > 0);
  assert.deepEqual(versionsFor("python", judge0).map((v) => v.judge0Id), [109, 71]); // no Python 2
  assert.deepEqual(versionsFor("cpp", judge0).map((v) => v.judge0Id), [105, 54]); // GCC only
  const python = { key: "python", id: 71 };
  assert.equal(planFor(python, null, versionsFor("python", judge0)).candidates[0].judge0Id, 109);
  assert.equal(planFor(python, { judge0Id: 109 }, versionsFor("python", judge0)), null);
  const rejected = { judge0Id: 71, rejected: [{ judge0Id: 109, at: new Date() }] };
  assert.equal(planFor(python, rejected, versionsFor("python", judge0)), null); // failed recently: don't retry yet
});
