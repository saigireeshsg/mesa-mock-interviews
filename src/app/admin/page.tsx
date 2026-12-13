import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { FORMATS, label } from "@/lib/taxonomy";

const fmt = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function Overview() {
  const { supabase, name } = await requireAdmin();
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [ivs, month, pendingFb, reqs, upcoming] = await Promise.all([
    supabase.from("interviewers").select("status, is_paid"),
    supabase.from("sessions").select("status").gte("scheduled_at", monthStart.toISOString()),
    supabase.from("enrollment_coverage").select("feedback_pending"),
    supabase.from("access_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("sessions").select("id, scheduled_at, format, status, interviewers(full_name), students(full_name)")
      .eq("status", "scheduled").gte("scheduled_at", new Date().toISOString()).order("scheduled_at").limit(8),
  ]);
  const iv = ivs.data ?? [];
  const sessions = month.data ?? [];
  const fbPending = (pendingFb.data ?? []).reduce((a, r) => a + (r.feedback_pending ?? 0), 0);

  const kpis: [string, number | string, string?][] = [
    ["Active interviewers", iv.filter((i) => i.status === "active").length, `${iv.filter((i) => i.is_paid).length} paid`],
    ["Awaiting activation", iv.filter((i) => ["invited", "pending_approval", "profile_complete"].includes(i.status)).length],
    ["Mocks this month", sessions.filter((s) => s.status !== "cancelled").length, `${sessions.filter((s) => s.status === "completed").length} completed`],
    ["Feedback pending", fbPending],
    ["Access requests", reqs.count ?? 0],
  ];

  return (
    <>
      <div className="head">
        <div><div className="crumb">Overview</div><h1>Good to see you{name ? `, ${name.split(" ")[0]}` : ""}.</h1></div>
        <Link className="btn" href="/admin/interviewers/new">+ Add interviewer</Link>
      </div>
      <div className="kpis">
        {kpis.map(([l, v, s]) => <div className="kpi" key={l}><div className="v">{v}</div><div className="l">{l}{s ? ` · ${s}` : ""}</div></div>)}
      </div>
      <div className="panel" style={{ padding: 0 }}>
        <div style={{ padding: "16px 18px 4px" }}><h2>Upcoming mocks</h2></div>
        <table>
          <thead><tr><th>When (IST)</th><th>Student</th><th>Interviewer</th><th>Format</th></tr></thead>
          <tbody>
            {(upcoming.data ?? []).map((s) => (
              <tr key={s.id}>
                <td>{fmt(s.scheduled_at)}</td>
                <td>{(s.students as unknown as { full_name: string } | null)?.full_name}</td>
                <td>{(s.interviewers as unknown as { full_name: string } | null)?.full_name}</td>
                <td>{label(FORMATS, s.format)}</td>
              </tr>
            ))}
            {!upcoming.data?.length && <tr><td colSpan={4} className="empty">No mocks scheduled yet. Booking arrives with the Sessions screen.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
