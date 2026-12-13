"use client";

import { useState } from "react";

export type DayMark = { open?: number; booked?: number; blocked?: boolean };

const ymd = (y: number, m: number, d: number) => `${y}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const DOW = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/**
 * Calendly-style month grid. Days with something on them are bold and clickable; the rest are muted.
 * Keys are IST calendar days (YYYY-MM-DD).
 */
export function MonthCal({ marks, selected, onSelect, today, clickEmpty = false }: {
  marks: Record<string, DayMark>; selected: string | null; onSelect: (day: string) => void; today: string; clickEmpty?: boolean;
}) {
  const keys = Object.keys(marks).sort();
  const start = (selected ?? keys[0] ?? today).slice(0, 7);
  const [ym, setYm] = useState(start);
  const [y, m] = ym.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: len }, (_, i) => i + 1)];
  const shift = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setYm(d.toISOString().slice(0, 7)); };
  const minYm = today.slice(0, 7);
  const maxYm = (keys[keys.length - 1] ?? today).slice(0, 7);
  const title = first.toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <div className="mc">
      <div className="mc-top">
        <b>{title}</b>
        <div className="mc-nav">
          <button type="button" onClick={() => shift(-1)} disabled={ym <= minYm} aria-label="Previous month">‹</button>
          <button type="button" onClick={() => shift(1)} disabled={ym >= maxYm} aria-label="Next month">›</button>
        </div>
      </div>
      <div className="mc-grid">
        {DOW.map((d) => <span key={d} className="mc-dow">{d}</span>)}
        {cells.map((d, i) => {
          if (d === null) return <span key={`x${i}`} />;
          const k = ymd(y, m - 1, d);
          const mk = marks[k];
          const live = k >= today && (clickEmpty || (mk && ((mk.open ?? 0) > 0 || (mk.booked ?? 0) > 0 || mk.blocked)));
          const has = mk && ((mk.open ?? 0) > 0 || (mk.booked ?? 0) > 0) && !mk.blocked && k >= today;
          const cls = ["mc-day", live ? "live" : "", has ? "has" : "", k === selected ? "on" : "", k === today ? "today" : "", mk?.blocked ? "blocked" : ""].join(" ");
          return (
            <button key={k} type="button" className={cls} disabled={!live} onClick={() => onSelect(k)} aria-pressed={k === selected}>
              {d}
              {mk && !mk.blocked && ((mk.open ?? 0) > 0 || (mk.booked ?? 0) > 0) && (
                <i className="mc-dots">{(mk.booked ?? 0) > 0 && <em className="b" />}{(mk.open ?? 0) > 0 && <em className="o" />}</i>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
