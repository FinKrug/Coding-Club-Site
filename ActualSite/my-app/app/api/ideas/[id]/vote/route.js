import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { toggleVote } from "@/lib/ideas";
import { safeReturnTo, siteOrigin } from "@/lib/oauth";
import { rejectCrossSite } from "@/lib/authHelpers";

// POST /api/ideas/[id]/vote (the vote button, a plain form)
// Adds your vote, or takes it back if you'd already voted. Then sends you
// back to the page you voted from (form field `returnTo`).
export async function POST(request, { params }) {
  const crossSite = rejectCrossSite(request);
  if (crossSite) return crossSite;
  const { id } = await params;
  const form = await request.formData().catch(() => null);
  const returnTo = safeReturnTo(String(form?.get("returnTo") || `/ideas/${id}`));
  const origin = siteOrigin(request);

  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL(`/login?returnTo=${encodeURIComponent(returnTo)}`, origin), 303);
  try {
    await toggleVote({ ideaId: id, userId: session.userId });
  } catch (error) {
    console.error("Failed to vote:", error);
  }
  return NextResponse.redirect(new URL(returnTo, origin), 303);
}
