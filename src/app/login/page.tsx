import Link from "next/link";
import { MesaMark } from "@/components/brand";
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
        <Link href="/" aria-label="Home"><MesaMark size={34} /></Link>
        <h1>Placement team sign in</h1>
        <p className="muted" style={{ margin: 0 }}>We&apos;ll email you a one-time sign-in link. No password to remember.</p>
        {sp.error && <div className="alert err" style={{ marginTop: 16 }}>{ERRORS[sp.error] ?? "Something went wrong."}</div>}
        {sp.sent ? (
          <div className="alert ok" style={{ marginTop: 16 }}>If this email has access, a sign-in link is on its way. It expires in 1 hour.</div>
        ) : (
          <form action={sendMagicLink}>
            <input type="hidden" name="next" value={sp.next ?? "/admin"} />
            <label>Work email<input name="email" type="email" required autoComplete="email" placeholder="you@mesaschool.co" /></label>
            <button className="btn" type="submit" style={{ justifyContent: "center" }}>Email me a sign-in link</button>
          </form>
        )}
        <p className="muted" style={{ fontSize: 13, marginTop: 20, marginBottom: 0 }}>
          No account? <Link href="/#request">Request access</Link>
        </p>
      </div>
    </main>
  );
}
