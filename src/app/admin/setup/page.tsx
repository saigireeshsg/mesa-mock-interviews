import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { setupState } from "@/lib/setup";
import { googleConfigured } from "@/lib/google";
import { env } from "@/lib/env";
import { StudentImport } from "./import";
import { CopyLink } from "./copy";

export const metadata = { title: "Setup · Mock Interview Prep" };

/** Every one-time job on one page, in the order that unblocks the next. Done steps fold away. */
export default async function Setup() {
  const { supabase, user } = await requireAdmin();
  const [s, { data: cohorts }] = await Promise.all([
    setupState(supabase, user.id),
    supabase.from("cohorts").select("id, name, status").in("status", ["planned", "active"]).order("start_date", { ascending: false }),
  ]);
  const signIn = `${env.siteUrl()}/forgot?role=student&first=1`;
  const pct = s.students.total ? Math.round((s.students.signedIn / s.students.total) * 100) : 0;
  const steps = [
    { id: "calendar", t: "Connect your Google Calendar", done: Boolean(s.calendar), why: "Mocks you book get a Meet link and land on everyone's calendar.",
      status: s.calendar ? `Connected as ${s.calendar}` : "Not connected",
      body: googleConfigured() ? <a className="btn sm" href="/api/google/connect">Connect Google Calendar</a> : <span className="hint">Google sign-in is not configured on the server yet.</span> },
    { id: "interviewers", t: "Bring in interviewers", done: s.interviewers.active > 0, why: "Students can only book people who are Active and have open times.",
      status: `${s.interviewers.active} active of ${s.interviewers.total}${s.interviewers.waiting ? `, ${s.interviewers.waiting} waiting for your approval` : ""}`,
      body: <div className="row" style={{ gap: 8 }}><Link className="btn sm" href="/admin/interviewers/new">Add an interviewer</Link>{s.interviewers.waiting > 0 && <Link className="btn sm secondary" href="/admin/interviewers?tab=onboarding">Approve {s.interviewers.waiting}</Link>}<span className="hint">Each gets a link to fill their own profile and times.</span></div> },
    { id: "students", t: "Import students", done: s.students.total > 0, why: "Only students on the roster can sign in and book.",
      status: `${s.students.total} on the roster`, body: <StudentImport cohorts={(cohorts ?? []) as { id: string; name: string }[]} /> },
    { id: "signin", t: "Get students signed in", done: s.students.total > 0 && pct >= 80, why: "A student who never signs in never books. Aim for 80% before the placement window.",
      status: `${s.students.signedIn} of ${s.students.total} signed in (${pct}%)`,
      body: <div><div className="pbar"><i style={{ width: `${pct}%` }} /></div><p className="hint">Paste this in the batch WhatsApp group. Students set a password with their college email, or use Google.</p><CopyLink url={signIn} /> <Link className="hint" href="/admin/students?filter=setup">See who hasn&apos;t</Link></div> },
    { id: "claude", t: "Connect Claude", done: s.claude, why: "Then just ask: add an interviewer, who's stalling, draft nudges. Every change can be undone.",
      status: s.claude ? "Connected" : "Not connected", body: <Link className="btn sm" href="/admin/claude">Connect Claude</Link> },
  ];
  const next = steps.find((x) => !x.done);

  return (
    <>
      <div className="head">
        <div><div className="crumb">Set up once</div><h1>{next ? `${s.done} of ${s.total} done. Next: ${next.t.toLowerCase()}` : "All set. You only come back here for a new batch."}</h1></div>
      </div>
      <div className="setup-ring"><div className="pbar big"><i style={{ width: `${(s.done / s.total) * 100}%` }} /></div></div>
      <ol className="setup">
        {steps.map((x, i) => (
          <li key={x.id} id={x.id} className={x.done ? "done" : x === next ? "next" : ""}>
            <span className="n">{x.done ? "✓" : i + 1}</span>
            <div className="body">
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}><b>{x.t}</b><span className="hint">{x.status}</span></div>
              {x.done && x.id !== "students" ? <details><summary className="hint">Change</summary><p className="hint">{x.why}</p>{x.body}</details>
                : <><p className="hint" style={{ margin: "4px 0 10px" }}>{x.why}</p>{x.body}</>}
            </div>
          </li>
        ))}
      </ol>
    </>
  );
}
