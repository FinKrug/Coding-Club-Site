import { after } from "next/server";
import { withDb } from "@/lib/mongodb";
import { cached, invalidate } from "@/lib/cache";
import { runRuntimeCheck } from "@/lib/judge/runtimeCheck.mjs";

// Which Judge0 version runs each language, kept up to date automatically.
// The how and why is in lib/judge/runtimeCheck.mjs.
//
// Server-only.

const CACHE_KEY = "runtimes";
const CACHE_TTL_MS = 5 * 60 * 1000;
// How often each Worker even asks the database whether a check is due.
const LOCAL_CHECK_EVERY_MS = 10 * 60 * 1000;
let nextLocalCheck = 0;

// Map: site language id -> { judge0Id, name, version }. Languages with no
// record yet run on their original Judge0 id (the site language id).
export async function getRuntimes() {
  return cached(CACHE_KEY, CACHE_TTL_MS, async () => {
    const docs = await withDb((db) => db.collection("runtimes").find({ _id: { $ne: "_check" } }).toArray());
    return new Map(docs.map((d) => [d.languageId, { judge0Id: d.judge0Id, name: d.name, version: d.version }]));
  });
}

// The Judge0 language id to run a site language on.
export async function judge0IdFor(languageId) {
  try {
    return (await getRuntimes()).get(Number(languageId))?.judge0Id ?? Number(languageId);
  } catch (error) {
    // Database trouble shouldn't stop code from running.
    console.error("Couldn't load language versions:", error);
    return Number(languageId);
  }
}

// For pages: { [siteLanguageId]: "Python (3.13.2)" }
export async function getRuntimeNames() {
  try {
    return Object.fromEntries([...(await getRuntimes()).entries()].map(([id, r]) => [id, r.name]));
  } catch {
    return {};
  }
}

// Call from a request handler: after the response is sent, checks for new
// language versions if a check is due (about once a day).
export function scheduleRuntimeCheck() {
  if (Date.now() < nextLocalCheck) return;
  nextLocalCheck = Date.now() + LOCAL_CHECK_EVERY_MS;
  try {
    after(async () => {
      try {
        const report = await withDb((db) =>
          runRuntimeCheck({ db, url: process.env.JUDGE0_URL, token: process.env.JUDGE0_AUTH_TOKEN })
        );
        if (report.ran) {
          invalidate(CACHE_KEY);
          for (const l of report.languages) {
            if (l.status === "switched") console.log(`Language update: ${l.key} ${l.from} -> ${l.to}`);
            if (l.status === "kept old version") console.warn(`Language update skipped: ${l.key} ${l.to} failed: ${l.reason}`);
          }
        }
      } catch (error) {
        console.error("Language version check failed:", error);
      }
    });
  } catch (error) {
    // after() only works inside a request; never let this break one.
    console.error("Couldn't schedule the language version check:", error);
  }
}

// For /api/health: what each language runs on and when the last check was.
export async function getRuntimeStatus() {
  return withDb(async (db) => {
    const docs = await db.collection("runtimes").find({}).toArray();
    const meta = docs.find((d) => d._id === "_check") || null;
    return {
      judge0Version: meta?.judge0Version ?? null,
      lastCheck: meta?.lastRunAt ?? null,
      nextCheck: meta?.nextCheckAt ?? null,
      languages: Object.fromEntries(
        docs
          .filter((d) => d._id !== "_check")
          .map((d) => [d._id, { runsOn: d.name, since: d.switchedAt, previous: d.previous?.name ?? null }])
      ),
    };
  });
}
