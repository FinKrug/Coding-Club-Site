// Turns raw errors into something a beginner can act on: a plain-English
// hint for common mistakes, and the line numbers in the member's code that
// an error points at (so the editor can underline them).
//
// Plain module (no Next.js), used by grade.mjs.

// Judge0 status ids for crashes
const STATUS_HINTS = {
  5: "This usually means an infinite loop (a loop whose condition never becomes false), or a solution that's too slow for big inputs.",
  7: "A segmentation fault usually means reading or writing outside an array, or using a null or already-freed pointer.",
  8: "Your program printed too much output. Check for a print statement inside a loop that never ends.",
  9: "This is usually a division (or modulo) by zero.",
  10: "The program aborted. That's often an uncaught exception, a failed assertion, or running out of memory.",
};

export const CRASH_NAMES = {
  7: "segmentation fault",
  8: "too much output",
  9: "arithmetic error",
  10: "aborted",
  11: "exited with an error",
  12: "runtime error",
};

// [pattern, hint]. First match wins, so more specific patterns come first.
const MESSAGE_HINTS = [
  [/RecursionError|StackOverflow|Maximum call stack|stack overflow|goroutine stack exceeds/i,
    "Your function kept calling itself and never stopped. Check that your recursion has a base case and that every call gets closer to it."],
  [/ZeroDivision|DivideByZero|divide by zero|division by zero|by zero/i,
    "Something was divided by zero. Check for an empty list or a count of 0 before dividing."],
  [/IndexError|IndexOutOfBounds|IndexOutOfRange|outside the bounds|_M_range_check|index out of range|out of bounds|out of range|ArgumentOutOfRange|RangeError: Invalid array length/i,
    "Your code used an index past the end of a list, array or string. Indexes go from 0 to length - 1, so check loop bounds (<= vs <)."],
  [/NullPointer|NullReference|NoneType|of (null|undefined)|undefined is not|null is not|nil pointer|nil map/i,
    "Something was null / None / undefined when your code used it. Check that variables are set before you use them, and what your code does with empty input."],
  [/KeyError|KeyNotFound|key not found/i,
    "You looked up a key that isn't in the dictionary / map. Check that the key exists first, or use a default value."],
  [/UnboundLocalError/,
    "A variable was used before it was given a value inside the function. If you meant the outer variable, pass it in as a parameter instead."],
  [/NameError|ReferenceError|is not defined|cannot find symbol|not declared|cannot find value|does not exist in the current context|undefined: /i,
    "Something has a name your code doesn't know. Check the spelling and capitalization, and that it's defined before it's used."],
  [/NumberFormat|invalid literal|ParseInt|FormatException|invalid digit/i,
    "Converting text to a number failed. Check what the text actually contains."],
  [/overflow/i,
    "A number got too big for its type. Use a bigger type (long / i64 / int64) or check your math."],
  [/ConcurrentModification|changed size during iteration|Collection was modified/i,
    "You changed a list or map while looping over it. Loop over a copy, or build a new list instead."],
];

export function hintFor(message, statusId = null) {
  const text = String(message || "");
  for (const [pattern, hint] of MESSAGE_HINTS) {
    if (pattern.test(text)) return hint;
  }
  return (statusId && STATUS_HINTS[statusId]) || null;
}

// Hint for a whole-program crash or timeout, by Judge0 status id.
export function statusHint(statusId) {
  return STATUS_HINTS[statusId] || null;
}

// File names Judge0 gives each language's source file.
const SOURCE_FILE = /(?:script\.(?:py|js|ts)|Main\.(?:java|cs)|main\.(?:c|cpp|rs|go))/;

// Finds the lines an error message points at, in any of the compilers'
// formats, keeping only lines inside the member's code (1..userLines).
// Returns [{ line, column, message }], at most 10.
//   Python:      File "script.py", line 3          (message on a later line)
//   Java:        Main.java:5: error: ';' expected
//   C# / TS:     Main.cs(5,12): error CS1002: ...  script.ts(5,12): error TS2322: ...
//   C/C++/Go:    main.cpp:5:12: error: ...          ./main.go:5:12: undefined: x
//   Rust:        error[E0308]: mismatched types  /  --> main.rs:5:12
//   JavaScript:  /box/script.js:5  (then the code, a caret, and the error)
export function errorLines(output, userLines) {
  const lines = String(output || "").split("\n");
  const found = [];
  const seen = new Set();
  const add = (line, column, message) => {
    line = Number(line);
    if (!Number.isInteger(line) || line < 1 || line > userLines || seen.has(line)) return;
    seen.add(line);
    found.push({ line, column: Number(column) || 1, message: String(message || "").trim() || "Error here" });
  };
  for (let i = 0; i < lines.length && found.length < 10; i++) {
    const text = lines[i];
    let m;
    if ((m = /File "[^"]*script\.py", line (\d+)/.exec(text))) {
      // Python's actual error is the last line of the traceback.
      const last = lines.slice(i + 1).find((l) => /^\w*(Error|Exception)\b/.test(l.trim()));
      add(m[1], 1, last);
    } else if ((m = new RegExp(`${SOURCE_FILE.source}\\((\\d+),(\\d+)\\):\\s*(.*)$`).exec(text))) {
      add(m[1], m[2], m[3]);
    } else if ((m = new RegExp(`-->\\s*\\S*${SOURCE_FILE.source}:(\\d+):(\\d+)`).exec(text))) {
      const header = lines.slice(0, i).reverse().find((l) => /^(error|warning)/.test(l));
      if (!header || header.startsWith("error")) add(m[1], m[2], header);
    } else if ((m = new RegExp(`${SOURCE_FILE.source}:(\\d+)(?::(\\d+))?:?\\s*(.*)$`).exec(text))) {
      if (/warning/i.test(m[3]) && !/error/i.test(m[3])) continue;
      let message = m[3];
      // Node puts the message a few lines further down.
      if (!message) message = lines.slice(i + 1, i + 5).find((l) => /Error/.test(l));
      add(m[1], m[2], message);
    }
  }
  return found;
}
