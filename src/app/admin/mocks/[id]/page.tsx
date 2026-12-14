import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { fmtDay, fmtTime } from "@/lib/time";
import { FORMATS, label } from "@/lib/taxonomy";
import { Rail } from "@/components/job";
import { NotesView, type Notes } from "@/app/interviewer/mocks/[id]/notes";
import { adminCancel, adminMark, adminOpenMeet, adminResume } from "../actions";
import { VERDICT } from "../../data";

export const metadata = { title: "Mock · Mock Interview Prep" };

const SK = [["communication", "Communication"], ["structure", "Structure"], ["role_knowledge", "Role knowledge"], ["problem_solving", "Problem solving"], ["self_presentation", "Self-presentation"]] as const;
type Fb = Record<(typeof SK)[number][0], number> & { strengths: string; top_fixes: string[]; verdict: string; submitted_at: string; source: string };

export default async function AdminMock({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireAdmin();
  const [{ data: s }, { data: n }, { data: fb }, { data: r }, { data: d }] = await Promise.all([
    supabase.from("sessions").select("id, scheduled_at, duration_min, format, status, meeting_url, student_focus, student_questions, late_cancel, cancel_reason, interviewers(id, full_name, email, phone), students(id, full_name, roll_no, email)").eq("id", id).maybeSingle(),
    supabase.from("mock_notes").select("status, error, transcript, summary, analysis, ready_at, approved_at").eq("session_id", id).maybeSingle(),
    supabase.from("feedback").select("*").eq("session_id", id).maybeSingle(),
    supabase.from("student_ratings").select("interviewer_rating, usefulness, comment").eq("session_id", id).maybeSingle(),
    supabase.rpc("interviewer_session", { p_session: id }),
  ]);
  if (!s) notFound();
  const iv = s.interviewers as unknown as { id: string; full_name: string; email: string | null; phone: string | null };
  const st = s.students as unknown as { id: string; full_name: string; roll_no: string; email: string | null };
  const resume = (d as { career?: { resume_path?: string | null } } | null)?.career?.resume_path;
  const f = fb as Fb | null;
  const ended = Date.parse(s.scheduled_at) + s.duration_min * 60e3 < Date.now();
  const rail = { ...s, has_focus: Boolean(s.student_focus), notes: n?.status ?? null, has_feedback: Boolean(f), rated: Boolean(r) };
  const nudge = iv.email && ended && !f ? `mailto:${iv.email}?subject=${encodeURIComponent(`Feedback for ${st.full_name}`)}&body=${encodeURIComponent(`Hi ${iv.full_name.split(" ")[0]},\n\nCould you add your feedback for ${st.full_name}'s mock on ${fmtDay(s.scheduled_at)}? It takes 3 minutes, and you can dictate it:\n${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/interviewer/mocks/${s.id}\n\nThanks!`)}` : null;

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb"><Link href="/admin/mocks">Mocks</Link> · {label(FORMATS, s.format)} · {fmtDay(s.scheduled_at)}, {fmtTime(s.scheduled_at)}</div>
          <h1>{st.full_name} <span className="muted" style={{ fontWeight: 500 }}>with</span> {iv.full_name}</h1>
          <div style={{ marginTop: 10 }}><Rail m={rail} /></div>
        </div>
        <div className="job-act">
          {nudge && <a className="btn" href={nudge}>Nudge for feedback</a>}
          {s.meeting_url && s.status === "scheduled" && !ended && <a className="btn secondary" href={s.meeting_url} target="_blank" rel="noreferrer">Open Meet</a>}
        </div>
      </div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <div className="grid2">
        <section className="panel">
          <h2>Before the call</h2>
          <dl className="facts">
            <dt>Student</dt><dd>{st.full_name} · {st.roll_no}</dd>
            <dt>Interviewer</dt><dd><Link href={`/admin/interviewers/${iv.id}`}>{iv.full_name}</Link>{iv.email ? ` · ${iv.email}` : ""}</dd>
            <dt>Wants</dt><dd>{s.student_focus ?? <span className="muted">Did not say</span>}</dd>
            {s.student_questions && <><dt>Questions</dt><dd style={{ whiteSpace: "pre-wrap" }}>{s.student_questions}</dd></>}
            <dt>Meet</dt><dd>{s.meeting_url ? <a href={s.meeting_url} target="_blank" rel="noreferrer">{s.meeting_url.replace("https://", "")}</a> : <span className="muted">No link. Connect a Google calendar in settings.</span>}</dd>
          </dl>
          {resume && <form action={adminResume}><input type="hidden" name="path" value={resume} /><input type="hidden" name="session" value={s.id} /><button className="btn sm secondary">Open resume</button></form>}
          {s.status === "cancelled" && <p className="hint">Cancelled{s.late_cancel ? " late (counted against quota)" : ""}: {s.cancel_reason ?? "no reason"}</p>}
        </section>

        <section className="panel">
          <h2>Feedback</h2>
          {f ? (
            <>
              <span className={`badge ${f.verdict}`}>{VERDICT[f.verdict]}</span> <span className="hint">· sent {fmtDay(f.submitted_at)}{f.source === "dictation" ? " · dictated" : ""}</span>
              <ul className="skills mini" style={{ marginTop: 12 }}>{SK.map(([k, l]) => <li key={k}><span>{l}</span><span className="bar"><i style={{ width: `${(f[k] / 4) * 100}%` }} /></span><span className="score">{f[k]}<small>/4</small></span></li>)}</ul>
              <div className="crumb" style={{ marginTop: 12 }}>Strengths</div><p style={{ marginTop: 2 }}>{f.strengths}</p>
              <div className="crumb">Fix next</div><ol className="nl">{f.top_fixes.map((x) => <li key={x}>{x}</li>)}</ol>
            </>
          ) : <p className="muted">{ended ? "Not in yet." : "Opens when the mock starts."}</p>}
          {r && <p className="hint" style={{ marginTop: 12 }}>Student rated it {r.usefulness}/5 useful, interviewer {r.interviewer_rating}/5{r.comment ? `: "${r.comment}"` : ""}</p>}
        </section>
      </div>

      {n && (
        <section className="panel">
          <h2>Notes from the call</h2>
          {n.status === "ready" ? <NotesView n={n as Notes} /> : <p className="muted">{n.status === "failed" ? `Failed: ${n.error}` : n.status === "processing" ? "Being transcribed." : "Recording is in, waiting for the Gemini key."}</p>}
        </section>
      )}

      {s.status === "scheduled" && (
        <section className="panel">
          <h2>Fix a problem</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
            {ended ? (
              <>
                <form action={adminMark}><input type="hidden" name="session" value={s.id} /><input type="hidden" name="status" value="no_show_student" /><button className="btn sm secondary">Student did not show</button></form>
                <form action={adminMark}><input type="hidden" name="session" value={s.id} /><input type="hidden" name="status" value="no_show_interviewer" /><button className="btn sm secondary">Interviewer did not show</button></form>
              </>
            ) : (
              <>
              <form action={adminOpenMeet}><input type="hidden" name="session" value={s.id} /><button className="btn sm secondary" title="New Meet link that nobody has to be admitted to. The invite updates for both.">Make the Meet open to join</button></form>
              <form action={adminCancel} style={{ display: "flex", gap: 8 }}>
                <input type="hidden" name="session" value={s.id} />
                <input name="reason" placeholder="Reason (the student sees this)" style={{ height: 32, minWidth: 260 }} />
                <button className="btn sm danger">Cancel mock</button>
              </form>
              </>
            )}
          </div>
        </section>
      )}
    </>
  );
}
