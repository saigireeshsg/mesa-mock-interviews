import { syncAllDue } from "@/lib/recall";
import { after } from "next/server";
import Link from "next/link";
import { requireInterviewer } from "@/lib/auth";
import { CopyField } from "@/components/copy-field";
import { googleConfigured } from "@/lib/google";
import { CALENDAR_MSG } from "@/lib/calendar-messages";
import { env } from "@/lib/env";
import { fmtDay, fmtTime } from "@/lib/time";
import { disconnectCalendar } from "./actions";
import { JobHeader, Queue } from "@/components/job";
import { Ring, Badges } from "@/components/game";
import { Flame, Sparkle, Squiggle, Dots, LoopArrow } from "@/components/doodles";
import { interviewerGame } from "@/lib/game";
import { FORMATS, label } from "@/lib/taxonomy";

export const metadata = { title: "Home · Mock Interview Prep" };

type Row = { id: string; scheduled_at: string; duration_min: number; format: string; status: string; meeting_url: string | null;
  student_focus: string | null; has_feedback: boolean; student: { full_name: string; cohort: string } };
type Demand = { open_14d: number; booked_14d: number; waiting: number };
type Dash = {
  month_done: number; total_done: number; month_booked: number; open_slots: number;
  upcoming: { id: string; scheduled_at: string; duration_min: number; format: string; meeting_url: string | null; student: string }[];
};

