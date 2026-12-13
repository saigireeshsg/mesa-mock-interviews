import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { signOut } from "@/app/login/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, name } = await requireAdmin();
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">Mesa Placements</div>
        <Link href="/admin/interviewers">Interviewers</Link>
        <span className="soon">Programs &amp; cohorts</span>
        <span className="soon">Students</span>
        <span className="soon">Sessions</span>
        <span className="soon">Payouts</span>
        <form action={signOut}>
          <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 6 }}>{name ?? user.email}</div>
          <button className="btn ghost small" style={{ color: "#fff", borderColor: "rgba(255,255,255,.3)" }}>Sign out</button>
        </form>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}
