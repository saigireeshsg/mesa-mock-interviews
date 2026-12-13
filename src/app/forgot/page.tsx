import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { GoogleButton, OrLine } from "@/components/google-button";
import { sendReset } from "./actions";

export const metadata = { title: "Reset password · Mesa Mock Interviews" };

export default async function Forgot({ searchParams }: { searchParams: Promise<{ role?: string; sent?: string }> }) {
  const sp = await searchParams;
  const role = sp.role === "placement" ? "placement" : "interviewer";
  return (
    <AuthShell>
      <Link className="back" href={`/?role=${role}`}>← Back to sign in</Link>
      {sp.sent ? (
        <>
          <h1 style={{ marginTop: 14 }}>Check your inbox</h1>
          <p className="muted">If that email is on our list, a reset link is on its way. Open it on this device. It can take a minute, and it may land in spam.</p>
        </>
      ) : (
        <>
          <h1 style={{ marginTop: 14 }}>Reset your password</h1>
          <p className="muted" style={{ margin: 0 }}>We&apos;ll email you a link to set a new one.</p>
          {role === "interviewer" && (
            <div style={{ marginTop: 20 }}>
              <GoogleButton label="Skip this, continue with Google" />
              <OrLine />
            </div>
          )}
          <form action={sendReset} style={role === "interviewer" ? { marginTop: 0 } : undefined}>
            <input type="hidden" name="role" value={role} />
            <label>Email<input name="email" type="email" required autoComplete="email" placeholder="you@company.com" /></label>
            <button className="btn" type="submit" style={{ justifyContent: "center" }}>Email me a reset link</button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
