import { sendMagicLink } from "./actions";

const ERRORS: Record<string, string> = {
  email: "Enter a valid email address.",
  not_admin: "This account does not have placement-team access.",
  auth: "That sign-in link has expired or was already used. Request a new one.",
};

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  return (
    <main className="center">
      <div className="card">
        <h1>Mesa Mock Interviews</h1>
        <p className="muted">Placement team sign-in. We email you a one-time link; no password.</p>
        {sp.error && <div className="alert err">{ERRORS[sp.error] ?? "Something went wrong."}</div>}
        {sp.sent ? (
          <div className="alert ok">If this email has access, a sign-in link is on its way. It expires in 1 hour.</div>
        ) : (
          <form action={sendMagicLink}>
            <input type="hidden" name="next" value={sp.next ?? "/admin/interviewers"} />
            <label>
              Work email
              <input name="email" type="email" required autoComplete="email" placeholder="you@mesaschool.co" />
            </label>
            <button className="btn" type="submit">Email me a sign-in link</button>
          </form>
        )}
      </div>
    </main>
  );
}
