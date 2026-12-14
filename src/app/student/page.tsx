import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { fmtDay, fmtTime } from "@/lib/time";
import { avgOf, fmtName, SKILLS, VERDICT, type Home } from "./data";
import { RateInline } from "./rate";

export const metadata = { title: "Home · Mesa Mock Interviews" };

export default async function StudentHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireStudent();
  const { data } = await supabase.rpc("student_home");
  const h = data as Home;
  const first = h.student.full_name.split(" ")[0];
  const target = h.career?.target_roles?.[0] ?? null;
  const now = Date.now();
  const upcoming = h.sessions.filter((s) => s.status === "scheduled" && Date.parse(s.scheduled_at) > now).reverse();
  const done = h.sessions.filter((s) => s.feedback).reverse(); // oldest first
  const next = upcoming[0];
  const latest = done.slice(-2);
  const firstFb = done[0]?.feedback;
  const skill = (k: (typeof SKILLS)[number][0], list = latest) => list.length ? list.reduce((a, s) => a + s.feedback![k], 0) / list.length : 0;
  const verdict = done.at(-1)?.feedback?.verdict;
  const fixes = [...new Map(latest.reverse().flatMap((s) => s.feedback!.top_fixes.map((t) => [t, s] as const))).entries()].slice(0, 4);
  const toRate = h.sessions.find((s) => s.status === "completed" && !s.rated);
  const left = h.cohort ? Math.max(0, h.cohort.quota - h.cohort.used) : 0;
  const window = h.cohort?.window_start ? new Date(h.cohort.window_start).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : null;

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb">{h.cohort?.name ?? "Student"}{target ? ` · Aiming for ${target}` : ""}</div>
          <h1>Hi {first}</h1>
        </div>
        <Link className="btn" href="/student/book">Book a mock</Link>
      </div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      {next ? (
        <section className="next-up">
          <div style={{ display: "flex", gap: 14, alignItems: "center", minWidth: 0 }}>
            <Avatar name={next.interviewer.full_name} src={next.interviewer.photo_url} size="md" />
            <div style={{ minWidth: 0 }}>
              <div className="crumb">Next mock · {fmtName(next.format)}</div>
              <div className="nu-when">{fmtDay(next.scheduled_at)}, {fmtTime(next.scheduled_at)}</div>
              <div className="muted">with {next.interviewer.full_name}{next.interviewer.organisation ? `, ${next.interviewer.designation} at ${next.interviewer.organisation}` : ""}</div>
              {next.interviewer.interview_approach && <div className="nu-prep">How it runs: {next.interviewer.interview_approach}</div>}
            </div>
          </div>
          {next.meeting_url ? <a className="btn" href={next.meeting_url} target="_blank" rel="noreferrer">Join Meet</a> : <span className="hint">Meet link comes with the calendar invite</span>}
        </section>
      ) : (
        <section className="empty-hero">
          <div><b>No mock booked.</b> <span className="muted">{left > 0 ? `You have ${left} left this term. Pick someone who interviews for ${target ?? "your target role"}.` : "You have used all your mocks. Ask the placement team for more."}</span></div>
          {left > 0 && <Link className="btn" href="/student/book">Find a time</Link>}
        </section>
      )}

      {toRate && (
        <section className="panel rate-card">
          <div><b>How was your mock with {toRate.interviewer.full_name}?</b><div className="hint">{fmtDay(toRate.scheduled_at)} · {fmtName(toRate.format)}. Takes 10 seconds, and only the placement team sees it.</div></div>
          <RateInline session={toRate.id} back="/student" />
        </section>
      )}

      <div className="grid-2">
        <section className="panel">
          <div className="ready-top">
            <div><h2 style={{ margin: 0 }}>Are you ready?</h2><div className="hint">Based on your last {latest.length || "few"} mock{latest.length === 1 ? "" : "s"}</div></div>
            {verdict ? <span className={`badge big ${verdict}`}>{VERDICT[verdict]}</span> : <span className="badge">No feedback yet</span>}
          </div>
          {done.length > 0 ? (
            <>
              <div className="trail" aria-label="Verdict after each mock">
                {done.map((s, i) => <span key={s.id} className={`dot ${s.feedback!.verdict}`} title={`Mock ${i + 1}: ${VERDICT[s.feedback!.verdict]}`} />)}
                <span className="hint">{done.length} mock{done.length === 1 ? "" : "s"} with feedback</span>
              </div>
              <ul className="skills">
                {SKILLS.map(([k, label]) => {
                  const now = skill(k), was = firstFb ? firstFb[k] : now, d = Math.round((now - was) * 10) / 10;
                  return (
                    <li key={k}>
                      <span>{label}</span>
                      <span className="bar"><i style={{ width: `${(now / 4) * 100}%` }} /></span>
                      <span className="score">{now.toFixed(1)}<small>/4</small>{done.length > 1 && d !== 0 && <em className={d > 0 ? "up" : "down"}>{d > 0 ? "+" : ""}{d}</em>}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : <div className="empty">Your scores show up here after your first mock.</div>}
        </section>

        <section className="panel">
          <h2>Work on these before your next mock</h2>
          {fixes.length ? (
            <ol className="fixes">
              {fixes.map(([t, s]) => <li key={t}><span>{t}</span><small>{s.interviewer.full_name} · {fmtName(s.format)}</small></li>)}
            </ol>
          ) : <div className="empty">Interviewers&apos; top fixes collect here.</div>}
          {done.at(-1) && <p className="hint" style={{ marginBottom: 0 }}>Last strength noted: &ldquo;{done.at(-1)!.feedback!.strengths}&rdquo;</p>}
        </section>
      </div>

      {h.cohort && (
        <div className="kpis">
          <div className="kpi"><div className="v">{h.cohort.used}<span className="of"> / {h.cohort.quota}</span></div><div className="l">Mocks used this term</div></div>
          <div className="kpi"><div className="v">{h.sessions.filter((s) => s.status === "completed").length}</div><div className="l">Mocks done</div></div>
          <div className="kpi"><div className="v">{upcoming.length}</div><div className="l">Coming up</div></div>
          <div className="kpi"><div className="v" style={{ fontSize: 20 }}>{window ?? "—"}</div><div className="l">Placements open</div></div>
        </div>
      )}
      <p className="hint">Scores are 1 to 4. Feedback is written by your interviewer after each mock. <Link href="/student/mocks">See every mock</Link></p>
    </>
  );
}
