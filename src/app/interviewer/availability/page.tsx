import { requireInterviewer } from "@/lib/auth";
import { JobHeader } from "@/components/job";
import { saveAvailability } from "../actions";
import { HoursEditor } from "./hours-editor";
import { MonthAvailability, type MSlot } from "./month";
import { fmtTime, dayKey } from "@/lib/time";
import { busyEvents, googleConfigured } from "@/lib/google";

export const metadata = { title: "Availability · Mock Interview Prep" };

const PARTS: Record<string, [string, string]> = { morning: ["09:00", "12:00"], afternoon: ["12:00", "17:00"], evening: ["17:00", "21:00"] };
const IST = 330 * 60e3;
// Dates are handled as IST calendar days; this shifts an instant so UTC getters read IST wall time.
const ist = (d: Date | string) => new Date(new Date(d).getTime() + IST);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

type Row = { id: string; starts_at: string; ends_at: string; status: MSlot["status"]; student: string | null; format: string | null; meeting_url: string | null };

export default async function Availability({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; hours?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireInterviewer();
  const now = ist(new Date());
  const todayKey = ymd(now);
  // From the 1st of this month, two 31-day windows: covers this month and the next 4+ weeks of generated times.
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const from2 = new Date(from.getTime() + 31 * 86400e3);

  const [{ data: me }, { data: a }, { data: b }, { data: dem }] = await Promise.all([
    supabase.from("interviewers")
      .select("weekly_hours, weekly_availability, session_length_min, min_notice_hours, max_sessions_per_month, away_from, away_until")
      .eq("user_id", user.id).single(),
    supabase.rpc("interviewer_week", { p_from: ymd(from), p_days: 31 }),
    supabase.rpc("interviewer_week", { p_from: ymd(from2), p_days: 31 }),
    supabase.rpc("interviewer_demand"),
  ]);
  const dm = (dem ?? { open_14d: 0, booked_14d: 0, waiting: 0 }) as { open_14d: number; booked_14d: number; waiting: number };
  type Wk = { slots: Row[]; blocked_days: string[] };
  const wa = (a ?? { slots: [], blocked_days: [] }) as Wk, wb = (b ?? { slots: [], blocked_days: [] }) as Wk;
  const nowMs = Date.now();
  const rows = [...wa.slots, ...wb.slots];
  // Open times that clash with the interviewer's Google Calendar are hidden from students; here we say which event blocks them.
  let cal: "on" | "off" | "error" = "off";
  let busy: { title: string; a: number; z: number }[] = [];
  const future = rows.filter((s) => Date.parse(s.ends_at) > nowMs);
  if (googleConfigured() && future.length) {
    try {
      const last = future.reduce((m, s) => (s.ends_at > m ? s.ends_at : m), future[0].ends_at);
      busy = (await busyEvents(user.id, new Date(nowMs).toISOString(), last)).map((e) => ({ title: e.title, a: Date.parse(e.start), z: Date.parse(e.end) }));
      cal = "on";
    } catch (e) {
      cal = /not connected|No calendar|connect/i.test((e as Error).message) ? "off" : "error";
    }
  }
  const slots: MSlot[] = rows.map((s) => {
    const a = Date.parse(s.starts_at), z = Date.parse(s.ends_at);
    const hit = s.status === "open" && z > nowMs ? busy.find((b) => a < b.z && z > b.a) : undefined;
    return {
      id: s.id, day: dayKey(s.starts_at), time: fmtTime(s.starts_at), end: fmtTime(s.ends_at), status: s.status,
      student: s.student, format: s.format, meeting_url: s.meeting_url, past: a <= nowMs,
      clash: hit ? `${hit.title} · ${fmtTime(new Date(hit.a).toISOString())}–${fmtTime(new Date(hit.z).toISOString())}` : null,
    };
  });
  const blocked = [...wa.blocked_days, ...wb.blocked_days];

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
      <JobHeader crumb="Hours" job="Keep enough open times for the students who need you" done={Math.min(dm.open_14d, Math.max(dm.waiting, 1))} total={Math.max(dm.waiting, 1)}
        unit={`open times for ${dm.waiting} student${dm.waiting === 1 ? "" : "s"} waiting at your level, next 14 days`}>
        <a className="btn secondary sm" href="?hours=1#hours">Edit weekly hours</a>
      </JobHeader>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}
      <p className="muted" style={{ marginTop: -6 }}>Pick a date to see its times. Switch a time off if it doesn&apos;t work, or take the whole day off.</p>

      <section className="panel" style={{ padding: 0, overflow: "hidden" }}>
        <MonthAvailability slots={slots} blocked={blocked} today={todayKey} cal={cal} />
      </section>

      <details className="panel settings-fold" id="hours" open={!!sp.hours}>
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
                {[[0, "None (on demand)"], [4, "4 hours"], [12, "12 hours"], [24, "1 day"], [48, "2 days"], [72, "3 days"], [168, "1 week"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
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
