import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { FORMATS, FUNCTIONS, KINDS, STATUSES, label } from "@/lib/taxonomy";

type SP = { q?: string; fn?: string; format?: string; paid?: string; status?: string; program?: string; on?: string };

type Row = {
  interviewer_id: string; full_name: string; organisation: string | null; kind: string; is_internal: boolean;
  is_paid: boolean; status: string; functions: string[]; formats: string[]; sessions_done: number; no_shows: number;
  avg_rating: number | null; last_asked_at: string | null; sessions_this_month: number; max_sessions_per_month: number;
  open_slots_in_window: number;
};

// "Available on" a date means an open slot that day in IST.
function istDay(d: string) {
  const from = new Date(`${d}T00:00:00+05:30`);
  return { from: from.toISOString(), to: new Date(from.getTime() + 86_400_000).toISOString() };
}

export default async function Interviewers({ searchParams }: { searchParams: Promise<SP> }) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const window = sp.on ? istDay(sp.on) : null;

  const [{ data, error }, { data: programs }, { data: emails }] = await Promise.all([
    supabase.rpc("search_interviewers", {
      p_function: sp.fn || null,
      p_format: sp.format || null,
      p_from: window?.from ?? null,
      p_to: window?.to ?? null,
      p_paid: sp.paid === "paid" ? true : sp.paid === "unpaid" ? false : null,
      p_program: sp.program || null,
      p_include_inactive: sp.status !== "active",
    }),
    supabase.from("programs").select("id, code").order("code"),
    supabase.from("interviewers").select("id, email"),
  ]);

  const emailOf = new Map((emails ?? []).map((e) => [e.id, e.email as string]));
  const q = (sp.q ?? "").toLowerCase();
  const rows = ((data ?? []) as Row[]).filter((r) =>
    (!sp.status || r.status === sp.status) &&
    (!q || [r.full_name, r.organisation ?? "", emailOf.get(r.interviewer_id) ?? ""].some((s) => s.toLowerCase().includes(q))),
  );
  const filtered = Object.values(sp).some(Boolean);

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">Workspace</div><h1>Interviewers</h1>
          <div className="muted">Least recently asked first, so the same founders are not asked every week.</div>
        </div>
        <Link className="btn" href="/admin/interviewers/new">+ Add interviewer</Link>
      </div>

      <form className="panel filters" method="get">
        <label>Search<input name="q" defaultValue={sp.q} placeholder="Name, company or email" /></label>
        <label>Function
          <select name="fn" defaultValue={sp.fn ?? ""}><option value="">Any</option>{FUNCTIONS.map((f) => <option key={f}>{f}</option>)}</select>
        </label>
        <label>Format
          <select name="format" defaultValue={sp.format ?? ""}><option value="">Any</option>{FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label>Available on<input type="date" name="on" defaultValue={sp.on} /></label>
        <label>Paid
          <select name="paid" defaultValue={sp.paid ?? ""}><option value="">Any</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option></select>
        </label>
        <label>Status
          <select name="status" defaultValue={sp.status ?? ""}><option value="">Any</option>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <div className="row">
          <button className="btn" type="submit">Filter</button>
          {filtered && <Link className="btn ghost" href="/admin/interviewers">Clear</Link>}
        </div>
        {(programs ?? []).length > 0 && (
          <label style={{ gridColumn: "1 / 2" }}>Program
            <select name="program" defaultValue={sp.program ?? ""}><option value="">Any</option>{programs!.map((p) => <option key={p.id} value={p.id}>{p.code}</option>)}</select>
          </label>
        )}
      </form>

      {error && <div className="alert err">{error.message}</div>}

      <div className="panel" style={{ padding: 0 }}>
        <table>
          <thead>
            <tr><th>Interviewer</th><th>Expertise</th><th>Status</th><th>This month</th><th>Done / no-shows</th><th>Rating</th><th>Last asked</th>{window && <th>Open slots</th>}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.interviewer_id}>
                <td>
                  <Link href={`/admin/interviewers/${r.interviewer_id}`}><strong>{r.full_name}</strong></Link>
                  <div className="muted">{[r.organisation, label(KINDS, r.kind), r.is_internal ? "Internal" : "External"].filter(Boolean).join(" · ")}</div>
                </td>
                <td>
                  {r.functions.map((f) => <span key={f} className="chip">{f}</span>)}
                  <div className="muted" style={{ fontSize: 12 }}>{r.formats.map((f) => label(FORMATS, f)).join(", ")}</div>
                </td>
                <td>
                  <span className={`badge ${r.status}`}>{label(STATUSES, r.status)}</span>{" "}
                  {r.is_paid && <span className="badge paid">Paid</span>}
                </td>
                <td>{r.sessions_this_month} / {r.max_sessions_per_month}</td>
                <td>{r.sessions_done} / {r.no_shows}</td>
                <td>{r.avg_rating ?? "–"}</td>
                <td>{r.last_asked_at ? new Date(r.last_asked_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "Never"}</td>
                {window && <td>{r.open_slots_in_window}</td>}
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={8} className="muted" style={{ padding: 24, textAlign: "center" }}>
                {filtered ? "No interviewers match these filters." : "No interviewers yet. Add your first one."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="muted">{rows.length} interviewer{rows.length === 1 ? "" : "s"}</div>
    </>
  );
}
