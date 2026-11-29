// Checks the Judge0 server for newer language versions right now, instead
// of waiting for the site's daily check (lib/judge/runtimeCheck.mjs).
//
//   npm run judge:runtimes             shows what's running and what's newer
//   npm run judge:runtimes -- --apply  tests every newer version and switches
//                                      the ones whose tests all pass
//
// Reads JUDGE0_URL / JUDGE0_AUTH_TOKEN / MONGODB_URI from .env.local.
// Site Workers cache the result for up to 5 minutes.

import { MongoClient } from "mongodb";
import { runRuntimeCheck } from "../lib/judge/runtimeCheck.mjs";

const apply = process.argv.includes("--apply");
const uri = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/coding-club";
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 10000 });

try {
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "coding-club");
  const report = await runRuntimeCheck({
    db,
    url: process.env.JUDGE0_URL,
    token: process.env.JUDGE0_AUTH_TOKEN,
    force: true,
    all: true,
    dryRun: !apply,
    log: (line) => console.log(line),
  });
  if (!report.ran) {
    console.log(`Didn't run: ${report.reason}`);
    process.exitCode = 1;
  } else {
    console.log(`\nJudge0 server version: ${report.judge0Version ?? "unknown"}`);
    for (const l of report.languages) {
      const change = l.to ? ` -> ${l.to}` : "";
      console.log(`${l.key.padEnd(11)} ${l.from}${change}  [${l.status}]${l.reason ? `\n            ${l.reason}` : ""}`);
    }
    if (!apply && report.languages.some((l) => l.status === "would test")) {
      console.log("\nRun with -- --apply to test those versions and switch to the ones that pass.");
    }
  }
} catch (error) {
  console.error("Version check failed:", error.message);
  process.exitCode = 1;
} finally {
  await client.close();
}
