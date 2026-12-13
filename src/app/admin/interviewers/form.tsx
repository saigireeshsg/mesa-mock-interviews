import { FORMATS, FUNCTIONS, KINDS, LEVELS } from "@/lib/taxonomy";
import { saveInterviewer } from "./actions";

type Iv = {
  id?: string; full_name?: string; email?: string; phone?: string | null; linkedin_url?: string | null;
  organisation?: string | null; designation?: string | null; years_experience?: number | null; city?: string | null;
  kind?: string; is_internal?: boolean; functions?: string[]; formats?: string[]; levels?: string[];
  sectors?: string[]; languages?: string[]; modes?: string[]; max_sessions_per_month?: number; source?: string | null;
  headline?: string | null; bio?: string | null; highlights?: string[]; past_companies?: string[]; target_companies?: string[];
  target_roles?: string[]; interview_approach?: string | null; scheduling_link?: string | null;
};

export function InterviewerForm({ iv = {}, programs, selectedPrograms = [] }: {
  iv?: Iv; programs: { id: string; code: string; name: string }[]; selectedPrograms?: string[];
}) {
  const has = (arr: string[] | undefined, v: string) => (arr ?? []).includes(v);
  return (
    <form action={saveInterviewer} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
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
      <fieldset><legend>Profile shown to students</legend>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label>Photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" /><span className="hint">Replaces the current photo. Under 2 MB.</span></label>
          <label>Headline<input name="headline" maxLength={120} defaultValue={iv.headline ?? ""} /></label>
          <label>Bio<textarea name="bio" rows={3} maxLength={1200} defaultValue={iv.bio ?? ""} /></label>
          {[...(iv.highlights ?? []), "", "", ""].slice(0, 3).map((h, i) => (
            <label key={i}>Highlight {i + 1}<input name="highlights" maxLength={140} defaultValue={h} /></label>
          ))}
          <div className="g2">
            <label>Previous companies<input name="past_companies" defaultValue={(iv.past_companies ?? []).join(", ")} /></label>
            <label>Companies they can mock for<input name="target_companies" defaultValue={(iv.target_companies ?? []).join(", ")} /></label>
            <label>Roles they can mock for<input name="target_roles" defaultValue={(iv.target_roles ?? []).join(", ")} /></label>
            <label>Booking link<input name="scheduling_link" type="url" defaultValue={iv.scheduling_link ?? ""} /></label>
          </div>
          <label>What students should expect<textarea name="interview_approach" rows={3} maxLength={1200} defaultValue={iv.interview_approach ?? ""} /></label>
        </div>
      </fieldset>
      <div><button className="btn" type="submit">{iv.id ? "Save changes" : "Add interviewer"}</button></div>
    </form>
  );
}
