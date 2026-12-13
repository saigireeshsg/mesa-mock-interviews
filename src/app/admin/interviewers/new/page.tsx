import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { Tabs } from "@/components/tabs";
import { KINDS } from "@/lib/taxonomy";
import { ProfileForm } from "@/components/profile-form";
import { quickAddInterviewer, saveInterviewer } from "../actions";

/** Two ways in: the admin fills the profile, or sends the interviewer a link to fill it themselves. */
export default async function NewInterviewer({ searchParams }: { searchParams: Promise<{ error?: string; tab?: string }> }) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const tab = sp.tab === "manual" ? "manual" : "link";
  const { data: programs } = tab === "manual" ? await supabase.from("programs").select("id, code, name").order("code") : { data: [] };

  return (
    <>
      <div className="head"><div><Link className="crumb" href="/admin/interviewers">← Interviewers</Link><h1>Add interviewer</h1>
        <div className="muted">Send them a link to fill in their own profile, or fill it in yourself.</div></div></div>

      <Tabs base="/admin/interviewers/new" current={tab} items={[["link", "Send them a link"], ["manual", "Fill in details myself"]]} />
      {sp.error && <div className="alert err">{sp.error}</div>}

      {tab === "link" ? (
        <form action={quickAddInterviewer} className="panel" style={{ maxWidth: 560, display: "flex", flexDirection: "column", gap: 14 }}>
          <p className="muted" style={{ margin: 0 }}>Add their name and email. You get a personal link to send them, and they fill in the rest.</p>
          <label>Full name<input name="full_name" required autoFocus autoComplete="off" placeholder="Ananya Rao" /></label>
          <label>Email<input name="email" type="email" required autoComplete="off" placeholder="ananya@company.com" /><span className="hint">The link is tied to this email. They can't change it.</span></label>
          <div className="g2">
            <label>Type
              <select name="kind" defaultValue="founder">{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
            <label>Internal or external
              <select name="is_internal" defaultValue="false"><option value="false">External</option><option value="true">Internal (Mesa)</option></select>
            </label>
          </div>
          <div><button className="btn" type="submit">Add and get link</button></div>
        </form>
      ) : (
        <ProfileForm mode="admin" action={saveInterviewer} hidden={{}} programs={programs ?? []} draftKey="iv-new" submitLabel="Add interviewer" />
      )}
    </>
  );
}
