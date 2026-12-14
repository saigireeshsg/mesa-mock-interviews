import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { fmtDay, fmtTime } from "@/lib/time";
import { FORMATS, label } from "@/lib/taxonomy";
import { Tabs } from "@/components/tabs";
import { JobHeader, Rail } from "@/components/job";
import { VERDICT, type AdminMock } from "../data";

export const metadata = { title: "Mocks · Mesa Mock Interviews" };
const TABS = ["upcoming", "feedback", "done", "cancelled"] as const;
const JOB: Record<string, string> = {
  upcoming: "Make sure every booked mock happens",
  feedback: "Get feedback in for every held mock",
  done: "Mocks that closed the loop",
  cancelled: "Cancelled mocks, and why",
};

export default async function Mocks({ searchParams }: { searchParams: Promise<{ tab?: string; q?: string }> }) {
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "upcoming";
  const { supabase } = await requireAdmin();
  const [{ data }, ...counts] = await Promise.all([
    supabase.rpc("admin_mocks", { p_tab: tab }),
    ...TABS.map((t) => supabase.rpc("admin_mocks", { p_tab: t })),
  ]);
  const q = (sp.q ?? "").toLowerCase();
  const rows = ((data ?? []) as AdminMock[]).filter((m) => !q || `${m.student} ${m.interviewer} ${m.cohort}`.toLowerCase().includes(q));
  const n = (i: number) => ((counts[i].data ?? []) as unknown[]).length;
  const withoutPrep = tab === "upcoming" ? rows.filter((m) => !m.has_focus || !m.meeting_url).length : 0;

  return (
    <>
      <JobHeader crumb="Mocks" job={JOB[tab]}
        {...(tab === "upcoming" && rows.length ? { done: rows.length - withoutPrep, total: rows.length, unit: "have a Meet link and the student's focus" } : {})}
        {...(tab === "feedback" ? { done: n(2), total: n(2) + n(1), unit: "held mocks have feedback" } : {})} />
      <Tabs base="/admin/mocks" current={tab} items={[["upcoming", "Coming up", n(0)], ["feedback", "Feedback due", n(1)], ["done", "Done", n(2)], ["cancelled", "Cancelled", n(3)]]} />
      <form className="filters"><input type="hidden" name="tab" value={tab} /><input name="q" defaultValue={sp.q} placeholder="Search student, interviewer or cohort" style={{ minWidth: 280 }} /></form>
      <div className="panel" style={{ padding: 0, overflowX: "auto" }}>
        <table>
          <thead><tr><th>When (IST)</th><th>Student</th><th>Interviewer</th><th>Round</th><th>Progress</th>{tab === "done" && <th>Verdict</th>}</tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id}>
                <td style={{ whiteSpace: "nowrap" }}><Link className="rowlink" href={`/admin/mocks/${m.id}`}>{fmtDay(m.scheduled_at)}</Link><div className="hint">{fmtTime(m.scheduled_at)}</div></td>
                <td>{m.student}<div className="hint">{m.cohort}</div></td>
                <td>{m.interviewer}</td>
                <td>{label(FORMATS, m.format)}</td>
                <td><Rail m={m} compact /></td>
                {tab === "done" && <td>{m.verdict ? <span className={`badge ${m.verdict}`}>{VERDICT[m.verdict]}</span> : <span className={`badge ${m.status}`}>{m.status.replace(/_/g, " ")}</span>}</td>}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={6} className="empty">{q ? "No mocks match that search." : tab === "feedback" ? "✓ Every held mock has feedback." : "Nothing here yet."}</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
