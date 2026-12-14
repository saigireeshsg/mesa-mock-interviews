import Link from "next/link";
import { Squiggle } from "./doodles";

/** One sentence that says what this page is for, how far along it is, and the one thing to do next. */
export function JobHeader({ crumb, job, done, total, unit, action, children }: {
  crumb: string; job: string; done?: number; total?: number; unit?: string;
  action?: { href: string; label: string }; children?: React.ReactNode;
}) {
  const pct = total ? Math.round((100 * (done ?? 0)) / total) : null;
  return (
    <header className="job">
      <div className="job-text">
        <div className="crumb">{crumb}</div>
        <h1>{job}</h1>
        <Squiggle w={96} className="job-u" />
        {pct !== null && (
          <div className="meter" aria-label={`${done} of ${total} ${unit ?? ""}`}>
            <span className="meter-bar"><i style={{ width: `${pct}%` }} /></span>
            <span className="meter-l">{done} of {total} {unit}</span>
          </div>
        )}
      </div>
      <div className="job-act">
        {children}
        {action && <Link className="btn" href={action.href}>{action.label}</Link>}
      </div>
    </header>
  );
}

export type RailMock = {
  status: string; scheduled_at: string; duration_min?: number; has_focus?: boolean;
  notes?: string | null; has_feedback?: boolean; rated?: boolean;
};
const STEPS = ["Booked", "Prep", "Live", "Notes", "Feedback", "Rated"] as const;
export type Step = (typeof STEPS)[number];

/** Where a mock is in its life: Booked → Prep → Live → Notes → Feedback → Rated. */
export function railState(m: RailMock): { done: Set<Step>; now: Step | null; broken?: string } {
  const done = new Set<Step>(["Booked"]);
  if (m.status === "cancelled") return { done, now: null, broken: "Cancelled" };
  if (m.status === "no_show_student") return { done, now: null, broken: "Student no-show" };
  if (m.status === "no_show_interviewer") return { done, now: null, broken: "Interviewer no-show" };
  const start = Date.parse(m.scheduled_at), end = start + (m.duration_min ?? 45) * 60e3, t = Date.now();
  if (m.has_focus) done.add("Prep");
  if (t < start) return { done, now: m.has_focus ? "Live" : "Prep" };
  done.add("Prep");
  if (t < end) return { done, now: "Live" };
  done.add("Live");
  if (m.notes === "ready") done.add("Notes");
  if (m.has_feedback) { done.add("Notes"); done.add("Feedback"); }
  if (m.rated) done.add("Rated");
  const now = STEPS.find((s) => !done.has(s)) ?? null;
  return { done, now };
}

export function Rail({ m, compact }: { m: RailMock; compact?: boolean }) {
  const { done, now, broken } = railState(m);
  return (
    <ol className={`rail${compact ? " compact" : ""}`} aria-label="Mock progress">
      {STEPS.map((s) => (
        <li key={s} className={done.has(s) ? "d" : s === now ? "n" : ""} title={s}>
          <i />{!compact && <span>{s}</span>}
        </li>
      ))}
      {broken && <li className="x"><span>{broken}</span></li>}
      {compact && !broken && <li className="lbl"><span>{now ? `Now: ${now}` : "Closed"}</span></li>}
    </ol>
  );
}

/** A list of things to finish. Empty means the job is done, which is shown as a small win. */
export function Queue({ title, hint, items, empty }: {
  title: string; hint?: string; empty: string;
  items: { key: string; href?: string; main: React.ReactNode; sub?: React.ReactNode; tail?: React.ReactNode; tone?: "warn" | "ok" }[];
}) {
  return (
    <section className="queue">
      <div className="q-head"><h2>{title}</h2>{items.length > 0 && <span className="q-n">{items.length}</span>}{hint && <span className="hint">{hint}</span>}</div>
      {items.length === 0 ? <div className="q-empty">✓ {empty}</div> : (
        <ul>
          {items.map((i) => {
            const body = (<><span className={`q-dot ${i.tone ?? ""}`} /><span className="q-main"><b>{i.main}</b>{i.sub && <span className="muted">{i.sub}</span>}</span>{i.tail && <span className="q-tail">{i.tail}</span>}</>);
            return <li key={i.key}>{i.href ? <Link href={i.href}>{body}</Link> : <div>{body}</div>}</li>;
          })}
        </ul>
      )}
    </section>
  );
}

/** A number, with how it moved against last week. */
export function Delta({ label, v, prev, suffix = "", hint }: { label: string; v: number | null; prev?: number | null; suffix?: string; hint?: string }) {
  const d = v !== null && prev !== null && prev !== undefined ? v - prev : null;
  return (
    <div className="kpi">
      <div className="v">{v ?? "–"}{v !== null && suffix}</div>
      <div className="l">{label}{d !== null && d !== 0 && <span className={d > 0 ? "up" : "down"}> {d > 0 ? "▲" : "▼"} {Math.abs(d)}{suffix}</span>}</div>
      {hint && <div className="l" style={{ marginTop: 2 }}>{hint}</div>}
    </div>
  );
}
