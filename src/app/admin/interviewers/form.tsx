import { FORMATS, FUNCTIONS, KINDS, LEVELS } from "@/lib/taxonomy";
import { saveInterviewer } from "./actions";

type Iv = {
  id?: string; full_name?: string; email?: string; phone?: string | null; linkedin_url?: string | null;
  organisation?: string | null; designation?: string | null; years_experience?: number | null; city?: string | null;
  kind?: string; is_internal?: boolean; functions?: string[]; formats?: string[]; levels?: string[];
  sectors?: string[]; languages?: string[]; modes?: string[]; max_sessions_per_month?: number; source?: string | null;
};

export function InterviewerForm({ iv = {}, programs, selectedPrograms = [] }: {
  iv?: Iv; programs: { id: string; code: string; name: string }[]; selectedPrograms?: string[];
}) {
  const has = (arr: string[] | undefined, v: string) => (arr ?? []).includes(v);
  return (
    <form action={saveInterviewer} className="panel" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {iv.id && <input type="hidden" name="id" value={iv.id} />}
      <div className="grid">
        <label>Full name *<input name="full_name" required defaultValue={iv.full_name} /></label>
        <label>Email *<input name="email" type="email" required defaultValue={iv.email} /></label>
        <label>Phone / WhatsApp<input name="phone" defaultValue={iv.phone ?? ""} /></label>
        <label>LinkedIn URL<input name="linkedin_url" type="url" defaultValue={iv.linkedin_url ?? ""} /></label>
        <label>Organisation<input name="organisation" defaultValue={iv.organisation ?? ""} /></label>
        <label>Designation<input name="designation" defaultValue={iv.designation ?? ""} /></label>
        <label>Years of experience<input name="years_experience" type="number" min={0} defaultValue={iv.years_experience ?? ""} /></label>
        <label>City<input name="city" defaultValue={iv.city ?? ""} /></label>
        <label>Type *
          <select name="kind" defaultValue={iv.kind ?? "founder"}>
            {KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <label>Internal or external *
          <select name="is_internal" defaultValue={String(iv.is_internal ?? false)}>
            <option value="true">Internal (Mesa)</option>
            <option value="false">External</option>
          </select>
        </label>
        <label>Max sessions / month<input name="max_sessions_per_month" type="number" min={0} max={100} defaultValue={iv.max_sessions_per_month ?? 4} /></label>
        <label>Referred by<input name="source" defaultValue={iv.source ?? ""} /></label>
      </div>
      <fieldset><legend>Functions</legend><div className="checks">
        {FUNCTIONS.map((f) => <label key={f}><input type="checkbox" name="functions" value={f} defaultChecked={has(iv.functions, f)} />{f}</label>)}
      </div></fieldset>
      <fieldset><legend>Interview formats</legend><div className="checks">
        {FORMATS.map(([v, l]) => <label key={v}><input type="checkbox" name="formats" value={v} defaultChecked={has(iv.formats, v)} />{l}</label>)}
      </div></fieldset>
      <div className="grid">
        <fieldset><legend>Can assess</legend><div className="checks">
          {LEVELS.map(([v, l]) => <label key={v}><input type="checkbox" name="levels" value={v} defaultChecked={has(iv.levels, v)} />{l}</label>)}
        </div></fieldset>
        <fieldset><legend>Programs served</legend><div className="checks">
          {programs.map((p) => <label key={p.id}><input type="checkbox" name="programs" value={p.id} defaultChecked={selectedPrograms.includes(p.id)} />{p.code}</label>)}
          {!programs.length && <span className="muted">No programs yet</span>}
        </div></fieldset>
        <fieldset><legend>Mode</legend><div className="checks">
          {["online", "campus"].map((m) => <label key={m}><input type="checkbox" name="modes" value={m} defaultChecked={has(iv.modes ?? ["online"], m)} />{m}</label>)}
        </div></fieldset>
      </div>
      <div className="grid">
        <label>Sectors (comma separated)<input name="sectors" defaultValue={(iv.sectors ?? []).join(", ")} placeholder="Fintech, SaaS, D2C" /></label>
        <label>Languages (comma separated)<input name="languages" defaultValue={(iv.languages ?? []).join(", ")} placeholder="English, Hindi" /></label>
      </div>
      <div><button className="btn" type="submit">{iv.id ? "Save changes" : "Add interviewer"}</button></div>
    </form>
  );
}
