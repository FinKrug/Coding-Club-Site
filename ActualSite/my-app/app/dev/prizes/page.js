import Link from "next/link";
import { notFound } from "next/navigation";
import { getSession } from "@/lib/session";
import { isDev, listPrizes } from "@/lib/ideas";

export const metadata = {
  title: "Prizes — Neumont Coding Club",
};

export const dynamic = "force-dynamic";

const formatDate = (date) =>
  new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

// /dev/prizes: rubber ducks members have earned (for finishing weeks of
// challenges, or for ideas that shipped), so whoever's at the meeting
// knows who to give one to. Developers only; everyone else gets a 404.
export default async function PrizesPage({ searchParams }) {
  const { show, error } = await searchParams;
  const session = await getSession();
  if (!session || !(await isDev(session.userId).catch(() => false))) notFound();

  const all = show === "all";
  let prizes = null;
  try {
    prizes = await listPrizes({ includeHandedOut: all });
  } catch (err) {
    console.error("Failed to load prizes:", err);
  }

  return (
    <div className="container ideas-page">
      <section className="hero">
        <span className="eyebrow">Developers</span>
        <h1>
          Prizes to <span className="accent">hand out</span>
        </h1>
        <p>Rubber ducks members have earned. Mark each one once you&apos;ve given it to them.</p>
      </section>

      <nav className="lb-tabs" aria-label="Which prizes">
        <Link href="/dev/prizes" className={`lb-tab${all ? "" : " active"}`}>
          Waiting
        </Link>
        <Link href="/dev/prizes?show=all" className={`lb-tab${all ? " active" : ""}`}>
          All
        </Link>
      </nav>

      {error && <p className="account-card-note account-error">Couldn&apos;t save that just now. Please try again.</p>}

      {!prizes ? (
        <p className="lb-empty">Couldn&apos;t load prizes right now.</p>
      ) : prizes.length === 0 ? (
        <p className="lb-empty">{all ? "No prizes earned yet." : "No ducks waiting. Everyone's been given theirs!"}</p>
      ) : (
        <div className="lb-table-wrap">
          <table className="lb-table">
            <thead>
              <tr>
                <th>Member</th>
                <th>For</th>
                <th>Earned</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {prizes.map((prize) => (
                <tr key={prize.id}>
                  <td>
                    🦆 {prize.name}
                    <div className="prize-email">{prize.email}</div>
                  </td>
                  <td>{prize.reason}</td>
                  <td>{formatDate(prize.earnedAt)}</td>
                  <td>
                    <form action="/api/dev/prizes" method="post">
                      <input type="hidden" name="prizeId" value={prize.id} />
                      <input type="hidden" name="handedOut" value={prize.handedOutAt ? "0" : "1"} />
                      <button type="submit" className={prize.handedOutAt ? "btn-ghost" : "btn-primary"}>
                        {prize.handedOutAt ? `Given ${formatDate(prize.handedOutAt)} · Undo` : "Mark given"}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
