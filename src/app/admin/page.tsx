import { syncAllDue } from "@/lib/recall";
import { after } from "next/server";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { fmtDay, fmtTime } from "@/lib/time";
import { JobHeader, Queue } from "@/components/job";
import { checkKeys } from "@/lib/health";
import { ago, type Today } from "./data";
import { ClaudeCta } from "@/components/claude-cta";
import { setupState } from "@/lib/setup";

export const metadata = { title: "Today · Mock Interview Prep" };

const STATUS: Record<string, string> = { invited: "Link sent, form not filled", profile_complete: "Profile filled, needs your approval", pending_approval: "Needs your approval" };

export default async function TodayPage() {
  const { supabase, user } = await requireAdmin();
  after(() => syncAllDue().catch(() => {}));
  const [{ data }, keys, su] = await Promise.all([supabase.rpc("admin_today"), checkKeys(), setupState(supabase, user.id)]);
  const t = data as Today;
  const w = t.week, lw = t.last_week;
  const open = t.feedback_overdue.length + t.awaiting.filter((a) => a.status !== "invited").length + t.no_slots.length;
  const setup = ([["Note-taker (Recall.ai)", keys.recall], ["AI notes and dictation (Gemini)", keys.gemini]] as const)
    .filter(([, k]) => k.state !== "ok").map(([n, k]) => `${n}: ${k.state === "missing" ? "add the key in Vercel" : k.detail}`);

  return (
    <>
      <JobHeader crumb="Today" job={open ? `${open} thing${open === 1 ? "" : "s"} stand between students and useful mocks` : "Nothing is blocking a mock right now"}
        action={{ href: "/admin/mocks?tab=upcoming", label: "All mocks" }} />

      {(() => {
        // One sentence instead of five tiles: how many mocks actually helped, and the step that loses the most.
        const steps = [["booked", "Booked", w.held, null], ["show", "Showed up", w.show_rate, lw.show_rate], ["fb", "Feedback within a day", w.ontime_rate, lw.ontime_rate], ["useful", "Student found it useful", w.useful_rate, lw.useful_rate]] as const;
        const weak = steps.slice(1).filter((x) => x[2] !== null).sort((x, y) => (x[2] as number) - (y[2] as number))[0];
        const diff = w.useful - lw.useful;
        return (
          <section className="panel pulse">
            <p><b>{w.useful} mock{w.useful === 1 ? "" : "s"} helped a student this week</b>{diff ? <span className={diff > 0 ? "up" : "down"}> {diff > 0 ? "▲" : "▼"} {Math.abs(diff)} vs last week</span> : null}.{weak ? <> Most are lost at <b>{weak[1].toLowerCase()}</b> ({weak[2]}%).</> : null}</p>
            <ol className="chain">
              {steps.map(([k, l, v]) => <li key={k} className={weak && weak[0] === k ? "weak" : ""}><b>{v === null ? "–" : k === "booked" ? v : `${v}%`}</b><span>{k === "booked" ? "Held" : l}</span></li>)}
            </ol>
          </section>
        );
      })()}

      {su.done < su.total ? (
        <Link href="/admin/setup" className="panel setup-nudge">
          <span><b>Setup {su.done} of {su.total}</b> · {!su.calendar ? "connect your calendar" : !su.interviewers.active ? "add your first interviewer" : !su.students.total ? "import students" : su.students.signedIn / su.students.total < 0.8 ? `${su.students.total - su.students.signedIn} students haven't signed in` : "connect Claude"}</span>
          <span className="pbar"><i style={{ width: `${(su.done / su.total) * 100}%` }} /></span><span className="hint">Finish setup →</span>
        </Link>
      ) : <ClaudeCta connected />}

      <DayStrip mocks={t.today} />

      {setup.length > 0 && <div className="alert warn">{setup.map((x) => <div key={x}>{x}</div>)}</div>}

      {(() => {
        const clear = [!t.feedback_overdue.length && "feedback", !t.no_slots.length && "open times", !t.awaiting.length && "approvals"].filter(Boolean);
        return clear.length ? <p className="allclear">✓ All clear on {clear.join(", ")}.</p> : null;
      })()}
      <div className="grid2">
        <div>
          {t.feedback_overdue.length > 0 && <Queue title="Feedback overdue" hint="Over 24h since the mock ended" empty="Every held mock has feedback."
            items={t.feedback_overdue.map((f) => ({ key: f.id, href: `/admin/mocks/${f.id}`, tone: "warn" as const,
              main: `${f.interviewer} → ${f.student}`, sub: `${fmtDay(f.scheduled_at)}, ${fmtTime(f.scheduled_at)}`, tail: `${f.hours}h` }))} />}
          {t.no_slots.length > 0 && <Queue title="Interviewers with no open times" hint="Next 14 days" empty="Every active interviewer has open times."
            items={t.no_slots.map((i) => ({ key: i.id, href: `/admin/interviewers/${i.id}?tab=availability`, tone: "warn" as const, main: i.full_name, sub: "Students cannot book them", tail: "Add times →" }))} />}
          {t.awaiting.length > 0 && <Queue title="Interviewers to activate" empty="No one is waiting on you."
            items={t.awaiting.map((i) => ({ key: i.id, href: `/admin/interviewers/${i.id}`, tone: i.status === "invited" ? undefined : ("warn" as const), main: i.full_name, sub: STATUS[i.status] ?? i.status, tail: ago(i.since) }))} />}
        </div>
        <div>
          {t.today.length > 0 && <Queue title="On today" empty="No mocks today."
            items={t.today.map((m) => ({ key: m.id, href: `/admin/mocks/${m.id}`, main: `${m.student} with ${m.interviewer}`, sub: fmtTime(m.scheduled_at),
              tail: m.meeting_url ? "Meet ready" : "No Meet link", tone: m.meeting_url ? ("ok" as const) : ("warn" as const) }))} />}
          <Queue title={`Students with no mock in 30 days${t.idle_count > t.idle.length ? ` (${t.idle_count})` : ""}`} empty="Every student has a recent or booked mock."
            items={t.idle.map((s) => ({ key: s.id, href: `/admin/students?q=${encodeURIComponent(s.full_name)}`, main: s.full_name, sub: s.cohort, tail: s.last_at ? `Last mock ${ago(s.last_at)}` : "No mock yet" }))} />
          {t.idle_count > t.idle.length && <p className="hint" style={{ marginTop: -8 }}><Link href="/admin/students?filter=idle">See all {t.idle_count}</Link></p>}
        </div>
      </div>
    </>
  );
}

