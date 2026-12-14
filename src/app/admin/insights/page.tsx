import { requireAdmin } from "@/lib/auth";
import { JobHeader } from "@/components/job";
import type { M } from "../data";

export const metadata = { title: "Insights · Mock Interview Prep" };

type L2 = {
  open_slots_14d: number; active_students: number; booked_30d: number; late_cancels_30d: number; student_no_shows_30d: number;
  interviewer_no_shows_30d: number; median_hours_to_feedback: number | null; notes_ready_30d: number; held_30d: number; avg_useful: number | null; ready_share: number | null;
};

const LEVER: Record<string, string> = {
  "Show rate": "Students miss or late-cancel. Ask them to move a mock instead of cancelling, and check every mock today has a Meet link.",
  "Feedback in 24h": "Interviewers are slow to send scorecards. Chase the overdue ones on Mocks; the AI-filled scorecard takes them 2 minutes.",
  "Rated useful": "Students don't find mocks useful. Match interviewers to their target role and make sure students say what to push on when they book.",
};

export default async function Insights() {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.rpc("admin_insights");
  const { weeks, l2 } = data as { weeks: { week: string; m: M }[]; l2: L2 };
  const max = Math.max(1, ...weeks.map((w) => w.m.useful));
  const cur = weeks.at(-1)!.m, prev = weeks.at(-2)?.m;
  const pct = (v: number | null) => (v === null ? "–" : `${v}%`);
  const wk = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  // The weakest L1 link is where to push this week.
  const links = [["Show rate", cur.show_rate ?? prev?.show_rate], ["Feedback in 24h", cur.ontime_rate ?? prev?.ontime_rate], ["Rated useful", cur.useful_rate ?? prev?.useful_rate]] as const;
  const weakest = [...links].filter(([, v]) => v !== null && v !== undefined).sort((a, b) => (a[1] as number) - (b[1] as number))[0];

  return (
    <>
      <JobHeader crumb="Insights" job={weakest ? `Fix ${weakest[0].toLowerCase()} first: it's where most mocks stop helping` : "Not enough mocks yet to see a trend"} />
      {weakest && <div className="calls one"><div className="call warn"><span className="call-k">This week&apos;s one move</span><b>{weakest[0]}: {weakest[1]}%</b><span>{LEVER[weakest[0]]}</span></div></div>}

      <section className="panel">
        <h2>Mocks that helped, per week</h2>
        <p className="hint" style={{ marginTop: 0 }}>Counted when the mock happened, feedback came within a day, and the student rated it 4 or 5.</p>
        <div className="bars">
          {weeks.map((w, i) => (
            <div key={w.week} className={`b${i === weeks.length - 1 ? " cur" : ""}`} title={`${w.m.useful} useful of ${w.m.held} held`}>
              <b>{w.m.useful}</b><i style={{ height: `${(w.m.useful / max) * 110}px` }} /><span>{wk(w.week)}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Where this week&apos;s mocks drop off</h2>
        <div className="tree">
          <div className="node"><div className="v">{cur.booked}</div><div className="l">Booked</div></div>
          <div className="node"><div className="v">{pct(cur.show_rate)}</div><div className="l">Showed up</div></div>
          <div className="node"><div className="v">{pct(cur.ontime_rate)}</div><div className="l">Feedback in 24h</div></div>
          <div className="node"><div className="v">{pct(cur.useful_rate)}</div><div className="l">Rated useful</div></div>
        </div>
      </section>

      <details className="numbers">
        <summary><b>Everything that moves these, last 30 days</b></summary>
      <section className="panel">
        <table>
          <thead><tr><th>Input</th><th>Now</th><th>Moves</th><th>Lever</th></tr></thead>
          <tbody>
            <tr><td>Open interviewer times, next 14 days</td><td>{l2.open_slots_14d} for {l2.active_students} students</td><td>Booked</td><td>Ask interviewers with no times to add some (Today page)</td></tr>
            <tr><td>Students who booked</td><td>{l2.booked_30d} of {l2.active_students}</td><td>Booked</td><td>Nudge idle students from Students, filter "No mock in 30 days"</td></tr>
            <tr><td>Late cancels</td><td>{l2.late_cancels_30d}</td><td>Show rate</td><td>Students can now move a mock instead of cancelling</td></tr>
            <tr><td>No-shows (student / interviewer)</td><td>{l2.student_no_shows_30d} / {l2.interviewer_no_shows_30d}</td><td>Show rate</td><td>Calendar invites go to both; check Meet links on Today</td></tr>
            <tr><td>Median hours to feedback</td><td>{l2.median_hours_to_feedback ?? "–"}</td><td>Feedback in 24h</td><td>AI draft from the note-taker plus dictation; nudge overdue ones</td></tr>
            <tr><td>Calls with AI notes</td><td>{l2.notes_ready_30d} of {l2.held_30d}</td><td>Feedback in 24h, useful</td><td>Add the Recall.ai and Gemini keys</td></tr>
            <tr><td>Average usefulness</td><td>{l2.avg_useful ?? "–"} / 5</td><td>Rated useful</td><td>Students tell the interviewer what to push on when they book</td></tr>
            <tr><td>Students rated Ready in their latest mock</td><td>{pct(l2.ready_share)}</td><td>Outcome</td><td>The point of all of the above</td></tr>
          </tbody>
        </table>
      </section>
      </details>
    </>
  );
}
