"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { MonthCal, type DayMark } from "@/components/month-cal";

export type PickSlot = { id: string; day: string; time: string };

/** Calendly flow: pick a date, pick a time, press Next. */
export function SlotPicker({ slots, base, today }: { slots: PickSlot[]; base: string; today: string }) {
  const router = useRouter();
  const marks = useMemo(() => {
    const m: Record<string, DayMark> = {};
    for (const s of slots) m[s.day] = { open: (m[s.day]?.open ?? 0) + 1 };
    return m;
  }, [slots]);
  const [day, setDay] = useState<string | null>(slots[0]?.day ?? null);
  const [time, setTime] = useState<string | null>(null);
  const list = slots.filter((s) => s.day === day);
  const label = day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) : "";

  return (
    <div className="pk">
      <div className="pk-cal">
        <MonthCal marks={marks} selected={day} today={today} onSelect={(d) => { setDay(d); setTime(null); }} />
        <p className="hint" style={{ margin: "14px 0 0" }}>Times are in India time (IST).</p>
      </div>
      <div className="pk-times">
        <div className="pk-day">{label}</div>
        <div className="pk-list">
          {list.map((s) => (
            <div key={s.id} className={`pk-row${time === s.id ? " on" : ""}`}>
              <button type="button" className="pk-time" onClick={() => setTime(s.id)}>{s.time}</button>
              {time === s.id && <button type="button" className="btn pk-next" onClick={() => router.push(`${base}${base.includes("?") ? "&" : "?"}slot=${s.id}`, { scroll: false })}>Next</button>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
