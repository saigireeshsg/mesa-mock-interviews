import Link from "next/link";
import { redirect } from "next/navigation";
import { MesaMark } from "@/components/brand";
import { Icon } from "@/components/icons";
import { getSessionUser } from "@/lib/auth";
import { signIn } from "./login/actions";
import { GoogleButton, OrLine } from "@/components/google-button";

const ERRORS: Record<string, string> = {
  invalid: "Email or password is incorrect.",
  not_admin: "This account does not have placement-unit access.",
  not_interviewer: "This email is not set up as an interviewer. Ask the placement team.",
  not_student: "This email is not on a Mesa cohort list. Use your Mesa email, or ask the placement team.",
  missing: "Enter your email and password.",
  google_off: "Google sign-in is not set up yet. Use your email and password.",
  google_denied: "Google sign-in was cancelled.",
  google_state: "That sign-in took too long. Try again.",
  google_unverified: "Google did not confirm that email address. Try another account.",
  google_unknown: "That Google account is not on the interviewer list. Use the email the placement team invited.",
  google_exchange: "Google sign-in failed. Try again, or use your password.",
  link: "That link has expired. Ask for a new one below.",
};
const NOTES: Record<string, string> = {
  reset: "Password updated. Sign in with the new one.",
};

const ROLES = [
  { key: "placement", title: "Placement unit", desc: "Onboard interviewers and track every mock.", I: Icon.users, live: true },
  { key: "interviewer", title: "Interviewer", desc: "Set your hours, share your booking link, see your mocks.", I: Icon.clock, live: true },
  { key: "student", title: "Student", desc: "Book mocks, read feedback, see if you are ready.", I: Icon.grad, live: true },
] as const;

export default async function Landing({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user, role } = await getSessionUser();
  if (user && role === "admin") redirect("/admin");
  if (user && role === "interviewer") redirect("/interviewer");
  if (user && role === "student") redirect("/student");
  const picked = ROLES.find((r) => r.key === sp.role && r.live);

  return (
    <div className="split">
      <section className="brand-pane">
        <div className="brand-top"><MesaMark size={30} /><span>Mesa School of Business</span></div>
        <div className="copy">
          <h1>Mock Interviews</h1>
          <p>Practice interviews for Mesa students, with feedback after every round.</p>
          <ul>
            <li>Schedule mock interviews</li>
            <li>Interviewers share written feedback</li>
            <li>Track every student&apos;s progress</li>
          </ul>
        </div>
        <div className="foot">© {new Date().getFullYear()} Mesa School of Business</div>
      </section>

      <section className="role-pane">
        <div className="inner">
          {picked ? (
            <>
              <Link className="back" href="/">← All roles</Link>
              <h2 style={{ marginTop: 14 }}>{picked.title} sign in</h2>
              <p className="muted" style={{ margin: 0 }}>{picked.key === "interviewer" ? "Use the Google account or email the placement team invited." : picked.key === "student" ? "Use your Mesa email." : "Use the email and password your admin gave you."}</p>
              {sp.error && <div className="alert err" style={{ marginTop: 16 }}>{ERRORS[sp.error] ?? "Something went wrong."}</div>}
              {sp.note && NOTES[sp.note] && <div className="alert ok" style={{ marginTop: 16 }}>{NOTES[sp.note]}</div>}
              {picked.key !== "placement" && <div style={{ marginTop: 20 }}><GoogleButton as={picked.key === "student" ? "student" : undefined} /><OrLine /></div>}
              <form action={signIn} className="role-form" style={picked.key !== "placement" ? { marginTop: 0 } : undefined}>
                <input type="hidden" name="role" value={picked.key} />
                <input type="hidden" name="next" value={sp.next ?? ""} />
                <label>Email<input name="email" type="email" required autoComplete="email" autoFocus={picked.key === "placement"} placeholder="you@company.com" /></label>
                <label>Password<input name="password" type="password" required autoComplete="current-password" minLength={6} /></label>
                <button className="btn" type="submit" style={{ justifyContent: "center" }}>Sign in</button>
              </form>
              <div className="form-foot">
                <Link href={`/forgot?role=${picked.key}`}>Forgot password?</Link>
                {picked.key === "interviewer" && <span className="muted">First time? Use the link in your invite.</span>}
                {picked.key === "student" && <Link href="/forgot?role=student&first=1">First time? Set your password</Link>}
              </div>
            </>
          ) : (
            <>
              <h2>Who&apos;s signing in?</h2>
              <p className="muted" style={{ margin: 0 }}>Pick your role to continue.</p>
              <div className="roles">
                {ROLES.map(({ key, title, desc, I, live }) =>
                  live ? (
                    <Link key={key} href={`/?role=${key}`} className="role">
                      <span className="ic"><I /></span>
                      <span><div className="t">{title}</div><div className="d">{desc}</div></span>
                      <span className="go">→</span>
                    </Link>
                  ) : (
                    <div key={key} className="role off" aria-disabled>
                      <span className="ic"><I /></span>
                      <span><div className="t">{title}</div><div className="d">{desc}</div></span>
                      <span className="tag">Soon</span>
                    </div>
                  ),
                )}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
