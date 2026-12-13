import Link from "next/link";
import { Wordmark } from "@/components/brand";
import { Avatar } from "@/components/avatar";
import { requireInterviewer } from "@/lib/auth";
import { signOut } from "@/app/login/actions";
import { Nav } from "./nav";

export default async function InterviewerLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user, name } = await requireInterviewer();
  const { data: me } = await supabase.from("interviewers").select("full_name, photo_url").eq("user_id", user.id).maybeSingle();
  const display = me?.full_name ?? name ?? user.email!.split("@")[0];
  return (
    <div className="shell">
      <aside className="side">
        <Link href="/interviewer" style={{ textDecoration: "none" }}><Wordmark /></Link>
        <Nav />
        <details className="profile">
          <summary>
            <Avatar name={display} src={me?.photo_url ?? null} size="xs" />
            <span className="who">
              <div style={{ fontWeight: 600 }}>{display}</div>
              <div className="muted" style={{ fontSize: 12 }}>{user.email}</div>
            </span>
          </summary>
          <div className="menu">
            <Link href="/interviewer/profile">Edit profile</Link>
            <form action={signOut}><button type="submit" style={{ width: "100%" }}>Sign out</button></form>
          </div>
        </details>
      </aside>
      <main className="main">{children}</main>
    </div>
  );
}
