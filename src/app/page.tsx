import Link from "next/link";
import { redirect } from "next/navigation";
import { MesaMark, Wordmark } from "@/components/brand";
import { Icon } from "@/components/icons";
import { getSessionUser } from "@/lib/auth";
import { signIn } from "./login/actions";

const ERRORS: Record<string, string> = {
  invalid: "Email or password is incorrect.",
  not_admin: "This account does not have placement-unit access.",
  missing: "Enter your email and password.",
};

const ROLES = [
  { key: "placement", title: "Placement unit", desc: "Onboard interviewers and track every mock.", I: Icon.users, live: true },
  { key: "interviewer", title: "Interviewer", desc: "See your mocks and submit feedback.", I: Icon.clock, live: false },
  { key: "student", title: "Student", desc: "Book mocks and read your feedback.", I: Icon.grad, live: false },
] as const;

export default async function Landing({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { user, role } = await getSessionUser();
  if (user && role === "admin") redirect("/admin");
  const picked = ROLES.find((r) => r.key === sp.role && r.live);

  return (
    <div className="split">
      <section className="brand-pane">
        <Wordmark />
        <MesaMark size={520} className="big-m" />
        <div className="copy">
          <div className="eyebrow">Mesa School of Business · Placement office</div>
          <h1>Every mock interview, <i>on the record.</i></h1>
          <p>The internal workspace where the placement unit onboards interviewers and tracks every mock they run, cohort by cohort.</p>
        </div>
        <div className="facts">
          <div><b>100+</b><span>mocks with startup leaders</span></div>
          <div><b>3</b><span>programs: PGP, UG, Ascend</span></div>
          <div><b>1</b><span>roster instead of sheets</span></div>
        </div>
      </section>

      <section className="role-pane">
        <div className="inner">
          {picked ? (
            <>
              <Link className="back" href="/">← All roles</Link>
              <h2 style={{ marginTop: 14 }}>{picked.title} sign in</h2>
              <p className="muted" style={{ margin: 0 }}>Use the email and password your admin gave you.</p>
              {sp.error && <div className="alert err" style={{ marginTop: 16 }}>{ERRORS[sp.error] ?? "Something went wrong."}</div>}
              <form action={signIn} className="role-form">
                <input type="hidden" name="role" value={picked.key} />
                <input type="hidden" name="next" value={sp.next ?? "/admin"} />
                <label>Work email<input name="email" type="email" required autoComplete="email" autoFocus placeholder="you@mesaschool.co" /></label>
                <label>Password<input name="password" type="password" required autoComplete="current-password" minLength={6} /></label>
                <button className="btn" type="submit" style={{ justifyContent: "center" }}>Sign in</button>
              </form>
              <p className="muted" style={{ fontSize: 13, marginTop: 18 }}>Accounts are created by the Mesa admin team. Forgot your password? Ask an admin to reset it.</p>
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