export default async function InterviewerHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; welcome?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireInterviewer();
  after(() => syncAllDue().catch(() => {}));
  const [{ data: dash }, { data: me }, { data: conn }, { data: rowsData }, { data: dem }, { data: notes }] = await Promise.all([
    supabase.rpc("interviewer_dashboard"),
    supabase.from("interviewers").select("full_name, booking_slug, status, max_sessions_per_month, weekly_hours, weekly_availability").eq("user_id", user.id).single(),
    supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string }>(),
    supabase.rpc("interviewer_sessions"),
    supabase.rpc("interviewer_demand"),
    supabase.from("mock_notes").select("session_id").eq("status", "ready").is("approved_at", null),
  ]);
  const { data: fbs } = await supabase.from("feedback").select("session_id, submitted_at, source");
  const rows = (rowsData ?? []) as Row[];
  const now = Date.now();
  const end = (r: Row) => Date.parse(r.scheduled_at) + r.duration_min * 60e3;
  const due = rows.filter((r) => !r.has_feedback && end(r) < now && ["scheduled", "completed"].includes(r.status));
  const soon = rows.filter((r) => r.status === "scheduled" && end(r) >= now).reverse().slice(0, 5);
  const toApprove = rows.filter((r) => r.has_feedback && (notes ?? []).some((n) => n.session_id === r.id));
  const dm = (dem ?? { open_14d: 0, booked_14d: 0, waiting: 0 }) as Demand;
  const g = interviewerGame(rows, (fbs ?? []) as { session_id: string; submitted_at: string; source: string | null }[]);
  const hrs = (iso: string, mins: number) => Math.max(0, Math.floor((now - Date.parse(iso) - mins * 60e3) / 3600e3));
  const d = (dash ?? { month_done: 0, total_done: 0, month_booked: 0, open_slots: 0, upcoming: [] }) as Dash;
  const first = me?.full_name?.split(" ")[0] ?? "there";
  const link = `${env.siteUrl()}/book/${me?.booking_slug}`;
  const noHours = me && Object.keys(me.weekly_hours ?? {}).length === 0 && (me.weekly_availability ?? []).length === 0;
  const showSetup = noHours; // calendar sync is optional while Meet invites come from the placement calendar
  const month = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "Asia/Kolkata" }).format(new Date());

  return (
    <>
      <JobHeader crumb={`Hi ${first}`}
        job={due.length ? `${due.length} student${due.length === 1 ? " is" : "s are"} waiting on your feedback` : soon[0] ? "You're all caught up. Prep for your next mock" : "You're all caught up"}
        action={due[0] ? { href: `/interviewer/mocks/${due[0].id}`, label: "Write feedback" } : soon[0] ? { href: `/interviewer/mocks/${soon[0].id}`, label: "Open prep" } : undefined} />
      {sp.welcome && <div className="alert ok">You&apos;re in. {conn ? "Your calendar is synced." : "One more step below and students can book you."}</div>}
      {sp.ok && <div className="alert ok">{CALENDAR_MSG[sp.ok] ?? sp.ok}</div>}
      {sp.error && <div className="alert err">{CALENDAR_MSG[sp.error] ?? sp.error}</div>}
      {me?.status !== "active" && (
        <div className="alert warn">Your profile is with the placement team for review. Students can book you once it is approved. You can set your hours now.</div>
      )}

      {showSetup && (
        <section className="setup">
          <div className="setup-h"><h2>Get bookable in 2 minutes</h2><span className="muted">{noHours ? 1 : 2} of 2 done</span></div>
          <ol className="setup-steps">
            <li className="done"><span className="tick">✓</span><div><b>Profile ready</b><span className="muted">This is what students see.</span></div><Link className="btn ghost sm" href="/interviewer/profile">View</Link></li>
            <li className={noHours ? "" : "done"}><span className="tick">{noHours ? "2" : "✓"}</span><div><b>Pick the times you&apos;re free</b><span className="muted">Tap a week calendar. Strike off anything that doesn&apos;t work.</span></div>
              <Link className={`btn sm${noHours ? "" : " ghost"}`} href="/interviewer/availability">{noHours ? "Set times" : "Change"}</Link></li>
          </ol>
        </section>
      )}

      <section className="hero">
        <Sparkle className="d1" /><Dots className="d2" /><LoopArrow className="d3" />
        <Ring value={g.onTimePct} label={g.given ? `${g.onTimePct}%` : "–"} sub="on time" />
        <div className="hero-mid">
          <div className="crumb">Your impact</div>
          <div className="hero-level">{g.helped} student{g.helped === 1 ? "" : "s"} helped<Squiggle w={140} className="u" /></div>
          <div className="hero-stats">
            <span><Flame lit={g.streak > 0} /> <b>{g.streak}</b> on-time streak</span>
            <span><b>{g.given}</b> scorecard{g.given === 1 ? "" : "s"} sent</span>
            {g.due > 0 ? <span className="owe"><b>{g.due}</b> waiting on you</span> : <span className="zero">Inbox zero</span>}
          </div>
          <div className="hint">{g.due ? "Feedback within 24 hours keeps your streak alive. Dictate it in about 3 minutes." : "Nothing owed. Students get feedback faster from you than most."}</div>
        </div>
        <Badges list={g.badges} />
      </section>

      <div className="grid2">
        <div>
          <Queue title="Feedback due" hint="Students see it as soon as you send it" empty="No feedback owed."
            items={due.map((r) => ({ key: r.id, href: `/interviewer/mocks/${r.id}`, tone: hrs(r.scheduled_at, r.duration_min) > 24 ? ("warn" as const) : undefined,
              main: r.student.full_name, sub: `${label(FORMATS, r.format)} · ${fmtDay(r.scheduled_at)}`, tail: `${hrs(r.scheduled_at, r.duration_min)}h ago` }))} />
          {toApprove.length > 0 && <Queue title="AI notes to check" hint="They go to the student after 24h anyway" empty=""
            items={toApprove.map((r) => ({ key: r.id, href: `/interviewer/mocks/${r.id}`, main: r.student.full_name, sub: "Read and send the call notes" }))} />}
          <Queue title="Coming up" empty="Nothing booked. Students book from your open times."
            items={soon.map((r) => ({ key: r.id, href: `/interviewer/mocks/${r.id}`, tone: r.meeting_url ? ("ok" as const) : undefined,
              main: `${r.student.full_name} · ${fmtDay(r.scheduled_at)}, ${fmtTime(r.scheduled_at)}`, sub: r.student_focus ? `Wants: ${r.student_focus}` : "Has not said what to focus on",
              tail: "Prep →" }))} />
        </div>
        <section className="panel">
          <h2>Your hours, next 14 days</h2>
          <div className="tree" style={{ gridTemplateColumns: "repeat(3, 1fr)" }}>
            <div className="node"><div className="v">{dm.open_14d}</div><div className="l">Open times</div></div>
            <div className="node"><div className="v">{dm.booked_14d}</div><div className="l">Booked</div></div>
            <div className="node"><div className="v">{dm.waiting}</div><div className="l">Students at your level with nothing booked</div></div>
          </div>
          <p className="muted" style={{ marginBottom: 12 }}>{dm.open_14d === 0 ? "Students cannot book you right now." : dm.waiting > dm.open_14d ? `More students are waiting than you have times. ${Math.min(3, dm.waiting - dm.open_14d)} more slots would help.` : "You have enough open times."}
</p>
          <p className="hint" style={{ marginTop: -6 }}>{d.month_done} done this month, {d.total_done} in total.</p>
          <Link className={`btn sm${dm.open_14d === 0 ? "" : " secondary"}`} href="/interviewer/availability">Change hours</Link>
        </section>
      </div>

      <div className={showSetup ? "" : "grid-2"}>
        <section className="panel">
          <h2>Your booking link</h2>
          <p className="muted" style={{ marginTop: 0 }}>Share it with the placement team or students. It shows your profile and the times you have open.</p>
          <CopyField value={link} />
          <div className="row" style={{ marginTop: 12 }}>
            <a className="btn secondary sm" href={`/book/${me?.booking_slug}`} target="_blank" rel="noreferrer">Open page</a>
            <Link className="btn ghost sm" href="/interviewer/availability">{noHours ? "Set your hours" : "Change hours"}</Link>
          </div>
        </section>

        {!showSetup && (
        <section className="panel">
          <h2>Google Calendar</h2>
          {conn ? (
            <>
              <p style={{ marginTop: 0 }}><span className="badge active">Connected</span> <span className="muted">{conn.google_email}</span></p>
              <p className="muted">Busy times on your calendar are hidden from your booking page. Every booked mock is added to your calendar with a Google Meet link and the student is invited.</p>
              <form action={disconnectCalendar}><button className="btn danger sm">Disconnect</button></form>
            </>
          ) : (
            <>
              <p className="muted" style={{ marginTop: 0 }}>Optional. Connect it so students never see times you are already busy. Mock invites reach you by email either way.</p>
              {googleConfigured()
                ? <a className="btn" href="/api/google/connect">Connect Google Calendar</a>
                : <p className="hint" style={{ margin: 0 }}>Calendar sync is being switched on by the placement team. Your hours still work without it.</p>}
            </>
          )}
        </section>
        )}
      </div>

    </>
  );
}
