import Link from "next/link";
import { redirect } from "next/navigation";
import { MesaMark } from "@/components/brand";
import { Icon } from "@/components/icons";
import { getSessionUser } from "@/lib/auth";
import { signIn } from "./login/actions";

const ERRORS: Record<string, string> = {
  invalid: "Email or password is incorrect.",
  not_admin: "This account does not have placement-unit access.",
  not_interviewer: "This email is not set up as an interviewer. Ask the placement team.",
  missing: "Enter your email and password.",
};

const ROLES = [
  { key: "placement", title: "Placement unit", desc: "Onboard interviewers and track every mock.", I: Icon.users, live: true },
  { key: "interviewer", title: "Interviewer", desc: "Set your hours, share your booking link, see your mocks.", I: Icon.clock, live: true },
  { key: "student", title: "Student", desc: "Book mocks and read your feedback.", I: Icon.grad, live: false },
] as const;

export default async function Landing({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user, role } = await getSessionUser();
  if (user && role === "admin") redirect("/admin");
  if (user && role === "interviewer") redirect("/interviewer");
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
              <p className="muted" style={{ margin: 0 }}>{picked.key === "interviewer" ? "Use the email the placement team invited and the password you set during onboarding." : "Use the email and password your admin gave you."}</p>
              {sp.error && <div className="alert err" style={{ marginTop: 16 }}>{ERRORS[sp.error] ?? "Something went wrong."}</div>}
              <form action={signIn} className="role-form">
                <input type="hidden" name="role" value={picked.key} />
                <input type="hidden" name="next" value={sp.next ?? ""} />
                <label>Work email<input name="email" type="email" required autoComplete="email" autoFocus placeholder="you@mesaschool.co" /></label>
                <label>Password<input name="password" type="password" required autoComplete="current-password" minLength={6} /></label>
                <button className="btn" type="submit" style={{ justifyContent: "center" }}>Sign in</button>
              </form>
              <p className="muted" style={{ fontSize: 13, marginTop: 18 }}>Forgot your password? Ask an admin to reset it.</p>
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
