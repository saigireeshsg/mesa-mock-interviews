"use client";

import { useState } from "react";

type Range = [string, string];
type Hours = Record<string, Range[]>;
const DAYS = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] as const;
const TIMES = Array.from({ length: 72 }, (_, i) => {
  const m = 6 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});
const label = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
};

function TimeSelect({ value, onChange, aria }: { value: string; onChange: (v: string) => void; aria: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={aria}>
      {TIMES.map((t) => <option key={t} value={t}>{label(t)}</option>)}
    </select>
  );
}

export function HoursEditor({ initial }: { initial: Hours }) {
  const [hours, setHours] = useState<Hours>(initial);
  const set = (day: string, ranges: Range[]) => setHours((h) => {
    const n = { ...h };
    if (ranges.length) n[day] = ranges; else delete n[day];
    return n;
  });
  const bad = Object.values(hours).flat().some(([a, b]) => b <= a);
  const copyToWeekdays = (from: string) => setHours((h) => {
    const n = { ...h };
    for (const [k] of DAYS.slice(0, 5)) if (h[from]) n[k] = h[from].map((r) => [...r] as Range);
    return n;
  });

  return (
    <div className="hours">
      <input type="hidden" name="weekly_hours" value={JSON.stringify(hours)} />
      {DAYS.map(([k, name]) => {
        const ranges = hours[k] ?? [];
        return (
          <div className="hours-row" key={k}>
            <label className="hours-day">
              <input type="checkbox" checked={ranges.length > 0} onChange={(e) => set(k, e.target.checked ? [["18:00", "21:00"]] : [])} />
              <span>{name}</span>
            </label>
            <div className="hours-ranges">
              {ranges.length === 0 && <span className="muted">Unavailable</span>}
              {ranges.map(([a, b], i) => (
                <div className="hours-range" key={i}>
                  <TimeSelect value={a} aria={`${name} start`} onChange={(v) => set(k, ranges.map((r, j) => (j === i ? [v, r[1]] : r)))} />
                  <span className="muted">to</span>
                  <TimeSelect value={b} aria={`${name} end`} onChange={(v) => set(k, ranges.map((r, j) => (j === i ? [r[0], v] : r)))} />
                  <button type="button" className="btn ghost sm icon" aria-label="Remove time range" onClick={() => set(k, ranges.filter((_, j) => j !== i))}>×</button>
                  {b <= a && <span className="field-err">End must be after start</span>}
                </div>
              ))}
            </div>
            <div className="hours-actions">
              <button type="button" className="btn ghost sm" onClick={() => set(k, [...ranges, ranges.length ? [ranges[ranges.length - 1][1], ranges[ranges.length - 1][1] < "21:00" ? "21:00" : "23:30"] : ["09:00", "12:00"]])}>Add</button>
              {k === "mon" && ranges.length > 0 && <button type="button" className="btn ghost sm" onClick={() => copyToWeekdays("mon")}>Copy to weekdays</button>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
