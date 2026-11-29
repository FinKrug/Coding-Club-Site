// JavaScript (site language 63) and TypeScript (site language 74), on the
// newest Node.js / TypeScript the Judge0 server has (see lib/runtimes.js).
// TypeScript is compiled with plain `tsc`, so the runner below sticks to ES5
// library calls, reaches Node's globals through eval() so it type-checks
// without @types/node, and annotates everything so it also compiles when a
// newer tsc turns on strict mode by default.
import { parseType, elementType } from "../types.mjs";

function tsType(type) {
  if (type.depth > 0) return `${tsType(elementType(type))}[]`;
  return { int: "number", long: "number", double: "number", bool: "boolean", string: "string" }[type.base];
}

function reader(type) {
  if (type.depth > 0) return `__rl(function () { return ${reader(elementType(type))}; })`;
  return { int: "__ri()", long: "__ri()", double: "__rd()", bool: "__rb()", string: "__rs()" }[type.base];
}

function writer(type, value, A) {
  if (type.depth > 0) {
    const name = `__x${type.depth}`;
    return `__wl(function (${name}${A}) { return ${writer(elementType(type), name, A)}; }, ${value})`;
  }
  return { int: "__wi", long: "__wi", double: "__wd", bool: "__wb", string: "__ws" }[type.base] + `(${value})`;
}

// "require" is split in two below on purpose: the Cloudflare build rewrites
// an eval of the plain string "require" into a bare require, which
// TypeScript then rejects ("Cannot find name 'require'").
// `ts`: true for TypeScript, which gets `: any` annotations (strict mode
// rejects untyped parameters) and no line numbers in stack traces (they'd be
// lines of the compiled JavaScript, not of the member's TypeScript).
function program(fn, code, nonce, ts) {
  const A = ts ? ": any" : "";
  const userLines = String(code).split("\n").length;
  const args = fn.params.map((p) => reader(parseType(p.type))).join(", ");
  return `${code}

// ---- test runner added by the site (your code is above) ----
;(function () {
  var __req${A} = eval("req" + "uire");
  var __proc${A} = eval("process");
  var __Buf${A} = eval("Buffer");
  var __tok${A} = String(__req("fs").readFileSync(0, "utf8")).split(/\\s+/).filter(function (t${A}) { return t.length > 0; });
  var __p = 0;
  function __next()${A} { return __tok[__p++]; }
  function __ri()${A} { return Number(__next()); }
  function __rd()${A} { return Number(__next()); }
  function __rb()${A} { return __next() === "1"; }
  function __rs()${A} { var t${A} = __next(); return t === "-" ? "" : __Buf.from(t, "hex").toString("utf8"); }
  function __rl(item${A})${A} { var n = Number(__next()); var out${A} = []; for (var k = 0; k < n; k++) { out.push(item()); } return out; }
  function __kind(v${A})${A} { return v === null ? "null" : Array.isArray(v) ? "array" : typeof v; }
  function __bad(v${A}, want${A})${A} { return new TypeError("returned " + __kind(v) + ", expected " + want); }
  function __wi(v${A})${A} { if (typeof v !== "number" || !isFinite(v) || Math.floor(v) !== v) { throw __bad(v, "a whole number"); } return v.toFixed(0); }
  function __wd(v${A})${A} { if (typeof v !== "number") { throw __bad(v, "number"); } return String(v); }
  function __wb(v${A})${A} { if (typeof v !== "boolean") { throw __bad(v, "boolean"); } return v ? "1" : "0"; }
  function __ws(v${A})${A} { if (typeof v !== "string") { throw __bad(v, "string"); } return __Buf.from(v, "utf8").toString("hex") || "-"; }
  function __wl(item${A}, v${A})${A} { if (!Array.isArray(v)) { throw __bad(v, "array"); } var parts${A} = [String(v.length)]; for (var k = 0; k < v.length; k++) { parts.push(item(v[k])); } return parts.join(" "); }
  // Where in the member's code an error happened, from the stack trace.
  function __where(e${A})${A} {
    var out = "";
    var lines${A} = String((e && e.stack) || "").split("\\n");
    var shown = 0;
    for (var k = 0; k < lines.length && shown < 5; k++) {
      var m${A} = /at (?:(.+?) \\()?[^()]*script\\.js:(\\d+):\\d+\\)?\\s*$/.exec(lines[k]);
      if (!m || Number(m[2]) > ${userLines}) { continue; }
      var name = String(m[1] || "").replace(/^Object\\./, "").replace(/^<anonymous>$/, "");
      out += "\\n@" + (${ts ? "0" : "m[2]"}) + " " + name;
      shown++;
    }
    return out;
  }
  var __count = __ri();
  for (var __i = 0; __i < __count; __i++) {
    __proc.stdout.write("${nonce} " + __i + " START\\n");
    var __args${A} = [${args}];
    var __line;
    try {
      if (typeof ${fn.name} !== "function") { throw new ReferenceError("couldn't find a function named ${fn.name} (check the spelling)"); }
      var __out = (${fn.name} as any).apply(null, __args);
      __line = "${nonce} " + __i + " OK " + ${writer(parseType(fn.returns), "__out", A)};
    } catch (__e) {
      var __err${A} = __e;
      var __msg = String(__err && __err.name && __err.message !== undefined ? __err.name + ": " + __err.message : __err).slice(0, 500) + __where(__err);
      __line = "${nonce} " + __i + " ERR " + (__Buf.from(__msg, "utf8").toString("hex") || "-");
    }
    __proc.stdout.write(__line + "\\n");
  }
})();
`;
}

export const javascript = {
  supports: () => true,

  starter(fn) {
    const doc = [
      "/**",
      ...fn.params.map((p) => ` * @param {${tsType(parseType(p.type))}} ${p.name}`),
      ` * @return {${tsType(parseType(fn.returns))}}`,
      " */",
    ].join("\n");
    return `${doc}\nfunction ${fn.name}(${fn.params.map((p) => p.name).join(", ")}) {\n    \n}\n`;
  },

  // Plain JS can't contain the TypeScript "as any" cast.
  program: (fn, code, nonce) => program(fn, code, nonce, false).replace(`(${fn.name} as any).apply`, `${fn.name}.apply`),
};

export const typescript = {
  supports: () => true,

  starter(fn) {
    const params = fn.params.map((p) => `${p.name}: ${tsType(parseType(p.type))}`).join(", ");
    return `function ${fn.name}(${params}): ${tsType(parseType(fn.returns))} {\n    \n}\n`;
  },

  program: (fn, code, nonce) => program(fn, code, nonce, true),
};
