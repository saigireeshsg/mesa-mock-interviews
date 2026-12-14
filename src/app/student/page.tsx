import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { fmtDay, fmtTime } from "@/lib/time";
import { avgOf, fmtName, SKILLS, VERDICT, type Home } from "./data";
import { RateInline } from "./rate";
import { JobHeader } from "@/components/job";
import { Ring, Badges } from "@/components/game";
import { Flame, Sparkle, Squiggle, Star, LoopArrow } from "@/components/doodles";
import { studentGame } from "@/lib/game";
import { prepKits } from "@/lib/prepkit";
import { Kit } from "./kit";

export const metadata = { title: "Home · Mock Interview Prep" };

export default async function StudentHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireStudent();
  const { data } = await supabase.rpc("student_home");
  const h = data as Home;
  const first = h.student.full_name.split(" ")[0];
  const target = h.career?.target_roles?.[0] ?? null;
  const now = Date.now();
  const upcoming = h.sessions.filter((s) => s.status === "scheduled" && Date.parse(s.scheduled_at) + s.duration_min * 60e3 > now).reverse(); // stays until the mock ends, so Join works mid-mock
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

  const { data: nf } = next ? await supabase.from("sessions").select("student_focus").eq("id", next.id).maybeSingle() : { data: null };
  // One next step, in the order that makes the next mock most useful.
  const step: [string, { href: string; label: string } | undefined] =
    toRate ? [`Rate your mock with ${toRate.interviewer.full_name.split(" ")[0]} (10 seconds)`, undefined]
    : next && !nf?.student_focus ? [`Tell ${next.interviewer.full_name.split(" ")[0]} what to push you on`, { href: "/student/mocks", label: "Add your focus" }]
    : next ? [fixes.length ? `Work on ${fixes.length} fix${fixes.length === 1 ? "" : "es"} before ${fmtDay(next.scheduled_at)}` : `You're set for ${fmtDay(next.scheduled_at)}`, { href: "/student/mocks", label: "See your mock" }]
    : left > 0 ? [verdict === "ready" ? "You're rated Ready. Book a harder round" : "Book your next mock", { href: "/student/book", label: "Find a time" }]
    : ["You've used every mock this term", undefined];

  const g = studentGame(h.sessions);
  const kits = next ? await prepKits([next.id]) : {};
  const soon = next ? Date.parse(next.scheduled_at) - now < 15 * 60e3 : false;

  return (
    <>
      <JobHeader crumb={`Hi ${first}${h.cohort ? ` · ${h.cohort.name}` : ""}${target ? ` · aiming for ${target}` : ""}`} job={step[0]} action={step[1]}
        {...(h.cohort ? { done: h.cohort.used, total: h.cohort.quota, unit: `mocks used this term${window ? ` · placements open ${window}` : ""}` } : {})} />
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <section className="hero">
        <Sparkle className="d1" /><Star s={18} className="d2" /><LoopArrow className="d3" />
        <Ring value={g.readiness} label={g.done ? `${g.readiness}%` : "–"} sub="ready" />
        <div className="hero-mid">
          <div className="crumb">Level {g.level + 1} of 4</div>
          <div className="hero-level">{g.levelName}<Squiggle w={140} className="u" /></div>
          <div className="hero-stats">
            <span><Flame lit={g.streak > 0} /> <b>{g.streak}</b> week streak</span>
            <span><b>{g.closed}</b> fix{g.closed === 1 ? "" : "es"} closed</span>
            <span><b>{g.done}</b> mock{g.done === 1 ? "" : "s"} with feedback</span>
          </div>
          {g.level < 3 && <div className="hint">Next level: {g.nextLevel}. {g.level === 0 ? "Finish one mock to get your first verdict." : "Work on the fixes below, then book again."}</div>}
        </div>
        <Badges list={g.badges} />
      </section>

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
          <div className="nu-join">
            {next.meeting_url ? <a className={`btn${soon ? " live" : ""}`} href={next.meeting_url} target="_blank" rel="noreferrer">{soon ? "Join now" : "Join Meet"}</a> : <span className="hint">Meet link comes with the calendar invite</span>}
            {next.meeting_url && <span className="hint">Open it signed in to Google as {h.student.email}</span>}
          </div>
        </section>
      ) : (
        <section className="empty-hero">
          <div><b>No mock booked.</b> <span className="muted">{left > 0 ? `You have ${left} left this term. Pick someone who interviews for ${target ?? "your target role"}.` : "You have used all your mocks. Ask the placement team for more."}</span></div>
          {left > 0 && <Link className="btn" href="/student/book">Find a time</Link>}
        </section>
      )}

      {next && <Kit session={next.id} kit={kits[next.id] ?? null} back="/student" who={next.interviewer.full_name.split(" ")[0]} />}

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

      <p className="hint">Scores are 1 to 4. Feedback is written by your interviewer after each mock. <Link href="/student/mocks">See every mock</Link></p>
    </>
  );
}
