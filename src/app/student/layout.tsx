import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { Avatar } from "@/components/avatar";
import { requireStudent } from "@/lib/auth";
import { signOut } from "@/app/login/actions";
import { Nav } from "./nav";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await requireStudent();
  const { data: me } = await supabase.from("students").select("full_name, roll_no").eq("user_id", user.id).maybeSingle();
  const display = me?.full_name ?? user.email!.split("@")[0];
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/student" style={{ textDecoration: "none" }}><Wordmark /></Link>
        <Nav />
        <details className="profile">
          <summary>
            <Avatar name={display} size="xs" />
            <span className="who">
              <div style={{ fontWeight: 600 }}>{display}</div>
              <div className="muted" style={{ fontSize: 12 }}>{me?.roll_no ?? user.email}</div>
            </span>
          </summary>
          <div className="menu">
            <form action={signOut}><button type="submit" style={{ width: "100%" }}>Sign out</button></form>
          </div>
        </details>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
