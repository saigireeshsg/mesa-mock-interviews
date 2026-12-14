import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { JobHeader } from "@/components/job";
import { fmtDay } from "@/lib/time";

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
  const { data } = await supabase.rpc("admin_board");
  const { students, demand } = (data ?? { students: [], demand: [] }) as { students: St[]; demand: Demand[] };
  const by = (k: State) => students.filter((s) => s.state === k);
  const total = students.length || 1;
  const stuck = students.filter((s) => LANES.find((l) => l.k === s.state)?.tone === "stuck").length;
  const moving = students.length - stuck;

  return (
    <>
      <JobHeader crumb="Readiness" job={stuck ? `${stuck} student${stuck === 1 ? " needs" : "s need"} the team this week` : "Every student is moving on their own"}
        done={moving} total={students.length} unit="students practising, ready or placed" />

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
    </>
  );
}
