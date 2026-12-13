import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { KINDS } from "@/lib/taxonomy";
import { quickAddInterviewer } from "../actions";

export default async function NewInterviewer({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  return (
    <>
      <div className="head"><div><Link className="crumb" href="/admin/interviewers">← Interviewers</Link><h1>Add interviewer</h1>
        <div className="muted">Add their name and email. You get a personal link to send them, and they fill in the rest.</div></div></div>
      {sp.error && <div className="alert err">{sp.error}</div>}
      <form action={quickAddInterviewer} className="panel" style={{ maxWidth: 560, display: "flex", flexDirection: "column", gap: 14 }}>
        <label>Full name<input name="full_name" required autoFocus /></label>
        <label>Email<input name="email" type="email" required /></label>
        <div className="g2">
          <label>Type
            <select name="kind" defaultValue="founder">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
          <label>Internal or external
            <select name="is_internal" defaultValue="false"><option value="false">External</option><option value="true">Internal (Mesa)</option></select>
          </label>
        </div>
        <div><button className="btn" type="submit">Add and get onboarding link</button></div>
      </form>
    </>
  );
}
