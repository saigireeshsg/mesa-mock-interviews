import Link from "next/link";
import { AuthShell } from "@/components/auth-shell";
import { PasswordPair } from "@/components/password-pair";
import { getSessionUser } from "@/lib/auth";
import { setNewPassword } from "./actions";

export const metadata = { title: "New password · Mesa Mock Interviews" };

export default async function Reset({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const sp = await searchParams;
  const { user } = await getSessionUser();
  return (
    <AuthShell>
      {user ? (
        <>
          <h1>Set a new password</h1>
          <p className="muted" style={{ margin: 0 }}>For {user.email}. You&apos;ll go straight to your portal after this.</p>
          {sp.error && <div className="alert err" style={{ marginTop: 16, marginBottom: 0 }}>{sp.error}</div>}
          <form action={setNewPassword}>
            <PasswordPair autoFocus />
            <button className="btn" type="submit" style={{ justifyContent: "center" }}>Save and continue</button>
          </form>
        </>
      ) : (
        <>
          <h1>This link has expired</h1>
          <p className="muted">Reset links work once, on the device that asked for them.</p>
          <p style={{ marginTop: 16 }}><Link className="btn" href="/forgot">Send a new link</Link></p>
        </>
      )}
    </AuthShell>
  );
}
