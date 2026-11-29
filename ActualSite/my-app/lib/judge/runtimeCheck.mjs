// Keeps every language on the newest version the Judge0 server has.
//
// Judge0 offers several versions of most languages, each with its own id
// (e.g. Python 3.8.1 = 71, Python 3.13.2 = 109). The site's language ids
// (lib/judge/languageList.mjs) never change, since solves, achievements and
// points are stored by them. This maps each one to the Judge0 version that
// actually runs it, stored in the `runtimes` collection:
//
//   { _id: "python", languageId: 71, judge0Id: 109, name: "Python (3.13.2)",
//     version: "3.13.2", switchedAt, previous: { judge0Id, name },
//     rejected: [{ judge0Id, name, reason, at }] }
//
// A check asks Judge0 which versions it has. When a newer one shows up, it
// runs every sample challenge (lib/judge/samples.mjs) in that version first,
// and only switches if they all pass; a version that fails is skipped for a
// week (in case a site update fixes it) and the old one keeps running. If
// the version in use disappears from the server, the newest one that passes
// takes over.
//
// Plain module (no Next.js), so the site (lib/runtimes.js) and
// `npm run judge:runtimes` share it.

import { grade } from "./grade.mjs";
import { LANGUAGES, supportsLanguage } from "./index.mjs";
import { SAMPLES } from "./samples.mjs";
import { submitToJudge0 } from "./judge0Api.mjs";

// How each site language's versions are named on Judge0. Only these
// compilers are used (e.g. GCC, not Clang, for C and C++: the runners use
// GCC-only headers).
export const VERSION_PATTERNS = {
  python: /^Python \((3\.[\d.]+)\)$/,
  java: /^Java \((?:OpenJDK |JDK )?([\d.]+)\)$/,
  csharp: /^C# \(Mono ([\d.]+)\)$/,
  cpp: /^C\+\+ \(GCC ([\d.]+)\)$/,
  c: /^C \(GCC ([\d.]+)\)$/,
  javascript: /^JavaScript \(Node\.js ([\d.]+)\)$/,
  typescript: /^TypeScript \(([\d.]+)\)$/,
  rust: /^Rust \(([\d.]+)\)$/,
  go: /^Go \(([\d.]+)\)$/,
};

export const CHECK_EVERY_MS = 24 * 60 * 60 * 1000; // once a day
const RETRY_PENDING_MS = 2 * 60 * 1000; // more languages to check: again in 2 minutes
const RETRY_REJECTED_MS = 7 * 24 * 60 * 60 * 1000; // try a failed version again after a week
const LOCK_MS = 2 * 60 * 1000;
const META_ID = "_check";

// "3.13.2" vs "3.8.1" -> positive (first is newer)
export function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff;
  }
  return 0;
}

// Judge0's language list -> this language's versions, newest first:
// [{ judge0Id, name, version }]
export function versionsFor(key, judge0Languages) {
  const pattern = VERSION_PATTERNS[key];
  if (!pattern) return [];
  return judge0Languages
    .map((l) => {
      const match = pattern.exec(String(l.name).trim());
      return match ? { judge0Id: Number(l.id), name: String(l.name).trim(), version: match[1] } : null;
    })
    .filter(Boolean)
    .sort((a, b) => compareVersions(b.version, a.version));
}

// What to do for one language. Returns { candidates: [...] } (versions to
// try, best first) or null if it's already on the best available version.
export function planFor(language, doc, available, now = Date.now()) {
  const currentId = doc?.judge0Id ?? language.id;
  const current = available.find((v) => v.judge0Id === currentId) || null;
  const recentlyRejected = new Set(
    (doc?.rejected || [])
      .filter((r) => now - new Date(r.at).getTime() < RETRY_REJECTED_MS)
      .map((r) => r.judge0Id)
  );
  const usable = available.filter((v) => !recentlyRejected.has(v.judge0Id));
  if (current) {
    const newer = usable.filter((v) => v.judge0Id !== current.judge0Id && compareVersions(v.version, current.version) > 0);
    return newer.length ? { candidates: newer.slice(0, 1), replacing: current } : null;
  }
  // The version in use isn't on the server (anymore): any that works will do.
  return usable.length ? { candidates: usable, replacing: null } : null;
}

// Runs every sample challenge in one Judge0 version. Returns null if all
// pass, or the first problem found.
export async function testVersion({ language, judge0Id, url, token }) {
  const execute = (job) => submitToJudge0({ url, token, memoryLimitKb: 256000, ...job, languageId: judge0Id });
  const samples = SAMPLES.filter((s) => supportsLanguage(s.function, language.id));
  const outcomes = await Promise.all(
    samples.map(async (sample) => {
      try {
        const result = await grade({
          fn: sample.function,
          tests: sample.tests,
          languageId: language.id,
          code: sample.solutions[language.key],
          mode: "submit",
          execute,
        });
        if (result.status === "passed") return null;
        if (result.status === "compile-error") return `${sample.title}: didn't compile: ${String(result.compileOutput).slice(0, 300)}`;
        const bad = result.tests.find((t) => t.status !== "passed");
        return `${sample.title}: test ${bad?.number} ${bad?.status}${bad?.message ? ` (${bad.message})` : ""}`;
      } catch (error) {
        return `${sample.title}: ${error.message}`;
      }
    })
  );
  return outcomes.find(Boolean) || null;
}

