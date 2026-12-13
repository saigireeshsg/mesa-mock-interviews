import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { requireAdmin } from "@/lib/auth";
import { signOut } from "@/app/login/actions";
import { Nav } from "./nav";

const initials = (s: string) => s.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, name, role } = await requireAdmin();
  const { count } = await supabase.from("access_requests").select("id", { count: "exact", head: true }).eq("status", "pending");
  const display = name ?? user.email!.split("@")[0];
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/" style={{ textDecoration: "none" }}><Wordmark /></Link>
        <Nav pending={count ?? 0} />
        <details className="profile">
          <summary>
            <span className="avatar">{initials(display)}</span>
            <span className="who">
              <div style={{ fontWeight: 600 }}>{display}</div>
              <div className="muted" style={{ fontSize: 12 }}>{user.email}</div>
            </span>
          </summary>
          <div className="menu">
            <span className="muted" style={{ fontSize: 12, padding: "2px 10px" }}>Role: {role === "admin" ? "Placement admin" : role}</span>
            <Link href="/admin/settings">Profile &amp; calendar</Link>
            <form action={signOut}><button type="submit" style={{ width: "100%" }}>Sign out</button></form>
          </div>
        </details>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
