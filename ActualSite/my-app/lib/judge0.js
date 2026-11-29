// Sends one program to the hosted Judge0 server and waits for the result.
// Server-only: uses JUDGE0_URL / JUDGE0_AUTH_TOKEN.
//
// `languageId` is the site's language id (lib/judge/languageList.mjs); it's
// run on the newest working version Judge0 has for it (lib/runtimes.js).
import { submitToJudge0, Judge0Error } from "@/lib/judge/judge0Api.mjs";
import { judge0IdFor } from "@/lib/runtimes";

export { Judge0Error };

export async function executeOnJudge0(job) {
  try {
    return await submitToJudge0({
      url: process.env.JUDGE0_URL,
      token: process.env.JUDGE0_AUTH_TOKEN,
      ...job,
      languageId: await judge0IdFor(job.languageId),
    });
  } catch (error) {
    if (error instanceof Judge0Error && error.details) console.error("Judge0 error:", error.details);
    throw error;
  }
}
