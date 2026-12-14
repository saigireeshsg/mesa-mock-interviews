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
import { createServiceClient } from "@/lib/supabase/admin";
import { briefFacts, buildPointers, practiceLine, whoLine, type Pointers } from "@/lib/brief";
import { geminiConfigured } from "@/lib/gemini";

export const metadata = { title: "Mock · Mock Interview Prep" };

type S = {
  id: string; scheduled_at: string; duration_min: number; format: string; status: string; meeting_url: string | null;
  student_focus: string | null; student_questions: string | null; mocks_done: number; history_shared: boolean;
  student: { id: string; full_name: string; roll_no: string; linkedin_url: string | null; program: string; cohort: string; term: number | null };
  career: { target_roles: string[]; target_sectors: string[]; work_experience_months: number | null; last_company: string | null; resume_path: string | null } | null;
  history: { scheduled_at: string; format: string; verdict: string; top_fixes: string[]; avg: number }[];
  feedback: (Fb & { submitted_at: string }) | null;
};
const VERDICT: Record<string, string> = { ready: "Ready", almost: "Almost there", not_ready: "Not ready yet" };
const STATUS: Record<string, string> = { still: "Still showing", new: "New last time", improving: "Improving" };

export default async function Mock({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireInterviewer();
  const { data, error } = await supabase.rpc("interviewer_session", { p_session: id });
  if (error || !data) notFound();
  const s = data as S;
  const svc = createServiceClient();
  const [{ data: notes }, facts, { data: cached }] = await Promise.all([
    supabase.from("mock_notes").select("status, error, transcript, summary, analysis, draft, ready_at, approved_at, audio_path").eq("session_id", id).maybeSingle(),
    briefFacts(s.student.id, s.scheduled_at),
    svc.from("sessions").select("iv_brief").eq("id", id).single(),
  ]);
  if (!notes || notes.status === "uploaded") after(() => syncIfDue(s));
  const ptr = cached?.iv_brief as Pointers | null;
  if (!ptr && s.status === "scheduled" && geminiConfigured()) after(() => buildPointers(s.id).catch(() => {}));
  // The interviewer and the student can both play the call back; links last an hour.
  const audio = notes?.audio_path ? (await svc.storage.from("recordings").createSignedUrl(notes.audio_path, 3600)).data?.signedUrl ?? null : null;
  const now = Date.now();
  const startAt = Date.parse(s.scheduled_at);
  const endAt = startAt + s.duration_min * 60e3;
  const wrapAt = Math.max(startAt, endAt - 10 * 60e3);
  const started = startAt <= now;
  const live = s.status === "scheduled" && now < endAt;
  const phase = !started ? "before" : live && now < wrapAt ? "live" : live ? "wrap" : "after";
  const open = s.status === "scheduled" || s.status === "completed";
  const locked = Boolean(s.feedback && Date.parse(s.feedback.submitted_at) < Date.now() - 72 * 3600e3);
  const first = s.student.full_name.split(" ")[0];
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

      {phase === "live" && <div className="cue"><b>Debrief at {fmtTime(new Date(wrapAt).toISOString())}.</b> In the last 10 minutes, tell {first} out loud: your verdict, two things that worked, three fixes. The note-taker turns it into your scorecard.</div>}
      {phase === "wrap" && <div className="cue now"><b>Debrief now, out loud.</b> 1. Verdict for this round today. 2. Two things that worked, with the moment. 3. The three fixes, as actions. Tap the scores below as you talk if you like; the rest fills itself from the call.</div>}

      {phase === "after" && !s.feedback && open && (
        <section className="panel recall">
          <div className="recall-who">
            <Avatar name={s.student.full_name} size="md" />
            <div><b>Who was this?</b> {s.student.full_name}, {fmtDay(s.scheduled_at)} at {fmtTime(s.scheduled_at)}. {whoLine(facts, s.career?.target_roles)}{s.student_focus ? ` Wanted to be pushed on: ${s.student_focus}.` : ""}</div>
          </div>
          {notes?.status === "ready" ? (
            <div className="recall-grid">
              <div>
                <div className="crumb">How it went</div>
                <ul className="nl">{((notes.summary as { key_moments?: { at: string; note: string }[] } | null)?.key_moments ?? []).slice(0, 4).map((m) => <li key={m.at + m.note}><b>{m.at}</b> {m.note}</li>)}</ul>
              </div>
              <div>
                {(notes.summary as { debrief?: { given: boolean; said: string[] } } | null)?.debrief?.given
                  ? <><div className="crumb">What you told them</div><ul className="nl">{(notes.summary as { debrief: { said: string[] } }).debrief.said.slice(0, 5).map((x) => <li key={x}>{x}</li>)}</ul></>
                  : <><div className="crumb">No spoken debrief was heard</div><p className="hint">The scorecard below is drafted from the interview itself. Check the quotes.</p></>}
                {audio && <audio controls preload="none" src={audio} className="rec" />}
              </div>
            </div>
          ) : <p className="muted">{notes?.status === "processing" ? "The call is being transcribed. Your scorecard fills in within a few minutes." : "Notes arrive a few minutes after the call ends. You can also fill the scorecard now."}</p>}
        </section>
      )}

      {phase !== "after" && (
        <section className="panel brief">
          <div className="brief-top">
            <Avatar name={s.student.full_name} size="md" />
            <div>
              <div className="brief-line"><b>{first}</b> · {s.student.program}, {s.student.cohort}. {whoLine(facts, s.career?.target_roles)}</div>
              <div className="brief-line muted">{practiceLine(facts, first)}{s.history_shared && s.history[0] ? ` Last verdict: ${VERDICT[s.history[0].verdict]}.` : ""}</div>
            </div>
          </div>
          <div className="brief-grid">
            <div>
              <div className="crumb">Slipped on last time</div>
              {facts.faults.length ? <ul className="slips">{facts.faults.map((f) => <li key={f.theme}><b>{f.theme}</b> <span className={`chip ${f.status === "improving" ? "" : "warn"}`}>{STATUS[f.status] ?? f.status}</span>{f.quote && <div className="hint">&ldquo;{f.quote}&rdquo;</div>}</li>)}</ul>
                : s.history_shared && s.history[0]?.top_fixes?.length ? <ul className="slips">{s.history[0].top_fixes.map((t) => <li key={t}>{t}</li>)}</ul>
                : <p className="hint">{s.history_shared ? "Nothing on record yet. Find their baseline." : `${first} keeps earlier feedback private.`}</p>}
            </div>
            <div>
              <div className="crumb">Run it like this</div>
              {ptr ? (
                <>
                  <p className="opener">Open with: &ldquo;{ptr.opener}&rdquo;</p>
                  <ol className="probes">{ptr.pointers.map((p) => <li key={p.probe}><b>{p.probe}.</b> <span className="hint">{p.why}</span><div>&ldquo;{p.ask}&rdquo;</div></li>)}</ol>
                  <p className="hint"><b>Listen for:</b> {ptr.watch}</p>
                </>
              ) : <p className="hint">{geminiConfigured() ? "Pointers are being written. Refresh in a few seconds." : "Pointers appear once the AI key is set."}</p>}
            </div>
          </div>
        </section>
      )}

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

      </div>

      {started && (
        <section className="panel" style={{ marginBottom: 24 }}>
          <h2 style={{ marginTop: 0 }}>Notes from the call</h2>
          {notes?.status === "ready" ? <NotesView n={{ ...(notes as Notes), audio }} session={s.id} canApprove />
            : notes?.status === "processing" ? <p className="muted">Transcribing and analysing. This takes a minute or two.</p>
            : notes?.status === "failed" ? <p className="muted">The notes could not be made: {notes.error}</p>
            : notes?.status === "uploaded" ? <p className="muted">The recording is in. Notes appear once the Gemini key is added.</p>
            : <p className="muted">{recallConfigured() ? "Mesa Notetaker joins the Meet on its own. Notes show up here a few minutes after the call ends." : "The note-taker turns on once the Recall.ai key is added."}</p>}
        </section>
      )}

      <h2 className="sec-h">Feedback</h2>
      {!open ? <div className="empty">This mock was {s.status.replace(/_/g, " ")}.</div>
        : phase === "before" || phase === "live" ? <div className="empty">The form opens for the last 10 minutes, at {fmtTime(new Date(wrapAt).toISOString())}, so you can score while you debrief.</div>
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
