import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isDev, setPrizeHandedOut } from "@/lib/ideas";
import { siteOrigin } from "@/lib/oauth";
import { rejectCrossSite } from "@/lib/authHelpers";

// POST /api/dev/prizes (buttons on /dev/prizes)
// Form fields: prizeId, handedOut ("1" = mark handed out, "0" = undo).
// Developers only.
export async function POST(request) {
  const crossSite = rejectCrossSite(request);
  if (crossSite) return crossSite;
  const origin = siteOrigin(request);
  const session = await getSession();
  if (!session) return NextResponse.redirect(new URL("/login?returnTo=/dev/prizes", origin), 303);
  try {
    if (!(await isDev(session.userId))) return NextResponse.redirect(new URL("/dev/prizes", origin), 303);
    const form = await request.formData();
    await setPrizeHandedOut({
      prizeId: String(form.get("prizeId") || ""),
      handedOut: form.get("handedOut") === "1",
      devId: session.userId,
    });
  } catch (error) {
    console.error("Failed to update prize:", error);
    return NextResponse.redirect(new URL("/dev/prizes?error=1", origin), 303);
  }
  const show = request.headers.get("referer")?.includes("show=all") ? "?show=all" : "";
  return NextResponse.redirect(new URL(`/dev/prizes${show}`, origin), 303);
}
