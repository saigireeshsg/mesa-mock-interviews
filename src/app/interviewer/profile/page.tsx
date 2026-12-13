import { requireInterviewer } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { ProfileForm } from "@/components/profile-form";
import { OrgList, OrgLogo, type Orgs } from "@/components/org-logo";
import { FORMATS, LEVELS, label } from "@/lib/taxonomy";
import { changePassword, updateProfile } from "../actions";

export const metadata = { title: "Profile · Mesa Mock Interviews" };

export default async function Profile({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; edit?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireInterviewer();
  const { data: iv } = await supabase.from("interviewers").select("*").eq("user_id", user.id).single();
  if (!iv) return null;
  const names = [iv.organisation, ...(iv.past_companies ?? []), ...(iv.education ?? [])].filter(Boolean) as string[];
  const { data: rows } = names.length ? await supabase.from("organizations").select("name, domain, logo_url").in("name", names) : { data: [] };
  const orgs: Orgs = Object.fromEntries((rows ?? []).map((o) => [o.name, { domain: o.domain, logo_url: o.logo_url }]));
  const editing = sp.edit === "1" || Boolean(sp.error);

  return (
    <>
      <div className="head">
        <div><div className="crumb">Profile</div><h1>How students see you</h1></div>
        <div className="row">
          <a className="btn secondary sm" href={`/book/${iv.booking_slug}`} target="_blank" rel="noreferrer">Open booking page</a>
          {editing ? <a className="btn sm" href="/interviewer/profile">Done</a> : <a className="btn sm" href="/interviewer/profile?edit=1">Edit profile</a>}
        </div>
      </div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      {!editing ? (
        <div className="pv">
          <section className="panel pv-hero">
            <Avatar name={iv.full_name} src={iv.photo_url} size="lg" />
            <div className="pv-id">
              <h2>{iv.full_name}</h2>
              <p className="org-current muted">{iv.organisation && <OrgLogo name={iv.organisation} orgs={orgs} size={20} />}{[iv.designation, iv.organisation].filter(Boolean).join(" at ") || "Add your role"}</p>
              {iv.headline && <p className="pv-headline">{iv.headline}</p>}
              <div className="pv-chips">
                <span className="chip">{iv.session_length_min} min</span>
                {iv.city && <span className="chip">{iv.city}</span>}
                {iv.years_experience != null && <span className="chip">{iv.years_experience} yrs experience</span>}
                {iv.linkedin_url && <a className="chip" href={iv.linkedin_url} target="_blank" rel="noreferrer">LinkedIn</a>}
              </div>
            </div>
          </section>

          <div className="pv-grid">
            <section className="panel">
              <h3 className="pv-h">What students can expect</h3>
              <p className="pv-p">{iv.interview_approach || <span className="hint">Not written yet. Tell students how your mock runs.</span>}</p>
              {(iv.highlights ?? []).filter(Boolean).length > 0 && <>
                <h3 className="pv-h">Highlights</h3>
                <ul className="pv-hl">{(iv.highlights as string[]).filter(Boolean).map((h) => <li key={h}>{h}</li>)}</ul>
              </>}
              {iv.bio && <><h3 className="pv-h">About</h3><p className="pv-p">{iv.bio}</p></>}
            </section>
            <aside className="panel">
              <h3 className="pv-h">Interviews</h3>
              <div>{(iv.formats as string[]).map((f) => <span key={f} className="chip">{label(FORMATS, f)}</span>)}</div>
              <div>{(iv.functions as string[]).map((f) => <span key={f} className="tag">{f}</span>)}</div>
              <div>{(iv.levels as string[]).map((f) => <span key={f} className="tag line">{label(LEVELS, f)}</span>)}</div>
              {(iv.target_companies ?? []).length > 0 && <><h3 className="pv-h">Good fit for</h3><div>{(iv.target_companies as string[]).map((c) => <span key={c} className="tag fit">{c}</span>)}</div></>}
              {(iv.past_companies ?? []).length > 0 && <><h3 className="pv-h">Previously</h3><OrgList names={iv.past_companies} orgs={orgs} /></>}
              {(iv.education ?? []).length > 0 && <><h3 className="pv-h">Education</h3><OrgList names={iv.education} orgs={orgs} /></>}
            </aside>
          </div>
        </div>
      ) : (
        <>
          <ProfileForm mode="self" layout="all" action={updateProfile} hidden={{}} data={iv}
            draftKey={`iv-profile-${user.id}`} submitLabel="Save profile" alreadySubmitted hideAvailability />
          <form action={changePassword} className="panel" style={{ marginTop: 16 }}>
            <h2>Password</h2>
            <div className="row" style={{ alignItems: "flex-end" }}>
              <label style={{ flex: "1 1 260px" }}>New password<input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="At least 8 characters" /></label>
              <button className="btn secondary">Change password</button>
            </div>
          </form>
        </>
      )}
    </>
  );
}
