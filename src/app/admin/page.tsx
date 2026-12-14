import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { fmtDay, fmtTime } from "@/lib/time";
import { JobHeader, Queue, Delta } from "@/components/job";
import { checkKeys } from "@/lib/health";
import { ago, type Today } from "./data";

export const metadata = { title: "Today · Mesa Mock Interviews" };

const STATUS: Record<string, string> = { invited: "Link sent, form not filled", profile_complete: "Profile filled, needs your approval", pending_approval: "Needs your approval" };

export default async function TodayPage() {
  const { supabase } = await requireAdmin();
  const [{ data }, keys, { data: cal }] = await Promise.all([
    supabase.rpc("admin_today"), checkKeys(), supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string }>(),
  ]);
  const t = data as Today;
  const w = t.week, lw = t.last_week;
  const open = t.feedback_overdue.length + t.awaiting.filter((a) => a.status !== "invited").length + t.no_slots.length;
  const setup = ([["Note-taker (Recall.ai)", keys.recall], ["AI notes and dictation (Gemini)", keys.gemini]] as const)
    .filter(([, k]) => k.state !== "ok").map(([n, k]) => `${n}: ${k.state === "missing" ? "add the key in Vercel" : k.detail}`);

  return (
    <>
      <JobHeader crumb="Today" job={open ? `${open} thing${open === 1 ? "" : "s"} stand between students and useful mocks` : "Nothing is blocking a mock right now"}
        action={{ href: "/admin/mocks?tab=upcoming", label: "All mocks" }} />

      <div className="kpis">
        <div className="kpi nsm"><div className="v">{w.useful}</div><div className="l">Useful mocks, last 7 days{lw.useful !== w.useful && <span className={w.useful > lw.useful ? "up" : "down"}> {w.useful > lw.useful ? "▲" : "▼"} {Math.abs(w.useful - lw.useful)}</span>}</div><div className="l">Held, feedback in 24h, rated 4+</div></div>
        <Delta label="Mocks held" v={w.held} prev={lw.held} />
        <Delta label="Show rate" v={w.show_rate} prev={lw.show_rate} suffix="%" />
        <Delta label="Feedback in 24h" v={w.ontime_rate} prev={lw.ontime_rate} suffix="%" />
        <Delta label="Rated useful" v={w.useful_rate} prev={lw.useful_rate} suffix="%" />
      </div>

      {!cal && (
        <section className="empty-hero" style={{ marginBottom: 16 }}>
          <div><b>Connect the placement calendar.</b> <span className="muted">Every mock is created on it with a Meet link, and the student and interviewer get the invite by email. Without it, bookings have no Meet link and the note-taker cannot join.</span></div>
          <a className="btn" href="/api/google/connect">Connect Google Calendar</a>
        </section>
      )}
      {setup.length > 0 && <div className="alert warn">{setup.map((x) => <div key={x}>{x}</div>)}</div>}

      <div className="grid2">
        <div>
          <Queue title="Feedback overdue" hint="Over 24h since the mock ended" empty="Every held mock has feedback."
            items={t.feedback_overdue.map((f) => ({ key: f.id, href: `/admin/mocks/${f.id}`, tone: "warn" as const,
              main: `${f.interviewer} → ${f.student}`, sub: `${fmtDay(f.scheduled_at)}, ${fmtTime(f.scheduled_at)}`, tail: `${f.hours}h` }))} />
          <Queue title="Interviewers with no open times" hint="Next 14 days" empty="Every active interviewer has open times."
            items={t.no_slots.map((i) => ({ key: i.id, href: `/admin/interviewers/${i.id}?tab=availability`, tone: "warn" as const, main: i.full_name, sub: "Students cannot book them", tail: "Add times →" }))} />
          <Queue title="Interviewers to activate" empty="No one is waiting on you."
            items={t.awaiting.map((i) => ({ key: i.id, href: `/admin/interviewers/${i.id}`, tone: i.status === "invited" ? undefined : ("warn" as const), main: i.full_name, sub: STATUS[i.status] ?? i.status, tail: ago(i.since) }))} />
        </div>
        <div>
          <Queue title="On today" empty="No mocks today."
            items={t.today.map((m) => ({ key: m.id, href: `/admin/mocks/${m.id}`, main: `${m.student} with ${m.interviewer}`, sub: fmtTime(m.scheduled_at),
              tail: m.meeting_url ? "Meet ready" : "No Meet link", tone: m.meeting_url ? ("ok" as const) : ("warn" as const) }))} />
          <Queue title={`Students with no mock in 30 days${t.idle_count > t.idle.length ? ` (${t.idle_count})` : ""}`} empty="Every student has a recent or booked mock."
            items={t.idle.map((s) => ({ key: s.id, href: `/admin/students?q=${encodeURIComponent(s.full_name)}`, main: s.full_name, sub: s.cohort, tail: s.last_at ? `Last mock ${ago(s.last_at)}` : "No mock yet" }))} />
          {t.idle_count > t.idle.length && <p className="hint" style={{ marginTop: -8 }}><Link href="/admin/students?filter=idle">See all {t.idle_count}</Link></p>}
        </div>
      </div>
    </>
  );
}
