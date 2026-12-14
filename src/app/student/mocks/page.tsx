import { syncAllDue } from "@/lib/recall";
import { after } from "next/server";
import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { fmtDay, fmtTime } from "@/lib/time";
import { avgOf, fmtName, SKILLS, VERDICT, type Home, type Sess } from "../data";
import { RateInline } from "../rate";
import { cancelMock, savePrep } from "../actions";
import { JobHeader } from "@/components/job";
import { NotesView, type Notes } from "@/app/interviewer/mocks/[id]/notes";
import { createServiceClient } from "@/lib/supabase/admin";

export const metadata = { title: "My mocks · Mock Interview Prep" };

const STATUS: Record<Sess["status"], string> = {
  scheduled: "Booked", completed: "Done", cancelled: "Cancelled",
  no_show_student: "You missed it", no_show_interviewer: "Interviewer missed it",
};

export default async function MyMocks({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; tab?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireStudent();
  after(() => syncAllDue().catch(() => {}));
  const { data } = await supabase.rpc("student_home");
  const h = data as Home;
  const { data: nd } = await supabase.rpc("student_notes");
  const notes = (nd ?? {}) as Record<string, Notes>;
  // Students get the recording of their own mocks too (the ids come from their own notes). Links last an hour.
  const ids = Object.keys(notes);
  if (ids.length) {
    const svc = createServiceClient();
    const { data: rec } = await svc.from("mock_notes").select("session_id, audio_path").in("session_id", ids).not("audio_path", "is", null);
    const { data: urls } = rec?.length ? await svc.storage.from("recordings").createSignedUrls(rec.map((r) => r.audio_path as string), 3600) : { data: [] };
    rec?.forEach((r, i) => { if (urls?.[i]?.signedUrl) notes[r.session_id].audio = urls[i].signedUrl; });
  }
  const now = Date.now();
  const upcoming = h.sessions.filter((s) => s.status === "scheduled" && Date.parse(s.scheduled_at) + s.duration_min * 60e3 > now).reverse(); // stays until the mock ends, so Join works mid-mock
  const past = h.sessions.filter((s) => !upcoming.includes(s));
  const { data: pd } = upcoming.length
    ? await supabase.from("sessions").select("id, student_focus, student_questions").in("id", upcoming.map((u) => u.id))
    : { data: [] };
  const prep = Object.fromEntries((pd ?? []).map((r) => [r.id, r])) as Record<string, { student_focus: string | null; student_questions: string | null }>;
  const tab = sp.tab === "past" || (!upcoming.length && sp.tab !== "upcoming") ? "past" : "upcoming";

  return (
    <>
      <JobHeader crumb="My mocks" job={upcoming.length ? `Prepare for your next mock` : "Book your next mock and keep the streak going"}
        action={{ href: "/student/book", label: "Book a mock" }}
        {...(h.cohort ? { done: h.cohort.used, total: h.cohort.quota, unit: "mocks used this term" } : {})} />
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <nav className="tabs">
        <Link href="/student/mocks?tab=upcoming" className={`tab ${tab === "upcoming" ? "on" : ""}`}>Coming up <span className="count">{upcoming.length}</span></Link>
        <Link href="/student/mocks?tab=past" className={`tab ${tab === "past" ? "on" : ""}`}>Past <span className="count">{past.length}</span></Link>
      </nav>

      {tab === "upcoming" ? (
        upcoming.length ? upcoming.map((s) => {
          const late = Date.parse(s.scheduled_at) - now < 12 * 3600e3;
          return (
            <section key={s.id} className="panel mock">
              <div className="mock-top">
                <Avatar name={s.interviewer.full_name} src={s.interviewer.photo_url} size="md" />
                <div className="mock-who">
                  <b>{fmtDay(s.scheduled_at)}, {fmtTime(s.scheduled_at)}</b>
                  <div className="muted">{fmtName(s.format)} · {s.duration_min} min with {s.interviewer.full_name}{s.interviewer.organisation ? `, ${s.interviewer.organisation}` : ""}</div>
                </div>
                {s.meeting_url ? <a className="btn" href={s.meeting_url} target="_blank" rel="noreferrer">Join Meet</a> : <span className="hint">Meet link comes with the invite</span>}
              </div>
              {s.interviewer.interview_approach && <p className="nu-prep">How it runs: {s.interviewer.interview_approach}</p>}
              <form action={savePrep} className="prep-edit">
                <input type="hidden" name="session" value={s.id} />
                <label><span>What should {s.interviewer.full_name.split(" ")[0]} push you on?</span>
                  <input name="focus" maxLength={500} defaultValue={prep[s.id]?.student_focus ?? ""} placeholder="e.g. structuring a product case, my 'why PM' story" />
                </label>
                <label><span>Questions for them <span className="hint">(optional)</span></span>
                  <textarea name="questions" rows={2} maxLength={1500} defaultValue={prep[s.id]?.student_questions ?? ""} />
                </label>
                <button className="btn sm secondary">{prep[s.id]?.student_focus ? "Update" : "Send to interviewer"}</button>
              </form>
              <details className="cancel">
                <summary>Can&apos;t make it?</summary>
                {!late && <p style={{ margin: "8px 0" }}><Link className="btn sm" href={`/student/book/${s.interviewer.booking_slug}?move=${s.id}`}>Move to another time</Link> <span className="hint">Free, keeps your mock.</span></p>}
                <form action={cancelMock} className="rate-row">
                  <input type="hidden" name="session" value={s.id} />
                  <input name="reason" placeholder="Reason (the interviewer sees this)" required />
                  <button className="btn sm secondary">Cancel mock</button>
                </form>
                <div className={late ? "alert err" : "hint"}>{late ? "This is less than 12 hours away, so it counts as a late cancel and still uses one of your mocks." : "Cancelling now is free and gives the mock back to you."}</div>
              </details>
            </section>
          );
        }) : <div className="empty-hero"><div><b>Nothing booked.</b> <span className="muted">Pick an interviewer and a time.</span></div><Link className="btn" href="/student/book">Find a time</Link></div>
      ) : past.length ? past.map((s) => <Past key={s.id} s={s} notes={notes[s.id]} />) : <div className="empty">Your finished mocks and their feedback show up here.</div>}
    </>
  );
}

function Past({ s, notes }: { s: Sess; notes?: Notes }) {
  const f = s.feedback;
  const fresh = f && Date.now() - Date.parse(f.submitted_at) < 3 * 86400e3;
  return (
    <section className={`panel mock${fresh ? " fresh" : ""}`}>
      {fresh && <span className="fresh-tag">New feedback</span>}
      <div className="mock-top">
        <Avatar name={s.interviewer.full_name} src={s.interviewer.photo_url} size="md" />
        <div className="mock-who">
          <b>{fmtName(s.format)} with {s.interviewer.full_name}</b>
          <div className="muted">{fmtDay(s.scheduled_at)}{s.interviewer.organisation ? ` · ${s.interviewer.designation ?? ""} at ${s.interviewer.organisation}` : ""}</div>
        </div>
        {f ? <span className={`badge big ${f.verdict}`}>{VERDICT[f.verdict]}</span> : <span className="badge">{s.status === "completed" ? "Feedback pending" : STATUS[s.status]}{s.late_cancel ? " · late" : ""}</span>}
      </div>
      {s.cancel_reason && !f && <p className="hint">Reason: {s.cancel_reason}</p>}
      {f && (
        <div className="fb">
          <ul className="skills mini">
            {SKILLS.map(([k, label]) => (
              <li key={k}><span>{label}</span><span className="bar"><i style={{ width: `${(f[k] / 4) * 100}%` }} /></span><span className="score">{f[k]}<small>/4</small></span></li>
            ))}
            <li className="avg"><span>Average</span><span /><span className="score">{avgOf(f).toFixed(1)}</span></li>
          </ul>
          <div>
            <div className="crumb">What went well</div>
            <p style={{ marginTop: 4 }}>{f.strengths}</p>
            <div className="crumb">Fix before the next one</div>
            <ol className="fixes">{f.top_fixes.map((t) => <li key={t}><span>{t}</span></li>)}</ol>
          </div>
        </div>
      )}
      {(f || notes) && <Link className="btn sm review-link" href={`/student/mocks/${s.id}`}>{notes?.analysis?.makeovers?.length ? "See your answers rewritten and the full call" : "Open the full review"} →</Link>}
      {notes && (
        <details className="mock-notes" open={false}>
          <summary>Notes from the call</summary>
          <NotesView n={notes} />
        </details>
      )}
      {s.status === "completed" && !s.rated && (
        <div className="rate-card inline"><span className="hint">Rate this mock. Only the placement team sees it.</span><RateInline session={s.id} back="/student/mocks?tab=past" /></div>
      )}
    </section>
  );
}
