import Link from "next/link";
import { requireInterviewer } from "@/lib/auth";
import { saveAvailability } from "../actions";
import { HoursEditor } from "./hours-editor";
import { WeekCalendar, type CalDay, type CalSlot } from "./week";

export const metadata = { title: "Availability · Mesa Mock Interviews" };

const PARTS: Record<string, [string, string]> = { morning: ["09:00", "12:00"], afternoon: ["12:00", "17:00"], evening: ["17:00", "21:00"] };
const IST = 330 * 60e3;
// Dates are handled as IST calendar days; this shifts an instant so UTC getters read IST wall time.
const ist = (d: Date | string) => new Date(new Date(d).getTime() + IST);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

type Row = { id: string; starts_at: string; ends_at: string; status: CalSlot["status"]; student: string | null; format: string | null; meeting_url: string | null };

export default async function Availability({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; w?: string }> }) {
  const sp = await searchParams;
  const w = Math.max(-4, Math.min(8, Number(sp.w ?? 0) || 0));
  const { supabase, user } = await requireInterviewer();

  const now = ist(new Date());
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((now.getUTCDay() + 6) % 7) + w * 7));
  const todayKey = ymd(now);

  const [{ data: me }, { data: week }] = await Promise.all([
    supabase.from("interviewers")
      .select("weekly_hours, weekly_availability, session_length_min, min_notice_hours, max_sessions_per_month, away_from, away_until")
      .eq("user_id", user.id).single(),
    supabase.rpc("interviewer_week", { p_from: ymd(monday), p_days: 7 }),
  ]);
  const wk = (week ?? { slots: [], blocked_days: [] }) as { slots: Row[]; blocked_days: string[] };

  const days: CalDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getTime() + i * 86400e3);
    const key = ymd(d);
    return {
      date: key, today: key === todayKey, past: key < todayKey, blocked: wk.blocked_days.includes(key),
      label: d.toLocaleDateString("en-IN", { weekday: "short", timeZone: "UTC" }), num: String(d.getUTCDate()),
    };
  });
  const nowMs = Date.now();
  const slots: CalSlot[] = wk.slots.map((s) => {
    const a = ist(s.starts_at), b = ist(s.ends_at);
    return {
      id: s.id, status: s.status, student: s.student, format: s.format, meeting_url: s.meeting_url,
      day: Math.floor((Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()) - monday.getTime()) / 86400e3),
      start: a.getUTCHours() * 60 + a.getUTCMinutes(), end: b.getUTCHours() * 60 + b.getUTCMinutes() || 1440,
      past: new Date(s.starts_at).getTime() <= nowMs,
    };
  });
  const count = (st: CalSlot["status"]) => slots.filter((s) => s.status === st && !s.past).length;
  const range = `${days[0].num} ${new Date(monday).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })} – ${days[6].num} ${new Date(monday.getTime() + 6 * 86400e3).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })}`;

  let initial = (me?.weekly_hours ?? {}) as Record<string, [string, string][]>;
  if (Object.keys(initial).length === 0) {
    initial = {};
    for (const x of (me?.weekly_availability ?? []) as string[]) {
      const [day, part] = x.split(":");
      if (PARTS[part]) initial[day] = [...(initial[day] ?? []), PARTS[part]];
    }
  }
  const today = todayKey;

  return (
    <>
      <div className="head">
        <div><div className="crumb">Availability</div><h1>Your week</h1></div>
        <div className="row">
          <Link className="btn ghost sm" href="/interviewer/availability">Today</Link>
          <Link className="btn secondary sm icon" href={`/interviewer/availability?w=${w - 1}`} aria-label="Previous week">‹</Link>
          <span className="cal-range">{range}</span>
          <Link className="btn secondary sm icon" href={`/interviewer/availability?w=${w + 1}`} aria-label="Next week">›</Link>
        </div>
      </div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <div className="cal-legend">
        <span><i className="lgd open" />{count("open")} open</span>
        <span><i className="lgd booked" />{count("booked")} booked</span>
        <span><i className="lgd withdrawn" />{count("withdrawn")} struck off</span>
        <span className="hint">Tap an open time to strike it off. Tap again to bring it back.</span>
      </div>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        <WeekCalendar days={days} slots={slots} />
      </section>

      <details className="panel settings-fold">
        <summary><span><b>Usual weekly hours</b><span className="hint"> · new open times are made from these, 4 weeks ahead</span></span><span className="btn secondary sm">Edit</span></summary>
        <form action={saveAvailability} style={{ marginTop: 16 }}>
          <HoursEditor initial={initial} />
          <div className="form-grid" style={{ marginTop: 20 }}>
            <label>Mock length
              <select name="session_length_min" defaultValue={String(me?.session_length_min ?? 45)}>
                {[30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </select>
            </label>
            <label>Minimum notice
              <select name="min_notice_hours" defaultValue={String(me?.min_notice_hours ?? 24)}>
                {[[4, "4 hours"], [12, "12 hours"], [24, "1 day"], [48, "2 days"], [72, "3 days"], [168, "1 week"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label>Most mocks a month<input name="max_sessions_per_month" type="number" min={0} max={100} defaultValue={me?.max_sessions_per_month ?? 4} /></label>
            <label>Away from<input name="away_from" type="date" min={today} defaultValue={me?.away_from ?? ""} /></label>
            <label>Back on<input name="away_until" type="date" min={today} defaultValue={me?.away_until ?? ""} /></label>
          </div>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 16 }}><button className="btn">Save hours</button></div>
        </form>
      </details>
    </>
  );
}
