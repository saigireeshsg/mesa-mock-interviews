import Link from "next/link";
import { requireInterviewer } from "@/lib/auth";
import { CopyField } from "@/components/copy-field";
import { googleConfigured } from "@/lib/google";
import { CALENDAR_MSG } from "@/lib/calendar-messages";
import { env } from "@/lib/env";
import { fmtDay, fmtTime } from "@/lib/time";
import { disconnectCalendar } from "./actions";

export const metadata = { title: "Home · Mesa Mock Interviews" };

type Dash = {
  month_done: number; total_done: number; month_booked: number; open_slots: number;
  upcoming: { id: string; scheduled_at: string; duration_min: number; format: string; meeting_url: string | null; student: string }[];
};

export default async function InterviewerHome({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; welcome?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireInterviewer();
  const [{ data: dash }, { data: me }, { data: conn }] = await Promise.all([
    supabase.rpc("interviewer_dashboard"),
    supabase.from("interviewers").select("full_name, booking_slug, status, max_sessions_per_month, weekly_hours, weekly_availability").eq("user_id", user.id).single(),
    supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string }>(),
  ]);
  const d = (dash ?? { month_done: 0, total_done: 0, month_booked: 0, open_slots: 0, upcoming: [] }) as Dash;
  const first = me?.full_name?.split(" ")[0] ?? "there";
  const link = `${env.siteUrl()}/book/${me?.booking_slug}`;
  const noHours = me && Object.keys(me.weekly_hours ?? {}).length === 0 && (me.weekly_availability ?? []).length === 0;
  const showSetup = !conn || noHours;
  const month = new Intl.DateTimeFormat("en-IN", { month: "long", timeZone: "Asia/Kolkata" }).format(new Date());

  return (
    <>
      <div className="head"><div><div className="crumb">Home</div><h1>Hi {first}</h1></div></div>
      {sp.welcome && <div className="alert ok">You&apos;re in. {conn ? "Your calendar is synced." : "One more step below and students can book you."}</div>}
      {sp.ok && <div className="alert ok">{CALENDAR_MSG[sp.ok] ?? sp.ok}</div>}
      {sp.error && <div className="alert err">{CALENDAR_MSG[sp.error] ?? sp.error}</div>}
      {me?.status !== "active" && (
        <div className="alert warn">Your profile is with the placement team for review. Students can book you once it is approved. You can set your hours now.</div>
      )}

      {showSetup && (
        <section className="setup">
          <div className="setup-h"><h2>Get bookable in 2 minutes</h2><span className="muted">{[true, !!conn, !noHours].filter(Boolean).length} of 3 done</span></div>
          <ol className="setup-steps">
            <li className="done"><span className="tick">✓</span><div><b>Profile ready</b><span className="muted">This is what students see.</span></div><Link className="btn ghost sm" href="/interviewer/profile">View</Link></li>
            <li className={conn ? "done" : ""}><span className="tick">{conn ? "✓" : "2"}</span><div><b>Sync Google Calendar</b><span className="muted">Busy times stay hidden. Mocks land on your calendar with a Meet link.</span></div>
              {conn ? <span className="hint">Synced</span> : googleConfigured() ? <a className="btn sm" href="/api/google/connect">Connect</a> : <span className="hint">Coming soon</span>}</li>
            <li className={noHours ? "" : "done"}><span className="tick">{noHours ? "3" : "✓"}</span><div><b>Pick the times you&apos;re free</b><span className="muted">Tap a week calendar. Strike off anything that doesn&apos;t work.</span></div>
              <Link className={`btn sm${noHours ? "" : " ghost"}`} href="/interviewer/availability">{noHours ? "Set times" : "Change"}</Link></li>
          </ol>
        </section>
      )}

      {d.upcoming[0] && (
        <section className="next-up">
          <div><div className="crumb">Next mock</div>
            <div className="nu-when">{fmtDay(d.upcoming[0].scheduled_at)}, {fmtTime(d.upcoming[0].scheduled_at)}</div>
            <div className="muted">{d.upcoming[0].student} · {d.upcoming[0].format.replace(/_/g, " ")} · {d.upcoming[0].duration_min} min</div></div>
          {d.upcoming[0].meeting_url ? <a className="btn" href={d.upcoming[0].meeting_url} target="_blank" rel="noreferrer">Join Meet</a> : <span className="hint">Meet link pending</span>}
        </section>
      )}

      <div className="kpis">
        <div className="kpi"><div className="v">{d.month_done}</div><div className="l">Mocks done in {month}</div></div>
        <div className="kpi"><div className="v">{d.total_done}</div><div className="l">Mocks done in total</div></div>
        <div className="kpi"><div className="v">{d.month_booked}<span className="of"> / {me?.max_sessions_per_month}</span></div><div className="l">Booked this month / your limit</div></div>
        <div className="kpi"><div className="v">{d.open_slots}</div><div className="l">Open times, next 4 weeks</div></div>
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
              <p className="muted" style={{ marginTop: 0 }}>Connect it so we skip times you are already busy, and add each mock to your calendar with a Google Meet link.</p>
              {googleConfigured()
                ? <a className="btn" href="/api/google/connect">Connect Google Calendar</a>
                : <p className="hint" style={{ margin: 0 }}>Calendar sync is being switched on by the placement team. Your hours still work without it.</p>}
            </>
          )}
        </section>
        )}
      </div>

      <section className="panel">
        <h2>Coming up</h2>
        {d.upcoming.length === 0 ? (
          <div className="empty">No mocks booked yet. They show up here as soon as someone books your link.</div>
        ) : (
          <table>
            <thead><tr><th>When</th><th>Student</th><th>Format</th><th /></tr></thead>
            <tbody>
              {d.upcoming.map((s) => (
                <tr key={s.id}>
                  <td>{fmtDay(s.scheduled_at)}, {fmtTime(s.scheduled_at)} <span className="muted">· {s.duration_min} min</span></td>
                  <td>{s.student}</td>
                  <td>{s.format.replace(/_/g, " ")}</td>
                  <td style={{ textAlign: "right" }}>
                    {s.meeting_url ? <a className="btn sm" href={s.meeting_url} target="_blank" rel="noreferrer">Join Meet</a> : <span className="hint">Meet link pending</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
