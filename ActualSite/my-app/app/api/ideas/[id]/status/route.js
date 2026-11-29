import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isDev, updateIdeaStatus } from "@/lib/ideas";
import { siteOrigin } from "@/lib/oauth";
import { rejectCrossSite } from "@/lib/authHelpers";

// POST /api/ideas/[id]/status (the developer panel on an idea's page)
// Form fields: status, note, reward ("none" | "points" | "duck").
// Developers only (users with role "dev"; see scripts/set-role.mjs).
export async function POST(request, { params }) {
  const crossSite = rejectCrossSite(request);
  if (crossSite) return crossSite;
  const { id } = await params;
  const origin = siteOrigin(request);
  const back = (query = "") => NextResponse.redirect(new URL(`/ideas/${id}${query}#dev`, origin), 303);

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL(`/login?returnTo=/ideas/${id}`, origin), 303);
  try {
    if (!(await isDev(session.userId))) return back("?devError=forbidden");
    const form = await request.formData();
    const result = await updateIdeaStatus({
      ideaId: id,
      status: String(form.get("status") || ""),
      note: String(form.get("note") || ""),
      reward: String(form.get("reward") || "none"),
      devId: session.userId,
    });
    if (!result.ok) return back("?devError=invalid");
    if (result.error) return back("?devError=already-rewarded");
    return back(result.rewarded ? `?saved=1&rewarded=${result.rewarded}` : "?saved=1");
  } catch (error) {
    console.error("Failed to update idea:", error);
    return back("?devError=failed");
  }
}
