import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { getSessionUser } from "@/lib/auth";
import { requestAccess } from "./actions";

const STEPS = [
  ["01", "One interviewer roster", "Faculty, alumni, founders and paid experts in one searchable pool, with load caps so nobody is over-asked."],
  ["02", "Booking without WhatsApp", "Slots, quotas and calendar invites with a Meet link, for PGP, UG and Ascend schedules alike."],
  ["03", "Feedback that is written down", "A two-minute rubric after every mock. Students see exactly what to fix before the real interview."],
  ["04", "Payouts that reconcile", "A paid session becomes payable only when feedback is in. Month-end export goes straight to finance."],
] as const;

export default async function Landing({ searchParams }: { searchParams: Promise<{ request?: string; reason?: string }> }) {
  const sp = await searchParams;
  const { user, role } = await getSessionUser();
  const inApp = user && (role === "admin" || role === "leadership");

  return (
    <div className="lp">
      <header className="lp-nav">
        <Wordmark />
        <nav>
          <a href="#how">How it works</a>
          <a href="#request">Request access</a>
          {inApp ? <Link className="btn" href="/admin">Open dashboard</Link> : <Link className="btn" href="/login">Placement team sign in</Link>}
        </nav>
      </header>

      <section className="hero">
        <div>
          <div className="eyebrow">Mesa School of Business · Placement office</div>
          <h1>Every mock interview, <i>on the record.</i></h1>
          <p className="lead">
            The placement team&apos;s workspace for running 100+ mocks a cohort: interviewers, bookings, rubric feedback and
            payouts in one place, instead of sheets and group chats.
          </p>
          <div className="row">
            <Link className="btn" href="/login">Sign in with email</Link>
            <a className="btn ghost" href="#request">Request access</a>
          </div>
        </div>
        <div className="hero-card" aria-hidden>
          <div className="eyebrow" style={{ marginBottom: 8 }}>This week · PGP 2026-27</div>
          {[
            ["#16a34a", "Product case · Founder, fintech", "Completed", "Feedback in"],
            ["#16a34a", "Guesstimate · Alumni, Founder's Office", "Completed", "Feedback in"],
            ["#d97706", "Sales role-play · CXO", "Tomorrow 7 pm", "Invite sent"],
            ["#d97706", "Behavioural · Career coach", "Sat 11 am", "Invite sent"],
          ].map(([c, t, a, b]) => (
            <div className="row-i" key={t}>
              <div><span className="dot" style={{ background: c }} />{t}</div>
              <div style={{ textAlign: "right" }}><div style={{ fontSize: 13 }}>{a}</div><div className="muted" style={{ fontSize: 12 }}>{b}</div></div>
            </div>
          ))}
        </div>
      </section>

      <section className="steps" id="how">
        {STEPS.map(([n, t, d]) => (
          <div key={n}><div className="n">{n}</div><h3>{t}</h3><p>{d}</p></div>
        ))}
      </section>

      <section className="request" id="request">
        <div className="inner">
          <div>
            <h2>New to the placement team?</h2>
            <p>Request access and an admin will approve it. Accounts are by invitation only, because this workspace holds student feedback and interviewer payment details.</p>
          </div>
          {sp.request === "sent" ? (
            <div className="alert ok" style={{ alignSelf: "center" }}>Thanks. An admin will review your request and you&apos;ll get a sign-in email once approved.</div>
          ) : (
            <form action={requestAccess}>
              {sp.request === "error" && <div className="alert err full">{sp.reason ?? "Could not send the request."}</div>}
              <label>Full name<input name="full_name" required minLength={2} /></label>
              <label>Work email<input name="email" type="email" required /></label>
              <label className="full">Role<input name="team_role" placeholder="e.g. Placement manager, PGP" /></label>
              <label className="full">Anything the admin should know<textarea name="note" rows={3} /></label>
              <button className="btn" type="submit">Request access</button>
            </form>
          )}
        </div>
      </section>

      <footer className="lp-foot">
        <span>Mesa Placements · Mock interview workspace</span>
        <Link href="/login">Sign in</Link>
      </footer>
    </div>
  );
}
