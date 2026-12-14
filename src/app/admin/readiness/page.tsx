import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { JobHeader } from "@/components/job";
import { fmtDay } from "@/lib/time";
import { FORMATS, FUNCTIONS, label } from "@/lib/taxonomy";

type Drivers = {
  skills: ({ cohort: string; n: number } & Record<Skill, number | null>)[];
  formats: { format: string; held: number; upcoming: number; avg: number | null; ready: number | null }[];
  domains: { fn: string; students: number; interviewers: number; open_14d: number }[];
  companies: { company: string; students: number; next: string | null; interviewing: number; offers: number }[];
};
type Skill = "communication" | "structure" | "role_knowledge" | "problem_solving" | "self_presentation";
const SKILLS: [Skill, string][] = [["communication", "Communication"], ["structure", "Structure"], ["role_knowledge", "Role knowledge"], ["problem_solving", "Problem solving"], ["self_presentation", "Presence"]];

// Students write target roles as job titles ("Product Intern"); interviewers are tagged by function. Map titles onto functions.
const FN_WORDS: [string, RegExp][] = [
  ["Founder's Office", /founder|chief of staff/i], ["Product", /product/i], ["Growth", /growth/i], ["Sales", /sales|business development/i],
  ["Marketing", /marketing|brand/i], ["Strategy", /strategy|business analyst/i], ["Ops", /operation|ops\b|category|supply/i],
  ["Finance", /financ/i], ["VC", /\bvc\b|venture|investment/i], ["Consulting", /consult/i],
];
const toFn = (role: string) => (FUNCTIONS as readonly string[]).includes(role) ? role : FN_WORDS.find(([, re]) => re.test(role))?.[0] ?? null;
const heat = (v: number | null) => (v === null ? "" : v < 2.3 ? "lo" : v < 2.8 ? "mid" : "hi");

export const metadata = { title: "Readiness · Mock Interview Prep" };

type St = {
  id: string; full_name: string; email: string; cohort: string; held: number; last_at: string | null; upcoming: string | null;
  verdict: string | null; waiting_fb: number; next_real: string | null; next_company: string | null; offer: boolean; state: State;
};
type State = "risk" | "waiting" | "stalled" | "new" | "practising" | "ready" | "offer";
type Demand = { company: string; role: string; students: number; covered: number; first: string };

// Where each student is, in the order a student moves. The first four need the team; the last three are moving on their own.
const LANES: { k: State; t: string; why: string; act: string; tone: "stuck" | "move" }[] = [
  { k: "risk", t: "Interview soon, no mock booked", why: "A real interview within 14 days, nothing booked, and not yet rated Ready.", act: "Book them a matched mock today", tone: "stuck" },
  { k: "waiting", t: "Waiting on feedback", why: "They practised, but the interviewer hasn't sent feedback after 24 hours.", act: "Chase the interviewer", tone: "stuck" },
  { k: "stalled", t: "Stalled", why: "No mock in 21 days and nothing booked.", act: "Nudge them to book", tone: "stuck" },
  { k: "new", t: "Not started", why: "No mock yet.", act: "Get them to book their first mock", tone: "stuck" },
  { k: "practising", t: "Practising", why: "Booked or practised recently, not yet rated Ready.", act: "", tone: "move" },
  { k: "ready", t: "Ready", why: "Their latest interviewer rated them Ready.", act: "", tone: "move" },
  { k: "offer", t: "Got an offer", why: "Marked an offer on a target.", act: "", tone: "move" },
];
const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "";
const first = (n: string) => n.split(" ")[0];
const days = (d: string) => Math.round((Date.parse(`${d}T00:00:00+05:30`) - Date.now()) / 86400e3);

