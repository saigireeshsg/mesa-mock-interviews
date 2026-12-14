import { syncAllDue } from "@/lib/recall";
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
import { after } from "next/server";
import { Trend } from "@/components/trend";
import { OrgLogo } from "@/components/org-logo";
import { buildCoach, type Coach } from "@/lib/coach";
import { geminiConfigured } from "@/lib/gemini";
import { daysTo, likelyRounds, type Target } from "@/lib/target";
import { orgsFor } from "./ivcard";

export const metadata = { title: "Home · Mock Interview Prep" };

export default async function StudentHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireStudent();
  after(() => syncAllDue().catch(() => {}));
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
  const { data: me } = await supabase.from("students").select("id").eq("user_id", user.id).maybeSingle();
  const [{ data: tg }, { data: cc }] = await Promise.all([
    supabase.from("student_targets").select("*").neq("stage", "closed").order("interview_on", { ascending: true, nullsFirst: false }),
    supabase.from("student_coach").select("data, feedback_count").maybeSingle(),
  ]);
  const targets = (tg ?? []) as Target[];
  const orgs = await orgsFor(supabase, [], targets.map((t) => t.company));
  const coach = (cc?.data ?? null) as Coach | null;
  if (me && done.length && (cc?.feedback_count !== done.length || (cc?.data as Coach | null)?.v !== 2) && geminiConfigured()) after(() => buildCoach(me.id).catch(() => null));
  const trend = done.map((s, i) => ({ label: `#${i + 1}`, value: avgOf(s.feedback!), verdict: s.feedback!.verdict, round: fmtName(s.format).split(" ")[0] }));
  const roundAvg = (r: string) => { const m = done.filter((s) => s.format === r); return m.length ? m.reduce((a, s) => a + avgOf(s.feedback!), 0) / m.length : null; };
  const SK = Object.fromEntries(SKILLS) as Record<string, string>;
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

      <section className="panel">
        <div className="ready-top"><div><h2 style={{ margin: 0 }}>Your internships</h2><div className="hint">What you&apos;re interviewing for, and your weakest round for each</div></div><Link href="/student/targets" className="btn sm ghost">{targets.length ? "Manage" : "Add one"}</Link></div>
        {targets.length ? (
          <div className="tstrip">
            {targets.slice(0, 4).map((t) => {
              const rounds = t.rounds.length ? t.rounds : likelyRounds(t.role);
              const weak = rounds.map((r) => [r, roundAvg(r)] as const).sort((a, b) => (a[1] ?? 0) - (b[1] ?? 0))[0];
              const d = daysTo(t.interview_on);
              return (
                <Link key={t.id} href="/student/book?tab=targeted" className="tcard">
                  <div className="tcard-top"><OrgLogo name={t.company} orgs={orgs} size={32} /><div style={{ minWidth: 0 }}><b>{t.company}</b><div className="hint">{t.role}</div></div>
                    {d !== null && d >= 0 && <span className={`count-down sm${d <= 3 ? " hot" : ""}`}><b>{d}</b><span>days</span></span>}</div>
                  <div className="tcard-weak"><span className="crumb">Weakest round</span><b>{fmtName(weak[0])}</b> <span className="hint">{weak[1] === null ? "not practised yet" : `${weak[1].toFixed(1)}/4`}</span></div>
                  <span className="go">Book a targeted mock →</span>
                </Link>
              );
            })}
          </div>
        ) : <div className="empty">Add the internships you applied to. You get mocks with people who worked there or run the same rounds.</div>}
      </section>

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
          <h2 style={{ marginBottom: 2 }}>Mistakes you keep making</h2>
          <div className="hint" style={{ marginBottom: 10 }}>{coach ? `AI read all ${done.length} scorecards. ${coach.headline}` : done.length ? "Your interviewers' top fixes. AI is grouping them into patterns." : "Shows up after your first mock."}</div>
          {coach?.mistakes.length ? (
            <ol className="mmap">
              {coach.mistakes.map((m) => (
                <li key={m.theme}>
                  <div className="mmap-top"><b>{m.theme}</b><span className="mmap-n" title={`Flagged in ${m.times} mock${m.times === 1 ? "" : "s"}`}>{Array.from({ length: Math.min(m.times, 5) }, (_, i) => <i key={i} />)}<small>{m.times}×</small></span></div>
                  <div className="hint">{SK[m.skill] ?? m.skill} · &ldquo;{m.quote}&rdquo;</div>
                  <details><summary>10-minute drill</summary><p>{m.drill}</p></details>
                </li>
              ))}
            </ol>
          ) : fixes.length ? (
            <ol className="fixes">
              {fixes.map(([t, s]) => <li key={t}><span>{t}</span><small>{s.interviewer.full_name} · {fmtName(s.format)}</small></li>)}
            </ol>
          ) : <div className="empty">Interviewers&apos; top fixes collect here.</div>}
          {coach?.next_focus && <div className="focus-next"><span className="crumb">Fix this first</span><b>{coach.next_focus}</b></div>}
          {coach?.strengths.length ? <p className="hint" style={{ marginBottom: 0 }}>Keep doing: {coach.strengths.join(" · ")}</p>
            : done.at(-1) && <p className="hint" style={{ marginBottom: 0 }}>Last strength noted: &ldquo;{done.at(-1)!.feedback!.strengths}&rdquo;</p>}
        </section>
      </div>

      <section className="panel">
        <div className="ready-top"><div><h2 style={{ margin: 0 }}>How you&apos;re trending</h2><div className="hint">Average score after each mock. Above 3 is interview-ready.</div></div></div>
        <Trend points={trend} />
      </section>

      <p className="hint">Scores are 1 to 4. Feedback is written by your interviewer after each mock. <Link href="/student/mocks">See every mock</Link></p>
    </>
  );
}
