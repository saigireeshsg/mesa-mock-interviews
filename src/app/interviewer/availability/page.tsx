import { requireInterviewer } from "@/lib/auth";
import { byDay, fmtDay, fmtTime, todayIST } from "@/lib/time";
import { clearOverride, saveAvailability, setOverride, toggleSlot } from "../actions";
import { HoursEditor } from "./hours-editor";

export const metadata = { title: "Availability · Mesa Mock Interviews" };

const PARTS: Record<string, [string, string]> = { morning: ["09:00", "12:00"], afternoon: ["12:00", "17:00"], evening: ["17:00", "21:00"] };
const TIMES = Array.from({ length: 72 }, (_, i) => {
  const m = 6 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});
const t12 = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

type Slot = { id: string; starts_at: string; ends_at: string; status: "open" | "booked" | "withdrawn" };
type Override = { on_date: string; blocked: boolean; ranges: [string, string][] };

export default async function Availability({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireInterviewer();
  const { data: me } = await supabase.from("interviewers")
    .select("id, weekly_hours, weekly_availability, session_length_min, min_notice_hours, max_sessions_per_month, away_from, away_until")
    .eq("user_id", user.id).single();
  const today = todayIST();
  const horizon = new Date(Date.now() + 14 * 86400e3).toISOString();
  const [{ data: slots }, { data: overrides }] = await Promise.all([
    supabase.from("availability_slots").select("id, starts_at, ends_at, status")
      .eq("interviewer_id", me!.id).gt("starts_at", new Date().toISOString()).lt("starts_at", horizon).order("starts_at"),
    supabase.from("availability_overrides").select("on_date, blocked, ranges").eq("interviewer_id", me!.id).gte("on_date", today).order("on_date"),
  ]);

  // Show the hours they picked at onboarding until they set exact ones here.
  let initial = (me?.weekly_hours ?? {}) as Record<string, [string, string][]>;
  if (Object.keys(initial).length === 0) {
    initial = {};
    for (const w of (me?.weekly_availability ?? []) as string[]) {
      const [day, part] = w.split(":");
      if (PARTS[part]) initial[day] = [...(initial[day] ?? []), PARTS[part]].sort((a, b) => a[0].localeCompare(b[0]));
    }
  }
  const days = byDay((slots ?? []) as Slot[], (s) => s.starts_at);

  return (
    <>
      <div className="head"><div><div className="crumb">Availability</div><h1>When students can book you</h1></div></div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      <form action={saveAvailability} className="panel">
        <header className="panel-head">
          <div><h2>Weekly hours</h2><p className="hint">Times are in India time. We split them into mock-length slots for the next 4 weeks.</p></div>
        </header>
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

      <section className="panel">
        <header className="panel-head">
          <div><h2>Date changes</h2><p className="hint">Block a day, or set different hours for one date. This wins over your weekly hours.</p></div>
        </header>
        <form action={setOverride} className="ov">
          <label>Date<input name="on_date" type="date" required min={today} /></label>
          <div className="ov-kind">
            <label className="radio"><input type="radio" name="kind" value="block" defaultChecked /> Unavailable all day</label>
            <label className="radio"><input type="radio" name="kind" value="hours" /> Different hours</label>
          </div>
          <div className="ov-times">
            <select name="from" defaultValue="18:00" aria-label="From">{TIMES.map((t) => <option key={t} value={t}>{t12(t)}</option>)}</select>
            <span className="muted">to</span>
            <select name="to" defaultValue="20:00" aria-label="To">{TIMES.map((t) => <option key={t} value={t}>{t12(t)}</option>)}</select>
          </div>
          <button className="btn secondary">Add</button>
        </form>
        {(overrides ?? []).length > 0 && (
          <ul className="ov-list">
            {(overrides as Override[]).map((o) => (
              <li key={o.on_date}>
                <span className="ov-date">{fmtDay(`${o.on_date}T12:00:00+05:30`)}</span>
                <span className="muted">{o.blocked ? "Unavailable" : o.ranges.map(([a, b]) => `${t12(a)} to ${t12(b)}`).join(", ")}</span>
                <form action={clearOverride}><input type="hidden" name="on_date" value={o.on_date} /><button className="btn ghost sm">Remove</button></form>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel">
        <header className="panel-head">
          <div><h2>Next 2 weeks</h2><p className="hint">Remove a single time if something comes up. Booked times stay until the placement team moves them.</p></div>
        </header>
        {days.length === 0 ? (
          <div className="empty">No open times yet. Add weekly hours above.</div>
        ) : (
          <div className="slot-days">
            {days.map(([day, list]) => (
              <div className="slot-day" key={day}>
                <div className="slot-date">{fmtDay(list[0].starts_at)}</div>
                <div className="slot-list">
                  {list.map((s) => s.status === "booked" ? (
                    <span key={s.id} className="slot booked">{fmtTime(s.starts_at)}<em>Booked</em></span>
                  ) : (
                    <form key={s.id} action={toggleSlot} className={`slot ${s.status}`}>
                      <input type="hidden" name="slot" value={s.id} />
                      {s.status === "withdrawn" && <input type="hidden" name="restore" value="1" />}
                      <span>{fmtTime(s.starts_at)}</span>
                      <button aria-label={s.status === "open" ? `Remove ${fmtTime(s.starts_at)}` : `Reopen ${fmtTime(s.starts_at)}`}>{s.status === "open" ? "×" : "Undo"}</button>
                    </form>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </>
  );
}
