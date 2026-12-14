import { requireAdmin } from "@/lib/auth";
import { fmtDay } from "@/lib/time";
import { JobHeader } from "@/components/job";
import Link from "next/link";
import { ago, VERDICT } from "../data";

export const metadata = { title: "Students · Mock Interview Prep" };

type St = {
  id: string; full_name: string; roll_no: string; cohort: string; program: string; signed_in: boolean; resume: boolean; roles: string[];
  quota: number; used: number; done: number; upcoming: string | null; last_at: string | null; verdicts: string[];
};

export default async function Students({ searchParams }: { searchParams: Promise<{ q?: string; cohort?: string; filter?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireAdmin();
  const { data } = await supabase.rpc("admin_students");
  const all = (data ?? []) as St[];
  const cohorts = [...new Set(all.map((s) => s.cohort))];
  const idle = (s: St) => !s.upcoming && (!s.last_at || Date.now() - Date.parse(s.last_at) > 30 * 86400e3);
  // Onboarding to Ready as one funnel. Each stage links to the students who have not reached it yet: that list is the work.
  const STAGES: [string, string, (s: St) => boolean][] = [
    ["signed", "Signed in", (s) => s.signed_in],
    ["resume", "Resume up", (s) => s.resume],
    ["target", "Target role set", (s) => s.roles.length > 0],
    ["practised", "Had a mock", (s) => s.done > 0 || Boolean(s.upcoming)],
    ["ready", "Rated Ready", (s) => s.verdicts.at(-1) === "ready"],
  ];
  const stuck = STAGES.find(([k]) => sp.filter === `not_${k}`);
  const q = (sp.q ?? "").toLowerCase();
  const rows = all.filter((s) =>
    (!q || `${s.full_name} ${s.roll_no}`.toLowerCase().includes(q)) && (!sp.cohort || s.cohort === sp.cohort) &&
    (sp.filter !== "idle" || idle(s)) && (sp.filter !== "ready" || s.verdicts.at(-1) === "ready") && (sp.filter !== "setup" || !s.signed_in || !s.resume) && (!stuck || !stuck[2](s)));
  const ready = all.filter((s) => s.verdicts.at(-1) === "ready").length;

  return (
    <>
      <JobHeader crumb="Students" job="Get every student from roster to Ready before placements" done={ready} total={all.length} unit="students rated Ready in their latest mock"
        action={{ href: "/admin/setup#students", label: "Import students" }} />
      <div className="funnel">
        <Link href="/admin/students" className={`fn-step${!sp.filter ? " on" : ""}`}><b>{all.length}</b><span>On the roster</span><i style={{ width: "100%" }} /></Link>
        {STAGES.map(([k, l, ok]) => {
          const n = all.filter(ok).length;
          return (
            <Link key={k} href={`/admin/students?filter=not_${k}`} className={`fn-step${sp.filter === `not_${k}` ? " on" : ""}`} title={`Show the ${all.length - n} who haven't`}>
              <b>{n}</b><span>{l}</span><i style={{ width: `${all.length ? (n / all.length) * 100 : 0}%` }} />
              {all.length - n > 0 && <small>{all.length - n} not yet →</small>}
            </Link>
          );
        })}
      </div>
      {stuck && <div className="alert warn">{rows.length} student{rows.length === 1 ? "" : "s"} not yet at &ldquo;{stuck[1]}&rdquo;. {stuck[0] === "signed" ? <Link href="/admin/setup#signin">Share the sign-in link</Link> : stuck[0] === "practised" ? <Link href="/admin/readiness">See who to nudge on Readiness</Link> : "Ask Claude to draft a nudge to this list."}</div>}
      <form className="filters">
        <input name="q" defaultValue={sp.q} placeholder="Name or roll number" style={{ minWidth: 220 }} />
        <select name="cohort" defaultValue={sp.cohort ?? ""}><option value="">All cohorts</option>{cohorts.map((c) => <option key={c}>{c}</option>)}</select>
        <select name="filter" defaultValue={sp.filter ?? ""}>
          <option value="">Everyone</option>{stuck && <option value={sp.filter}>Not yet: {stuck[1]}</option>}<option value="idle">No mock in 30 days</option><option value="setup">Not set up (no sign-in or resume)</option><option value="ready">Ready</option>
        </select>
        <button className="btn sm secondary">Apply</button>
      </form>
      <div className="panel" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead><tr><th>Student</th><th>Cohort</th><th>Aiming for</th><th>Mocks used</th><th>Verdict trend</th><th>Next or last</th><th>Set up</th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td><b>{s.full_name}</b><div className="hint">{s.roll_no}</div></td>
                <td>{s.cohort}</td>
                <td>{s.roles.slice(0, 2).join(", ") || <span className="muted">Not set</span>}</td>
                <td><span className="qbar" title={`${s.used} of ${s.quota}`}>{Array.from({ length: Math.min(s.quota, 12) }, (_, i) => <i key={i} className={i < s.used ? "on" : ""} />)}</span> <span className="hint">{s.used}/{s.quota}</span></td>
                <td>{s.verdicts.length ? <span className="vdots">{s.verdicts.slice(-6).map((v, i) => <i key={i} className={v} title={VERDICT[v]} />)}</span> : <span className="muted">No feedback yet</span>}</td>
                <td>{s.upcoming ? <span className="badge scheduled">{fmtDay(s.upcoming)}</span> : <span className={idle(s) ? "badge not_ready" : "hint"}>{s.last_at ? `Last ${ago(s.last_at)}` : "No mock yet"}</span>}</td>
                <td className="hint">{s.signed_in ? "Signed in" : "Never signed in"}{s.resume ? " · resume" : " · no resume"}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7} className="empty">No students match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