/** Today's mocks on one line, 8 AM to 10 PM IST: what's done, live and next at a glance. */
function DayStrip({ mocks }: { mocks: Today["today"] }) {
  if (!mocks.length) return null;
  const day = new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
  const from = Date.parse(`${day}T08:00:00+05:30`), to = Date.parse(`${day}T22:00:00+05:30`);
  const now = Date.now();
  const pos = (t: number) => `${Math.min(100, Math.max(0, ((t - from) / (to - from)) * 100))}%`;
  return (
    <section className="panel daystrip">
      <div className="row" style={{ justifyContent: "space-between" }}><b>Today, {mocks.length} mock{mocks.length === 1 ? "" : "s"}</b><span className="hint"><i className="ds-k done" />done <i className="ds-k live" />live <i className="ds-k next" />coming <i className="ds-k warn" />no Meet link</span></div>
      <div className="ds">
        {[8, 10, 12, 14, 16, 18, 20, 22].map((h) => <span key={h} className="ds-h" style={{ left: pos(Date.parse(`${day}T${String(h).padStart(2, "0")}:00:00+05:30`)) }}>{h > 12 ? h - 12 : h}{h >= 12 ? "pm" : "am"}</span>)}
        {now > from && now < to && <span className="ds-now" style={{ left: pos(now) }} />}
        {mocks.map((m) => {
          const st = Date.parse(m.scheduled_at), en = st + 45 * 60e3;
          const k = !m.meeting_url && st > now ? "warn" : en < now ? "done" : st <= now ? "live" : "next";
          return <Link key={m.id} href={`/admin/mocks/${m.id}`} className={`ds-m ${k}`} style={{ left: pos(st), width: `max(10px, ${((45 * 60e3) / (to - from)) * 100}%)` }} title={`${fmtTime(m.scheduled_at)} ${m.student} with ${m.interviewer}`} />;
        })}
      </div>
    </section>
  );
}
