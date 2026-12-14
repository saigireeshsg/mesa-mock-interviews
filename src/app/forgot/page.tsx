import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { GoogleButton, OrLine } from "@/components/google-button";
import { sendReset } from "./actions";

export const metadata = { title: "Reset password · Mesa Mock Interviews" };

export default async function Forgot({ searchParams }: { searchParams: Promise<{ role?: string; sent?: string; first?: string }> }) {
  const sp = await searchParams;
  const role = sp.role === "placement" || sp.role === "student" ? sp.role : "interviewer";
  const first = !!sp.first;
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
          <h1 style={{ marginTop: 14 }}>{first ? "Set your password" : "Reset your password"}</h1>
          <p className="muted" style={{ margin: 0 }}>{first ? "Enter the email Mesa has on file. We'll send a link to set your password." : "We'll email you a link to set a new one."}</p>
          {role !== "placement" && (
            <div style={{ marginTop: 20 }}>
              <GoogleButton label="Skip this, continue with Google" as={role === "student" ? "student" : undefined} />
              <OrLine />
            </div>
          )}
          <form action={sendReset} style={role !== "placement" ? { marginTop: 0 } : undefined}>
            <input type="hidden" name="role" value={role} />
            <label>Email<input name="email" type="email" required autoComplete="email" placeholder="you@company.com" /></label>
            <button className="btn" type="submit" style={{ justifyContent: "center" }}>{first ? "Email me the link" : "Email me a reset link"}</button>
          </form>
        </>
      )}
    </AuthShell>
  );
}
