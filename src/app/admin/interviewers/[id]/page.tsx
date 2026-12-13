import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { FORMATS, KINDS, STATUSES, label } from "@/lib/taxonomy";
import { InterviewerForm } from "../form";
import { addSlot, inviteInterviewer, saveCommercials, setStatus, withdrawSlot } from "../actions";

const fmt = (d: string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const CRITERIA = ["communication", "structure", "role_knowledge", "problem_solving", "self_presentation"] as const;

type Fb = { verdict: string; submitted_at: string } & Record<(typeof CRITERIA)[number], number>;
type Sess = {
  id: string; scheduled_at: string; duration_min: number; format: string; status: string; is_paid: boolean; rate_amount: number | null;
  students: { full_name: string; roll_no: string } | null; feedback: Fb | null; student_ratings: { interviewer_rating: number } | null;
};

export default async function InterviewerDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;

  const [{ data: iv }, { data: programs }, { data: links }, { data: comm }, { data: rates }, { data: slots }, { data: sessData }] =
    await Promise.all([
      supabase.from("interviewers").select("*").eq("id", id).maybeSingle(),
      supabase.from("programs").select("id, code, name").order("code"),
      supabase.from("interviewer_programs").select("program_id").eq("interviewer_id", id),
      supabase.from("interviewer_commercials").select("*").eq("interviewer_id", id).maybeSingle(),
      supabase.from("interviewer_rates").select("format, amount").eq("interviewer_id", id),
      supabase.from("availability_slots").select("id, starts_at, mode, status").eq("interviewer_id", id)
        .gte("ends_at", new Date().toISOString()).neq("status", "withdrawn").order("starts_at").limit(20),
      supabase.from("sessions")
        .select("id, scheduled_at, duration_min, format, status, is_paid, rate_amount, students(full_name, roll_no), feedback(*), student_ratings(interviewer_rating)")
        .eq("interviewer_id", id).order("scheduled_at", { ascending: false }).limit(200),
    ]);
  if (!iv) notFound();

  const sessions = (sessData ?? []) as unknown as Sess[];
  const done = sessions.filter((s) => s.status === "completed");
  const upcoming = sessions.filter((s) => s.status === "scheduled" && new Date(s.scheduled_at) > new Date());
  const ivNoShows = sessions.filter((s) => s.status === "no_show_interviewer").length;
  const withFb = done.filter((s) => s.feedback);
  const onTime = withFb.filter((s) => new Date(s.feedback!.submitted_at).getTime() - new Date(s.scheduled_at).getTime() <= (s.duration_min + 24 * 60) * 60_000).length;
  const ratings = sessions.map((s) => s.student_ratings?.interviewer_rating).filter((x): x is number => typeof x === "number");
  const avgRating = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : "–";
  const verdicts = { ready: 0, almost: 0, not_ready: 0 } as Record<string, number>;
  withFb.forEach((s) => { verdicts[s.feedback!.verdict] = (verdicts[s.feedback!.verdict] ?? 0) + 1; });
  const avgGiven = CRITERIA.map((c) => [c, withFb.length ? withFb.reduce((a, s) => a + s.feedback![c], 0) / withFb.length : 0] as const);
  const payable = done.filter((s) => s.is_paid && s.feedback).reduce((a, s) => a + Number(s.rate_amount ?? 0), 0);
  const blocked = done.filter((s) => s.is_paid && !s.feedback).length;

  const defaultRate = rates?.find((r) => r.format === "*")?.amount ?? "";
  const formatRates = new Map((rates ?? []).filter((r) => r.format !== "*").map((r) => [r.format, r.amount]));

  const kpis: [string, string | number, string?][] = [
    ["Mocks completed", done.length],
    ["Upcoming", upcoming.length, `${iv.max_sessions_per_month}/month cap`],
    ["Avg student rating", avgRating, `${ratings.length} ratings`],
    ["Feedback on time", withFb.length ? `${Math.round((onTime / withFb.length) * 100)}%` : "–", `${done.length - withFb.length} missing`],
    ["No-shows", ivNoShows],
    ...(iv.is_paid ? ([["Payable to date", inr(payable), blocked ? `${blocked} blocked on feedback` : undefined]] as [string, string, string?][]) : []),
  ];

  return (
    <>
      <div className="head">
        <div>
          <Link className="crumb" href="/admin/interviewers">← Interviewers</Link>
          <h1>{iv.full_name}</h1>
          <div className="muted">
            {[iv.designation, iv.organisation].filter(Boolean).join(", ") || label(KINDS, iv.kind)}
            {" · "}{iv.email}{" · "}{iv.is_internal ? "Internal" : "External"}{" · "}{iv.user_id ? "Has signed in" : "Not signed in yet"}
          </div>
          <div style={{ marginTop: 8 }}>
            {(iv.functions as string[]).map((f) => <span key={f} className="chip">{f}</span>)}
            {(iv.formats as string[]).map((f) => <span key={f} className="chip">{label(FORMATS, f)}</span>)}
          </div>
        </div>
        <div className="row">
          <span className={`badge ${iv.status}`}>{label(STATUSES, iv.status)}</span>
          {iv.is_paid && <span className="badge paid">Paid</span>}
          {!iv.user_id && (
            <form action={inviteInterviewer}><input type="hidden" name="id" value={id} /><button className="btn small">Send invite</button></form>
          )}
        </div>
      </div>

      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <div className="kpis">
        {kpis.map(([l, v, s]) => <div className="kpi" key={l}><div className="v">{v}</div><div className="l">{l}{s ? ` · ${s}` : ""}</div></div>)}
      </div>

      <div className="two">
        <div>
          <div className="panel" style={{ padding: 0 }}>
            <div style={{ padding: "16px 18px 4px" }}><h2>Session history</h2></div>
            <table>
              <thead><tr><th>When (IST)</th><th>Student</th><th>Format</th><th>Status</th><th>Verdict given</th></tr></thead>
              <tbody>
                {sessions.slice(0, 25).map((s) => (
                  <tr key={s.id}>
                    <td>{fmt(s.scheduled_at)}</td>
                    <td>{s.students?.full_name}<div className="muted" style={{ fontSize: 12 }}>{s.students?.roll_no}</div></td>
                    <td>{label(FORMATS, s.format)}</td>
                    <td><span className={`badge ${s.status}`}>{s.status.replaceAll("_", " ")}</span></td>
                    <td>{s.feedback ? <span className={`badge ${s.feedback.verdict}`}>{s.feedback.verdict.replace("_", " ")}</span>
                      : s.status === "completed" ? <span className="muted">feedback missing</span> : "–"}</td>
                  </tr>
                ))}
                {!sessions.length && <tr><td colSpan={5} className="empty">No sessions yet.</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="panel">
            <h2>How they assess</h2>
            {withFb.length ? (
              <div className="two" style={{ gap: 24 }}>
                <div>
                  <h3>Average score given (1–4)</h3>
                  {avgGiven.map(([c, v]) => (
                    <div key={c} style={{ marginBottom: 8 }}>
                      <div className="row" style={{ justifyContent: "space-between", fontSize: 13 }}><span>{c.replace("_", " ")}</span><span>{v.toFixed(1)}</span></div>
                      <div className="bar"><span style={{ width: `${(v / 4) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
                <div>
                  <h3>Verdicts</h3>
                  {(["ready", "almost", "not_ready"] as const).map((k) => (
                    <div key={k} className="row" style={{ justifyContent: "space-between", padding: "4px 0" }}>
                      <span className={`badge ${k}`}>{k.replace("_", " ")}</span><span>{verdicts[k]}</span>
                    </div>
                  ))}
                  <p className="muted" style={{ fontSize: 12 }}>Compare with cohort averages to spot interviewers who grade too softly or too harshly.</p>
                </div>
              </div>
            ) : <div className="muted">Appears after their first submitted feedback.</div>}
          </div>
        </div>

        <div>
          <div className="panel">
            <h2>Status</h2>
            <form action={setStatus} className="row">
              <input type="hidden" name="id" value={id} />
              <select name="status" defaultValue={iv.status} style={{ flex: 1 }}>
                {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <button className="btn small">Update</button>
            </form>
            <p className="muted" style={{ marginBottom: 0, fontSize: 12 }}>Only Active interviewers can be booked.</p>
          </div>

          <div className="panel">
            <h2>Availability <span className="muted" style={{ fontWeight: 400 }}>(IST)</span></h2>
            <form action={addSlot} className="row" style={{ marginBottom: 10 }}>
              <input type="hidden" name="id" value={id} />
              <input type="date" name="date" required style={{ width: 145 }} />
              <input type="time" name="time" required style={{ width: 105 }} />
              <select name="duration" defaultValue="45" style={{ width: 80 }}><option value="30">30m</option><option value="45">45m</option><option value="60">60m</option></select>
              <select name="mode" defaultValue="online" style={{ width: 95 }}><option value="online">Online</option><option value="campus">Campus</option></select>
              <button className="btn small">Add</button>
            </form>
            {(slots ?? []).map((s) => (
              <div key={s.id} className="row" style={{ justifyContent: "space-between", borderTop: "1px solid var(--line)", padding: "6px 0" }}>
                <span>{fmt(s.starts_at)} · {s.mode} · <span className={`badge ${s.status === "open" ? "active" : "scheduled"}`}>{s.status}</span></span>
                {s.status === "open" && (
                  <form action={withdrawSlot}><input type="hidden" name="id" value={id} /><input type="hidden" name="slot_id" value={s.id} /><button className="btn ghost small">Withdraw</button></form>
                )}
              </div>
            ))}
            {!slots?.length && <div className="muted">No upcoming slots.</div>}
          </div>
        </div>
      </div>

      <details className="section">
        <summary>Edit profile</summary>
        <div><InterviewerForm iv={iv} programs={programs ?? []} selectedPrograms={(links ?? []).map((l) => l.program_id)} /></div>
      </details>

      <details className="section">
        <summary>Paid terms (admin only)</summary>
        <div>
          <form action={saveCommercials} style={{ display: "flex", flexDirection: "column", gap: 10, maxWidth: 560 }}>
            <input type="hidden" name="id" value={id} />
            <label>Paid per session?
              <select name="is_paid" defaultValue={String(iv.is_paid)}>
                <option value="false">No, volunteer</option><option value="true">Yes, paid</option>
              </select>
            </label>
            <label>Default rate per session (INR)<input name="rate_default" type="number" min={0} step="1" defaultValue={defaultRate} /></label>
            <fieldset><legend>Rate by format (optional, overrides default)</legend>
              {FORMATS.map(([v, l]) => (
                <div key={v} className="row" style={{ marginBottom: 4 }}>
                  <input type="hidden" name="rate_format" value={v} />
                  <span style={{ width: 140, fontSize: 13 }}>{l}</span>
                  <input name="rate_amount" type="number" min={0} step="1" defaultValue={formatRates.get(v) ?? ""} style={{ width: 120 }} />
                </div>
              ))}
            </fieldset>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <label>PAN<input name="pan" defaultValue={comm?.pan ?? ""} placeholder="ABCDE1234F" /></label>
              <label>GST no.<input name="gst_no" defaultValue={comm?.gst_no ?? ""} /></label>
              <label>Finance vendor ID<input name="finance_vendor_id" defaultValue={comm?.finance_vendor_id ?? ""} /></label>
              <label>Contract signed<input name="contract_signed_on" type="date" defaultValue={comm?.contract_signed_on ?? ""} /></label>
            </div>
            <p className="muted" style={{ margin: 0, fontSize: 12 }}>No bank details are stored here; finance pays from its vendor master.</p>
            <div><button className="btn small">Save paid terms</button></div>
          </form>
        </div>
      </details>
    </>
  );
}
