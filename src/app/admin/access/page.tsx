import { requireAdmin } from "@/lib/auth";
import { decide, inviteStaff } from "./actions";

const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function Access({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const [{ data: reqs }, { data: staff }] = await Promise.all([
    supabase.from("access_requests").select("*").order("created_at", { ascending: false }).limit(100),
    supabase.from("staff_invites").select("email, role, full_name, created_at").order("created_at", { ascending: false }),
  ]);
  const pending = (reqs ?? []).filter((r) => r.status === "pending");
  const decided = (reqs ?? []).filter((r) => r.status !== "pending");

  return (
    <>
      <div className="head"><div><div className="crumb">Team</div><h1>Access requests</h1></div></div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <div className="panel" style={{ padding: 0 }}>
        <div style={{ padding: "16px 18px 4px" }}><h2>Waiting for you ({pending.length})</h2></div>
        <table>
          <thead><tr><th>Person</th><th>Role they gave</th><th>Note</th><th>Received</th><th>Decision</th></tr></thead>
          <tbody>
            {pending.map((r) => (
              <tr key={r.id}>
                <td><strong>{r.full_name}</strong><div className="muted">{r.email}</div></td>
                <td>{r.team_role ?? "–"}</td>
                <td style={{ maxWidth: 260 }}>{r.note ?? "–"}</td>
                <td>{when(r.created_at)}</td>
                <td>
                  <form action={decide} className="row">
                    <input type="hidden" name="id" value={r.id} />
                    <select name="role" defaultValue="admin" style={{ width: 150 }}>
                      <option value="admin">Placement admin</option>
                      <option value="leadership">Leadership (read-only)</option>
                    </select>
                    <button className="btn small" name="decision" value="approve">Approve</button>
                    <button className="btn danger small" name="decision" value="reject">Reject</button>
                  </form>
                </td>
              </tr>
            ))}
            {!pending.length && <tr><td colSpan={5} className="empty">No pending requests.</td></tr>}
          </tbody>
        </table>
      </div>

      <div className="two">
        <div className="panel" style={{ padding: 0 }}>
          <div style={{ padding: "16px 18px 4px" }}><h2>Placement team</h2></div>
          <table>
            <thead><tr><th>Person</th><th>Role</th><th>Added</th></tr></thead>
            <tbody>
              {(staff ?? []).map((s) => (
                <tr key={s.email}><td><strong>{s.full_name ?? s.email}</strong><div className="muted">{s.email}</div></td>
                  <td>{s.role === "admin" ? "Placement admin" : "Leadership"}</td><td>{when(s.created_at)}</td></tr>
              ))}
            </tbody>
          </table>
          {!!decided.length && <div className="muted" style={{ padding: "8px 18px 14px", fontSize: 12 }}>{decided.length} earlier request(s) decided.</div>}
        </div>
        <form action={inviteStaff} className="panel" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2>Invite a colleague directly</h2>
          <label>Full name<input name="full_name" /></label>
          <label>Work email<input name="email" type="email" required /></label>
          <label>Role
            <select name="role" defaultValue="admin"><option value="admin">Placement admin</option><option value="leadership">Leadership (read-only)</option></select>
          </label>
          <div><button className="btn small">Send invite</button></div>
        </form>
      </div>
    </>
  );
}
