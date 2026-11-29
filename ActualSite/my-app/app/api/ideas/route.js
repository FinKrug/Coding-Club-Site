import { getSession } from "@/lib/session";
import { createIdea } from "@/lib/ideas";
import { jsonError, readJson, rejectCrossSite } from "@/lib/authHelpers";

// POST /api/ideas  { title, description, category } -> { id }
// Posts a new idea to the ideas board. Members only.
export async function POST(request) {
  const crossSite = rejectCrossSite(request);
  if (crossSite) return crossSite;
  const session = await getSession();
  if (!session) return jsonError("Sign in to share an idea.", 401, { signIn: true });

  const body = await readJson(request);
  if (!body) return jsonError("Send JSON with a title and description.");
  try {
    const result = await createIdea({ userId: session.userId, ...body });
    if (result.error) return jsonError(result.error, 400);
    return Response.json(result);
  } catch (error) {
    console.error("Failed to save idea:", error);
    return jsonError("Couldn't save your idea right now. Please try again.", 503);
  }
}
