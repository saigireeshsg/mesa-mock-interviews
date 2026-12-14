import Link from "next/link";
import { notFound } from "next/navigation";
import { requireInterviewer } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { fmtDay, fmtTime } from "@/lib/time";
import { FORMATS, label } from "@/lib/taxonomy";
import { markNoShow, openMeet, openResume } from "../actions";
import { FeedbackForm, type Fb } from "./feedback-form";
import { NotesView, type Notes } from "./notes";
import { after } from "next/server";
import { syncIfDue, recallConfigured } from "@/lib/recall";

export const metadata = { title: "Mock · Mock Interview Prep" };

type S = {
  id: string; scheduled_at: string; duration_min: number; format: string; status: string; meeting_url: string | null;
  student_focus: string | null; student_questions: string | null; mocks_done: number; history_shared: boolean;
  student: { full_name: string; roll_no: string; linkedin_url: string | null; program: string; cohort: string; term: number | null };
  career: { target_roles: string[]; target_sectors: string[]; work_experience_months: number | null; last_company: string | null; resume_path: string | null } | null;
  history: { scheduled_at: string; format: string; verdict: string; top_fixes: string[]; avg: number }[];
  feedback: (Fb & { submitted_at: string }) | null;
};
const VERDICT: Record<string, string> = { ready: "Ready", almost: "Almost there", not_ready: "Not ready yet" };

export default async function Mock({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireInterviewer();
  const { data, error } = await supabase.rpc("interviewer_session", { p_session: id });
  if (error || !data) notFound();
  const s = data as S;
  const { data: notes } = await supabase.from("mock_notes").select("status, error, transcript, summary, analysis, draft, ready_at, approved_at").eq("session_id", id).maybeSingle();
  if (!notes || notes.status === "uploaded") after(() => syncIfDue(s));
  const started = Date.parse(s.scheduled_at) <= Date.now();
  const live = s.status === "scheduled" && Date.now() < Date.parse(s.scheduled_at) + s.duration_min * 60e3;
  const open = s.status === "scheduled" || s.status === "completed";
  const locked = Boolean(s.feedback && Date.parse(s.feedback.submitted_at) < Date.now() - 72 * 3600e3);
  const first = s.student.full_name.split(" ")[0];
  const key = (t: string) => t.toLowerCase().replace(/[^a-z ]/g, "").split(" ").slice(0, 3).join(" ");
  const older = new Set(s.history.slice(1).flatMap((h) => h.top_fixes.map(key)));
  const exp = s.career?.work_experience_months;

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb"><Link href="/interviewer/mocks">Mocks</Link> · {label(FORMATS, s.format)} · {fmtDay(s.scheduled_at)}, {fmtTime(s.scheduled_at)}</div>
          <h1>{s.student.full_name}</h1>
        </div>
        {s.meeting_url && live && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <form action={openMeet}><input type="hidden" name="session" value={s.id} /><button className="btn ghost sm" title="Student stuck waiting to be let in? This swaps in a link nobody has to be admitted to, and updates both invites.">Student can&apos;t get in?</button></form>
            <a className={`btn${started ? " live" : ""}`} href={s.meeting_url} target="_blank" rel="noreferrer">{started ? "Join now" : "Join Meet"}</a>
          </div>
        )}
      </div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <div className="prep">
        <section className="panel">
          <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
            <Avatar name={s.student.full_name} size="md" />
            <div>
              <b>{s.student.program}</b> <span className="muted">· {s.student.cohort}{s.student.term ? ` · term ${s.student.term}` : ""}</span>
              <div className="muted">{s.mocks_done ? `${s.mocks_done} mock${s.mocks_done === 1 ? "" : "s"} before this` : "First mock"}</div>
            </div>
          </div>
          <dl className="facts">
            <dt>Aiming for</dt><dd>{s.career?.target_roles?.join(", ") || "Not set"}</dd>
            {s.career?.target_sectors?.length ? <><dt>Sectors</dt><dd>{s.career.target_sectors.join(", ")}</dd></> : null}
            <dt>Experience</dt><dd>{exp ? `${Math.floor(exp / 12) ? `${Math.floor(exp / 12)} yr ` : ""}${exp % 12 ? `${exp % 12} mo` : ""}` : "Fresher"}{s.career?.last_company ? `, last at ${s.career.last_company}` : ""}</dd>
          </dl>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {s.career?.resume_path ? (
              <form action={openResume}><input type="hidden" name="path" value={s.career.resume_path} /><input type="hidden" name="session" value={s.id} /><button className="btn sm">Open resume</button></form>
            ) : <span className="chip">No resume uploaded</span>}
            {s.student.linkedin_url && <a className="btn sm secondary" href={s.student.linkedin_url} target="_blank" rel="noreferrer">LinkedIn</a>}
          </div>
        </section>

        <section className="panel">
          <h2>What {first} wants from this mock</h2>
          {s.student_focus ? <p className="big-quote">{s.student_focus}</p> : <p className="muted">They did not say. Ask in the first minute.</p>}
          {s.student_questions && <><div className="crumb">Their questions for you</div><p style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{s.student_questions}</p></>}
        </section>

        <section className="panel">
          <h2>Check if they have fixed these</h2>
          {!s.history_shared ? <p className="muted">{first} has not shared earlier feedback. Score this mock on its own.</p>
            : s.history.length ? (
              <>
                <ol className="fixes">{s.history[0].top_fixes.map((t) => <li key={t}><span>{t}</span>{older.has(key(t)) && <small>Also came up in an earlier mock</small>}</li>)}</ol>
                <div className="hint">Last mock: {VERDICT[s.history[0].verdict]} · {s.history[0].avg}/4 average · {label(FORMATS, s.history[0].format)}</div>
                {s.history.length > 1 && <div className="trail">{[...s.history].reverse().map((h) => <span key={h.scheduled_at} className={`dot ${h.verdict}`} title={VERDICT[h.verdict]} />)}<span className="hint">{s.history.length} earlier mocks</span></div>}
              </>
            ) : <p className="muted">No earlier feedback yet.</p>}
        </section>
      </div>

      {started && (
        <section className="panel" style={{ marginBottom: 24 }}>
          <h2 style={{ marginTop: 0 }}>Notes from the call</h2>
          {notes?.status === "ready" ? <NotesView n={notes as Notes} session={s.id} canApprove />
            : notes?.status === "processing" ? <p className="muted">Transcribing and analysing. This takes a minute or two.</p>
            : notes?.status === "failed" ? <p className="muted">The notes could not be made: {notes.error}</p>
            : notes?.status === "uploaded" ? <p className="muted">The recording is in. Notes appear once the Gemini key is added.</p>
            : <p className="muted">{recallConfigured() ? "Mesa Notetaker joins the Meet on its own. Notes show up here a few minutes after the call ends." : "The note-taker turns on once the Recall.ai key is added."}</p>}
        </section>
      )}

      <h2 className="sec-h">Feedback</h2>
      {!open ? <div className="empty">This mock was {s.status.replace(/_/g, " ")}.</div>
        : !started ? <div className="empty">The form opens when the mock starts.</div>
        : (
          <>
            {s.status === "scheduled" && !s.feedback && (
              <form action={markNoShow} className="hint" style={{ marginBottom: 12 }}>
                <input type="hidden" name="session" value={s.id} />{first} did not turn up? <button className="linkbtn">Mark as a no-show</button>
              </form>
            )}
            <FeedbackForm session={s.id} initial={s.feedback ?? (notes?.draft as Fb | null) ?? null} locked={locked} fromAi={!s.feedback && Boolean(notes?.draft)} />
          </>
        )}
    </>
  );
}
