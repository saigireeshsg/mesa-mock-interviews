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
          <thead><tr><th>Student</th><th>Where they are</th><th>Mocks</th><th>Next</th></tr></thead>
          <tbody>
            {rows.map((s) => {
              // One stage per student: the first funnel step they have not reached, so the table reads as a to-do list.
              const gap = STAGES.find(([, , ok]) => !ok(s));
              return (
                <tr key={s.id}>
                  <td><b>{s.full_name}</b><div className="hint">{s.cohort}{s.roles.length ? ` · ${s.roles.slice(0, 2).join(", ")}` : ""}</div></td>
                  <td>{gap ? <span className={`badge ${gap[0] === "ready" ? "almost" : "not_ready"}`}>{gap[0] === "ready" ? "Practising" : `Needs: ${gap[1].toLowerCase()}`}</span> : <span className="badge ready">Ready</span>}
                    {s.verdicts.length > 0 && <span className="vdots" style={{ marginLeft: 8 }}>{s.verdicts.slice(-5).map((v, i) => <i key={i} className={v} title={VERDICT[v]} />)}</span>}</td>
                  <td>{s.used} of {s.quota}</td>
                  <td>{s.upcoming ? <span className="badge scheduled">{fmtDay(s.upcoming)}</span> : <span className={idle(s) ? "badge not_ready" : "hint"}>{s.last_at ? `Last ${ago(s.last_at)}` : "No mock yet"}</span>}</td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={4} className="empty">No students match.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