async function fetchJson(url, token, path) {
  const response = await fetch(`${url.replace(/\/$/, "")}${path}`, {
    headers: token ? { "X-Auth-Token": token } : {},
  });
  if (!response.ok) throw new Error(`Judge0 ${path} returned ${response.status}`);
  return response.json();
}

// The check itself. `db` is a MongoDB database.
//   force: run even if the last check was less than a day ago
//   all:   handle every language now (the npm script). Otherwise at most one
//          language gets tested per call, so a call fits in the few seconds
//          a Cloudflare Worker allows after a response; the rest follow on
//          later calls a couple of minutes apart.
//   dryRun: report what would happen without testing or switching anything
// Returns { ran, judge0Version, languages: [{ key, from, to, status, reason }] }
export async function runRuntimeCheck({ db, url, token, force = false, all = false, dryRun = false, log = () => {} }) {
  if (!url) return { ran: false, reason: "JUDGE0_URL is not set." };
  const runtimes = db.collection("runtimes");
  const now = new Date();

  // Only one check at a time, across every Worker.
  if (!dryRun) {
    const due = force ? {} : { $or: [{ nextCheckAt: { $lte: now } }, { nextCheckAt: { $exists: false } }] };
    try {
      const claimed = await runtimes.findOneAndUpdate(
        { _id: META_ID, ...due, $and: [{ $or: [{ lockedUntil: { $lte: now } }, { lockedUntil: { $exists: false } }] }] },
        { $set: { lockedUntil: new Date(now.getTime() + LOCK_MS) } },
        { upsert: true, returnDocument: "after" }
      );
      if (!claimed) return { ran: false, reason: "not due" };
    } catch (error) {
      if (error.code === 11000) return { ran: false, reason: "not due, or another check is running" };
      throw error;
    }
  }

  const report = { ran: true, judge0Version: null, languages: [] };
  let pending = false;
  try {
    const [about, judge0Languages] = await Promise.all([
      fetchJson(url, token, "/about").catch(() => null),
      fetchJson(url, token, "/languages"),
    ]);
    report.judge0Version = about?.version ?? null;
    const docs = new Map((await runtimes.find({ _id: { $ne: META_ID } }).toArray()).map((d) => [d._id, d]));

    let tested = 0;
    for (const language of LANGUAGES) {
      const doc = docs.get(language.key);
      const available = versionsFor(language.key, judge0Languages);
      const currentId = doc?.judge0Id ?? language.id;
      const currentName = doc?.name ?? available.find((v) => v.judge0Id === currentId)?.name ?? `Judge0 language ${currentId}`;
      const plan = planFor(language, doc, available);
      if (!plan) {
        report.languages.push({ key: language.key, from: currentName, status: "up to date" });
        // First check: record what's running now so the site can show it.
        const current = available.find((v) => v.judge0Id === currentId);
        if (!doc && current && !dryRun) {
          await runtimes.updateOne(
            { _id: language.key },
            { $setOnInsert: { languageId: language.id, judge0Id: current.judge0Id, name: current.name, version: current.version, switchedAt: now, rejected: [] } },
            { upsert: true }
          );
        }
        continue;
      }
      if (dryRun) {
        report.languages.push({ key: language.key, from: currentName, to: plan.candidates[0].name, status: "would test" });
        continue;
      }
      if (!all && tested >= 1) {
        pending = true;
        report.languages.push({ key: language.key, from: currentName, to: plan.candidates[0].name, status: "next time" });
        continue;
      }
      tested += 1;

      let switched = false;
      for (const candidate of plan.candidates) {
        log(`Testing ${language.name} on ${candidate.name}...`);
        const problem = await testVersion({ language, judge0Id: candidate.judge0Id, url, token });
        if (problem) {
          log(`  ${candidate.name} failed: ${problem}`);
          await runtimes.updateOne(
            { _id: language.key },
            {
              $setOnInsert: { languageId: language.id, judge0Id: currentId, name: currentName },
              $push: { rejected: { $each: [{ judge0Id: candidate.judge0Id, name: candidate.name, reason: problem, at: now }], $slice: -20 } },
            },
            { upsert: true }
          );
          report.languages.push({ key: language.key, from: currentName, to: candidate.name, status: "kept old version", reason: problem });
          continue;
        }
        await runtimes.updateOne(
          { _id: language.key },
          {
            $set: {
              languageId: language.id,
              judge0Id: candidate.judge0Id,
              name: candidate.name,
              version: candidate.version,
              switchedAt: now,
              previous: { judge0Id: currentId, name: currentName },
            },
          },
          { upsert: true }
        );
        log(`  switched ${language.name} to ${candidate.name}`);
        report.languages.push({ key: language.key, from: currentName, to: candidate.name, status: "switched" });
        switched = true;
        break;
      }
      if (!switched && !plan.replacing) {
        report.languages.push({ key: language.key, from: currentName, status: "no working version found" });
      }
    }
  } finally {
    if (!dryRun) {
      await runtimes.updateOne(
        { _id: META_ID },
        {
          $set: {
            lockedUntil: new Date(0),
            lastRunAt: now,
            nextCheckAt: new Date(Date.now() + (pending ? RETRY_PENDING_MS : CHECK_EVERY_MS)),
            judge0Version: report.judge0Version,
            lastReport: report.languages,
          },
        }
      );
    }
  }
  return report;
}
