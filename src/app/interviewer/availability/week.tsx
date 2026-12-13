"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "@/components/avatar";
import { setDayBlocked, setSlotOpen } from "../actions";

export type CalSlot = {
  id: string; day: number; start: number; end: number; status: "open" | "booked" | "withdrawn"; past: boolean;
  student: string | null; format: string | null; meeting_url: string | null;
};
export type CalDay = { date: string; label: string; num: string; today: boolean; blocked: boolean; past: boolean };

const HOUR = 52;
const t12 = (m: number) => { const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}${mm ? `:${String(mm).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`; };

export function WeekCalendar({ days, slots }: { days: CalDay[]; slots: CalSlot[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [view, flip] = useOptimistic(slots, (cur, id: string) =>
    cur.map((s) => (s.id === id ? { ...s, status: s.status === "open" ? "withdrawn" : "open" } as CalSlot : s)));

  const from = Math.min(9 * 60, ...slots.map((s) => Math.floor(s.start / 60) * 60));
  const to = Math.max(21 * 60, ...slots.map((s) => Math.ceil(s.end / 60) * 60));
  const hours = Array.from({ length: (to - from) / 60 }, (_, i) => from + i * 60);

  const tap = (s: CalSlot) => {
    if (s.past || s.status === "booked") return;
    setErr(null);
    start(async () => {
      flip(s.id);
      const e = await setSlotOpen(s.id, s.status === "withdrawn");
      if (e) setErr(e);
      router.refresh();
    });
  };
  const block = (d: CalDay) => start(async () => {
    setErr(null);
    const e = await setDayBlocked(d.date, !d.blocked);
    if (e) setErr(e);
    router.refresh();
  });

  return (
    <div className={`cal${pending ? " busy" : ""}`}>
      {err && <div className="alert err">{err}</div>}
      <div className="cal-head">
        <div />
        {days.map((d) => (
          <div key={d.date} className={`cal-dh${d.today ? " today" : ""}`}>
            <span className="cal-dow">{d.label}</span><span className="cal-num">{d.num}</span>
            {!d.past && <button type="button" className="cal-block" onClick={() => block(d)}>{d.blocked ? "Unblock" : "Block day"}</button>}
          </div>
        ))}
      </div>
      <div className="cal-body" style={{ height: hours.length * HOUR }}>
        <div className="cal-axis">{hours.map((h) => <span key={h} style={{ top: (h - from) / 60 * HOUR }}>{t12(h)}</span>)}</div>
        {days.map((d, i) => (
          <div key={d.date} className={`cal-col${d.blocked ? " blocked" : ""}${d.past ? " past" : ""}`}>
            {hours.map((h) => <div key={h} className="cal-line" style={{ top: (h - from) / 60 * HOUR }} />)}
            {d.blocked && <div className="cal-blocked-label">Not available</div>}
            {view.filter((s) => s.day === i).map((s) => {
              const style = { top: (s.start - from) / 60 * HOUR + 2, height: (s.end - s.start) / 60 * HOUR - 4 };
              if (s.status === "booked") {
                const body = (
                  <>
                    <Avatar name={s.student ?? "Student"} size="xs" />
                    <span className="cal-who"><b>{s.student ?? "Booked"}</b><small>{t12(s.start)} · {(s.format ?? "").replace(/_/g, " ")}</small></span>
                  </>
                );
                return s.meeting_url
                  ? <a key={s.id} href={s.meeting_url} target="_blank" rel="noreferrer" className="cal-slot booked" style={style} title="Join Google Meet">{body}</a>
                  : <div key={s.id} className="cal-slot booked" style={style}>{body}</div>;
              }
              return (
                <button key={s.id} type="button" disabled={s.past} onClick={() => tap(s)} style={style}
                  className={`cal-slot ${s.status}${s.past ? " past" : ""}`}
                  aria-label={s.status === "open" ? `Strike off ${t12(s.start)}` : `Reopen ${t12(s.start)}`}
                  title={s.status === "open" ? "Tap to strike off" : "Tap to reopen"}>
                  <span>{t12(s.start)}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}