function nudge(s: St): string | null {
  const book = `${SITE}/student/book`;
  const body =
    s.state === "risk" ? `Hi ${first(s.full_name)},\n\nYour ${s.next_company ?? "interview"} is ${days(s.next_real!) <= 0 ? "today" : `in ${days(s.next_real!)} days`} and you don't have a mock booked. Book one now with someone who fits that round:\n${book}\n\nPlacement team`
    : s.state === "stalled" ? `Hi ${first(s.full_name)},\n\nIt's been a few weeks since your last mock. Book the next one while your fixes are fresh:\n${book}\n\nPlacement team`
    : s.state === "new" ? `Hi ${first(s.full_name)},\n\nYou haven't done a mock yet. The first one shows you exactly where you stand. Book it here:\n${book}\n\nPlacement team`
    : null;
  return body ? `mailto:${s.email}?subject=${encodeURIComponent("Your next mock interview")}&body=${encodeURIComponent(body)}` : null;
}

export default async function Readiness() {
  const { supabase } = await requireAdmin();
  const [{ data }, { data: dr }] = await Promise.all([supabase.rpc("admin_board"), supabase.rpc("admin_drivers")]);
  const drivers = (dr ?? { skills: [], formats: [], domains: [], companies: [] }) as Drivers;
  // Where students struggle: the weakest cohort x skill cell with at least 3 scorecards.
  const cells = drivers.skills.filter((r) => r.n >= 3).flatMap((r) => SKILLS.map(([k, t]) => ({ cohort: r.cohort, skill: t, v: r[k] })))
    .filter((c) => c.v !== null).sort((a, b) => (a.v as number) - (b.v as number));
  const worst = cells[0];
  // Which mock types convert worst into Ready (at least 5 with feedback).
  const fmts = drivers.formats.filter((f) => f.ready !== null && f.held >= 5).sort((a, b) => (a.ready as number) - (b.ready as number));
  // Demand for interviewer domains: students per function vs interviewers and open times.
  const want: Record<string, number> = {};
  for (const d of drivers.domains) if (d.students > 0) { const fn = toFn(d.fn); if (fn) want[fn] = (want[fn] ?? 0) + d.students; }
  const supply = Object.fromEntries(drivers.domains.filter((d) => d.interviewers > 0).map((d) => [d.fn, d]));
  const domains = [...new Set([...Object.keys(want), ...Object.keys(supply)])].map((fn) => ({
    fn, students: want[fn] ?? 0, interviewers: supply[fn]?.interviewers ?? 0, open: supply[fn]?.open_14d ?? 0,
  })).sort((a, b) => b.students - a.students || b.interviewers - a.interviewers);
  const short = domains.filter((d) => d.students > 0).map((d) => ({ ...d, ratio: d.interviewers / d.students })).sort((a, b) => a.ratio - b.ratio)[0];
  const maxDom = Math.max(1, ...domains.map((d) => Math.max(d.students, d.interviewers)));
  const { students, demand } = (data ?? { students: [], demand: [] }) as { students: St[]; demand: Demand[] };
  const by = (k: State) => students.filter((s) => s.state === k);
  const total = students.length || 1;
  const stuck = students.filter((s) => LANES.find((l) => l.k === s.state)?.tone === "stuck").length;
  const moving = students.length - stuck;

  return (
    <>
      <JobHeader crumb="Readiness" job={stuck ? `${stuck} student${stuck === 1 ? " needs" : "s need"} the team this week` : "Every student is moving on their own"}
        done={moving} total={students.length} unit="students practising, ready or placed" />

      <div className="calls">
        <a href="#risk" className={`call${stuck ? " warn" : " ok"}`}>
          <span className="call-k">Act on students</span>
          <b>{stuck ? `${stuck} need the team` : "No one is stuck"}</b>
          <span>{by("risk").length ? `${by("risk").length} have a real interview soon and no mock. Start there.` : by("waiting").length ? `${by("waiting").length} are waiting on interviewer feedback.` : stuck ? "Nudge the stalled and not-started ones below." : "Everyone is practising or ready."}</span>
        </a>
        <a href="#numbers" className="call">
          <span className="call-k">Teach</span>
          <b>{worst ? `${worst.skill} in ${worst.cohort}` : "Not enough scores yet"}</b>
          <span>{worst ? `Averages ${worst.v} of 4, the weakest anywhere. Run a workshop or book interviewers strong in it.` : "Needs 3 scorecards in a cohort."}</span>
        </a>
        <a href="#numbers" className="call">
          <span className="call-k">Recruit</span>
          <b>{short ? `${short.fn} interviewers` : "Supply looks fine"}</b>
          <span>{short ? `${short.students} students want ${short.fn}; ${short.interviewers ? `only ${short.interviewers} interviewer${short.interviewers === 1 ? "" : "s"}` : "no interviewers"}.` : "No domain is short."}{demand.length ? ` ${demand.reduce((a, d) => a + d.students - d.covered, 0)} real interviews in 3 weeks have no mock.` : ""}</span>
        </a>
      </div>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Where every student is</h2>
        <div className="river" role="img" aria-label="Students by state">
          {LANES.map((l) => { const n = by(l.k).length; return n ? (
            <a key={l.k} href={`#${l.k}`} className={`seg ${l.k}`} style={{ flexGrow: n }} title={`${l.t}: ${n}`}><b>{n}</b><span>{l.t}</span></a>
          ) : null; })}
        </div>
        <p className="hint">Each student sits in exactly one place: the first problem that applies, or how far they have got. {Math.round((100 * by("ready").length + 100 * by("offer").length) / total)}% are rated Ready or have an offer.</p>
      </section>

      <div className="lanes">
        {LANES.filter((l) => l.tone === "stuck").map((l) => {
          const list = by(l.k);
          return (
            <section key={l.k} id={l.k} className={`panel lane ${l.k}`}>
              <div className="lane-h"><h2>{l.t}</h2><span className="q-n">{list.length}</span></div>
              <p className="hint">{l.why} <b>{list.length ? `Do: ${l.act}.` : ""}</b></p>
              {list.length === 0 ? <div className="q-empty">✓ Nobody here.</div> : (
                <ul className="lane-list">
                  {list.slice(0, 12).map((s) => {
                    const mail = nudge(s);
                    return (
                      <li key={s.id}>
                        <span><b>{s.full_name}</b> <small>{s.cohort}</small><br />
                          <small>{s.state === "risk" ? `${s.next_company} · ${fmtDay(`${s.next_real}T09:00:00+05:30`)} · ${s.held} mock${s.held === 1 ? "" : "s"} so far`
                            : s.state === "waiting" ? `${s.waiting_fb} mock${s.waiting_fb === 1 ? "" : "s"} without feedback`
                            : s.state === "stalled" ? `Last mock ${s.last_at ? fmtDay(s.last_at) : "never"}`
                            : "No mocks yet"}</small></span>
                        {s.state === "waiting" ? <Link className="btn sm secondary" href={`/admin/mocks?tab=feedback&q=${encodeURIComponent(s.full_name)}`}>Chase</Link>
                          : mail ? <a className="btn sm secondary" href={mail}>Nudge</a> : null}
                      </li>
                    );
                  })}
                  {list.length > 12 && <li className="hint">and {list.length - 12} more</li>}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Moving on their own</h2>
        <div className="lanes thin">
          {LANES.filter((l) => l.tone === "move").map((l) => (
            <div key={l.k} id={l.k} className={`lane ${l.k}`}>
              <div className="lane-h"><b>{l.t}</b><span className="q-n">{by(l.k).length}</span></div>
              <div className="chips">{by(l.k).slice(0, 30).map((s) => <span key={s.id} className="chip">{s.full_name}</span>)}</div>
            </div>
          ))}
        </div>
      </section>

      <details className="numbers" id="numbers">
        <summary><b>The numbers behind these calls</b> <span className="hint">skills by cohort, mock types, interviewer domains, companies, real interviews</span></summary>
      <section className="panel">
        <h2 style={{ marginTop: 0 }}>{worst ? `${worst.cohort} struggles most with ${worst.skill.toLowerCase()} (${worst.v}/4)` : "Where students struggle"}</h2>
        <p className="hint">Average interviewer score per skill over the last 60 days, out of 4. Red is below 2.3, the level where interviewers say &ldquo;developing&rdquo;. Use it to plan workshops and pick interviewers who teach that skill.</p>
        {drivers.skills.length === 0 ? <div className="q-empty">No scorecards in the last 60 days yet.</div> : (
          <div className="scroll"><table className="heat">
            <thead><tr><th>Cohort</th>{SKILLS.map(([, t]) => <th key={t}>{t}</th>)}<th>Scorecards</th></tr></thead>
            <tbody>{drivers.skills.map((r) => (
              <tr key={r.cohort}><td><b>{r.cohort}</b></td>{SKILLS.map(([k]) => <td key={k} className={heat(r[k])}>{r[k] ?? "–"}</td>)}<td className="muted">{r.n}</td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>

      <div className="lanes">
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>{fmts[0] ? `${label(FORMATS, fmts[0].format)} mocks convert worst: ${fmts[0].ready}% rated Ready` : "Which mock types are needed"}</h2>
          <p className="hint">Last 60 days. Ready rate is the share of scorecards that said the student would clear that round today.</p>
          <ul className="demand">
            {drivers.formats.map((f) => (
              <li key={f.format}>
                <span className="dm-who"><b>{label(FORMATS, f.format)}</b> <small>{f.held} held · {f.upcoming} booked{f.avg !== null ? ` · avg ${f.avg}/4` : ""}</small></span>
                <span className="dm-bar"><i style={{ width: `${f.ready ?? 0}%` }} /></span>
                <span className="dm-n">{f.ready === null ? "no scores" : `${f.ready}% Ready`}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <h2 style={{ marginTop: 0 }}>{short ? (short.interviewers === 0 ? `No ${short.fn} interviewers for ${short.students} students who want ${short.fn}` : `${short.fn} is the thinnest: ${short.interviewers} interviewer${short.interviewers === 1 ? "" : "s"} for ${short.students} students`) : "Interviewer domains: demand and supply"}</h2>
          <p className="hint">Students counted by the roles they target, interviewers by their functions. Recruit where the dark bar is longer than the green one.</p>
          <ul className="dom">
            {domains.map((d) => (
              <li key={d.fn}>
                <b>{d.fn}</b>
                <span className="dom-bars">
                  <span className="dom-b want" style={{ width: `${(100 * d.students) / maxDom}%` }} title={`${d.students} students`} />
                  <span className="dom-b have" style={{ width: `${(100 * d.interviewers) / maxDom}%` }} title={`${d.interviewers} interviewers`} />
                </span>
                <small>{d.students} students · {d.interviewers} interviewers · {d.open} open times</small>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {drivers.companies.length > 0 && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Companies students are aiming for</h2>
          <div className="chips">{drivers.companies.map((c) => (
            <span key={c.company} className="chip">{c.company} · {c.students} student{c.students === 1 ? "" : "s"}{c.interviewing ? ` · ${c.interviewing} interviewing` : ""}{c.offers ? ` · ${c.offers} offer${c.offers === 1 ? "" : "s"}` : ""}{c.next ? ` · next ${fmtDay(`${c.next}T09:00:00+05:30`)}` : ""}</span>
          ))}</div>
        </section>
      )}

      <section className="panel">
        <h2 style={{ marginTop: 0 }}>Real interviews in the next 21 days</h2>
        <p className="hint">From students&apos; targets. Covered means the student has a mock in the 14 days before, or one booked. This shows the team where to find interviewers.</p>
        {demand.length === 0 ? <div className="q-empty">No real interviews in the next 3 weeks yet. Students add them under Targets.</div> : (
          <ul className="demand">
            {demand.map((d) => (
              <li key={d.company + d.role}>
                <span className="dm-who"><b>{d.company}</b> <small>{d.role} · first on {fmtDay(`${d.first}T09:00:00+05:30`)}</small></span>
                <span className="dm-bar" aria-label={`${d.covered} of ${d.students} covered`}><i style={{ width: `${(100 * d.covered) / d.students}%` }} /></span>
                <span className="dm-n">{d.covered} of {d.students} covered</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      </details>
    </>
  );
}
