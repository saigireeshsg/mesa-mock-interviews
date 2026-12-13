import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { FORMATS, STATUSES, label } from "@/lib/taxonomy";
import { InterviewerForm } from "../form";
import { addSlot, inviteInterviewer, saveCommercials, setStatus, withdrawSlot } from "../actions";

const fmt = (d: string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default async function InterviewerDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;

  const [{ data: iv }, { data: programs }, { data: links }, { data: comm }, { data: rates }, { data: slots }, { data: sessions }] =
    await Promise.all([
      supabase.from("interviewers").select("*").eq("id", id).maybeSingle(),
      supabase.from("programs").select("id, code, name").order("code"),
      supabase.from("interviewer_programs").select("program_id").eq("interviewer_id", id),
      supabase.from("interviewer_commercials").select("*").eq("interviewer_id", id).maybeSingle(),
      supabase.from("interviewer_rates").select("format, amount").eq("interviewer_id", id),
      supabase.from("availability_slots").select("id, starts_at, ends_at, mode, status").eq("interviewer_id", id)
        .gte("ends_at", new Date().toISOString()).neq("status", "withdrawn").order("starts_at").limit(20),
      supabase.from("sessions").select("id, scheduled_at, format, status, students(full_name, roll_no)").eq("interviewer_id", id)
        .order("scheduled_at", { ascending: false }).limit(10),
    ]);
  if (!iv) notFound();

  const defaultRate = rates?.find((r) => r.format === "*")?.amount ?? "";
  const formatRates = new Map((rates ?? []).filter((r) => r.format !== "*").map((r) => [r.format, r.amount]));

  return (
    <>
      <div className="head">
        <div>
          <Link href="/admin/interviewers">← Interviewers</Link>
          <h1>{iv.full_name}</h1>
          <div className="muted">
            {[iv.designation, iv.organisation].filter(Boolean).join(", ")}{" · "}{iv.email}{" · "}
            {iv.user_id ? "Has an account" : "No account yet"}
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

      <div className="two">
        <div>
          <h2>Profile</h2>
          <InterviewerForm iv={iv} programs={programs ?? []} selectedPrograms={(links ?? []).map((l) => l.program_id)} />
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
            <p className="muted" style={{ marginBottom: 0 }}>Only Active interviewers can be booked.</p>
          </div>

          <div className="panel">
            <h2>Paid terms <span className="muted" style={{ fontWeight: 400 }}>(admin only)</span></h2>
            <form action={saveCommercials} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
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
                    <span style={{ width: 130, fontSize: 13 }}>{l}</span>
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
              <p className="muted" style={{ margin: 0 }}>No bank details are stored here; finance pays from its vendor master.</p>
              <div><button className="btn small">Save paid terms</button></div>
            </form>
          </div>

          <div className="panel">
            <h2>Upcoming availability <span className="muted" style={{ fontWeight: 400 }}>(IST)</span></h2>
            <form action={addSlot} className="row" style={{ marginBottom: 10 }}>
              <input type="hidden" name="id" value={id} />
              <input type="date" name="date" required style={{ width: 150 }} />
              <input type="time" name="time" required style={{ width: 110 }} />
              <select name="duration" defaultValue="45" style={{ width: 90 }}><option value="30">30m</option><option value="45">45m</option><option value="60">60m</option></select>
              <select name="mode" defaultValue="online" style={{ width: 100 }}><option value="online">Online</option><option value="campus">Campus</option></select>
              <button className="btn small">Add slot</button>
            </form>
            {(slots ?? []).map((s) => (
              <div key={s.id} className="row" style={{ justifyContent: "space-between", borderTop: "1px solid var(--line)", padding: "6px 0" }}>
                <span>{fmt(s.starts_at)} · {s.mode} · <strong>{s.status}</strong></span>
                {s.status === "open" && (
                  <form action={withdrawSlot}><input type="hidden" name="id" value={id} /><input type="hidden" name="slot_id" value={s.id} /><button className="btn ghost small">Withdraw</button></form>
                )}
              </div>
            ))}
            {!slots?.length && <div className="muted">No upcoming slots.</div>}
          </div>

          <div className="panel">
            <h2>Recent sessions</h2>
            {(sessions ?? []).map((s) => {
              const st = s.students as unknown as { full_name: string; roll_no: string } | null;
              return (
                <div key={s.id} style={{ borderTop: "1px solid var(--line)", padding: "6px 0" }}>
                  {fmt(s.scheduled_at)} · {st?.full_name} ({st?.roll_no}) · {label(FORMATS, s.format)} · <strong>{s.status.replaceAll("_", " ")}</strong>
                </div>
              );
            })}
            {!sessions?.length && <div className="muted">No sessions yet.</div>}
          </div>
        </div>
      </div>
    </>
  );
}
