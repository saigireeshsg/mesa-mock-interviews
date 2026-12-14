"use client";

import { useMemo, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { MonthCal, type DayMark } from "@/components/month-cal";
import { setDayBlocked, setSlotOpen } from "../actions";

export type MSlot = {
  id: string; day: string; time: string; end: string; status: "open" | "booked" | "withdrawn"; past: boolean;
  student: string | null; format: string | null; meeting_url: string | null;
  /** The calendar event that hides this open time from students, if any. */
  clash?: string | null;
};

type View = { slots: MSlot[]; blocked: string[] };
type Act = { kind: "slot"; id: string } | { kind: "day"; day: string };

/** Pick a date on the month, then switch each time on or off. Booked times show the student. */
export function MonthAvailability({ slots, blocked, today, cal = "off" }: { slots: MSlot[]; blocked: string[]; today: string; cal?: "on" | "off" | "error" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [view, apply] = useOptimistic<View, Act>({ slots, blocked }, (cur, a) =>
    a.kind === "slot"
      ? { ...cur, slots: cur.slots.map((s) => (s.id === a.id ? { ...s, status: s.status === "open" ? "withdrawn" : "open" } : s)) }
      : { ...cur, blocked: cur.blocked.includes(a.day) ? cur.blocked.filter((d) => d !== a.day) : [...cur.blocked, a.day] });

  const marks = useMemo(() => {
    const m: Record<string, DayMark> = {};
    for (const s of view.slots) {
      if (s.past) continue;
      const k = (m[s.day] ??= {});
      if (s.status === "open" && !s.clash) k.open = (k.open ?? 0) + 1;
      if (s.status === "open" && s.clash) k.open = k.open ?? 0;
      if (s.status === "booked") k.booked = (k.booked ?? 0) + 1;
      if (s.status === "withdrawn") k.open = k.open ?? 0;
    }
    for (const d of view.blocked) m[d] = { ...(m[d] ?? {}), blocked: true };
    return m;
  }, [view]);

  const firstLive = Object.keys(marks).filter((k) => k >= today).sort()[0] ?? today;
  const [day, setDay] = useState<string>(firstLive);
  const list = view.slots.filter((s) => s.day === day);
  const isBlocked = view.blocked.includes(day);
  const open = list.filter((s) => s.status === "open" && !s.past && !s.clash).length;
  const clashes = list.filter((s) => s.status === "open" && !s.past && s.clash).length;
  const label = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

  const run = (a: Act, call: () => Promise<string | null>) => start(async () => {
    setErr(null);
    apply(a);
    const e = await call();
    if (e) setErr(e);
    router.refresh();
  });

  return (
    <div className={`ma${pending ? " busy" : ""}`}>
      <div className="ma-cal">
        <MonthCal marks={marks} selected={day} today={today} onSelect={setDay} clickEmpty />
        <div className="ma-key"><span><em className="o" />Open</span><span><em className="b" />Booked</span><span><em className="x" />Day off</span></div>
        <div className="hint ma-cal-state">{cal === "on" ? "Google Calendar is connected. Times that clash with your events are hidden from students." : cal === "error" ? "Couldn't read your Google Calendar just now, so clashes aren't shown. Students still can't book a time that clashes." : <>Your Google Calendar isn&apos;t connected, so students can book over your other meetings. <a href="/api/google/connect">Connect it</a></>}</div>
      </div>

      <div className="ma-day">
        <div className="ma-head">
          <div><div className="ma-date">{label}</div><div className="hint">{isBlocked ? "You're off this day." : list.length ? `${open} open · ${list.filter((s) => s.status === "booked").length} booked${clashes ? ` · ${clashes} hidden by your calendar` : ""}` : "No times on this day."}</div></div>
          {day >= today && (
            <label className="switch" title={isBlocked ? "Turn this day back on" : "Take the whole day off"}>
              <input type="checkbox" checked={!isBlocked} onChange={() => run({ kind: "day", day }, () => setDayBlocked(day, !isBlocked))} />
              <span className="track"><span className="knob" /></span>
              <span className="switch-l">{isBlocked ? "Day off" : "Available"}</span>
            </label>
          )}
        </div>
        {err && <div className="alert err">{err}</div>}

        {!isBlocked && list.length > 0 && (
          <ul className="ma-list">
            {list.map((s) => s.status === "booked" ? (
              <li key={s.id} className="ma-row booked">
                <span className="ma-time">{s.time}</span>
                <span className="ma-who"><Avatar name={s.student ?? "Student"} size="xs" /><span><b>{s.student ?? "Booked"}</b><small>{(s.format ?? "mock").replace(/_/g, " ")} · until {s.end}</small></span></span>
                {s.meeting_url ? <a className="btn sm" href={s.meeting_url} target="_blank" rel="noreferrer">Join Meet</a> : <span className="hint">Meet link pending</span>}
              </li>
            ) : (
              <li key={s.id} className={`ma-row ${s.status}${s.past ? " past" : ""}${s.clash && !s.past ? " clash" : ""}`}>
                <span className="ma-time">{s.time}</span>
                <span className="ma-state">{s.past ? "Passed" : s.clash ? <><b>Hidden from students</b><small>Clashes with {s.clash}</small></> : s.status === "open" ? "Open for booking" : "Not available"}</span>
                {!s.past && (
                  <label className="switch">
                    <input type="checkbox" checked={s.status === "open"} aria-label={`${s.time} available`}
                      onChange={() => run({ kind: "slot", id: s.id }, () => setSlotOpen(s.id, s.status !== "open"))} />
                    <span className="track"><span className="knob" /></span>
                  </label>
                )}
              </li>
            ))}
          </ul>
        )}
        {!isBlocked && list.length === 0 && (
          <div className="empty" style={{ marginTop: 12 }}>Nothing set for this day. Your usual weekly hours below decide which days get times.</div>
        )}
      </div>
    </div>
  );
}
