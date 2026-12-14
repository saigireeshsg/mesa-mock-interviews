import { MesaMark } from "@/components/brand";
import { Avatar } from "@/components/avatar";
import { createClient } from "@/lib/supabase/server";
import { ClearDraft, ProfileForm } from "@/components/profile-form";
import { activate, submitOnboarding } from "./actions";
import { GoogleIcon, OrLine } from "@/components/google-button";
import { PasswordPair } from "@/components/password-pair";

export const metadata = { title: "Interviewer profile · Mock Interview Prep" };

type P = {
  full_name: string; email: string; phone: string | null; linkedin_url: string | null; photo_url: string | null;
  city: string | null; timezone: string; organisation: string | null; designation: string | null;
  years_experience: number | null; headline: string | null; bio: string | null; past_companies: string[];
  functions: string[]; formats: string[]; levels: string[]; sectors: string[]; target_companies: string[];
  target_roles: string[]; highlights: string[]; interview_approach: string | null; languages: string[];
  modes: string[]; max_sessions_per_month: number; scheduling_link: string | null; weekly_availability: string[];
  session_length_min: number; min_notice_hours: number; away_from: string | null; away_until: string | null;
  submitted_at: string | null; has_login: boolean;
};


function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="ob">
      <header className="ob-top"><MesaMark size={26} /><span>Mesa School of Business</span><span className="muted ob-sub">· Mock Interview Prep</span></header>
      <main className="ob-main">{children}</main>
    </div>
  );
}


export default async function Onboard({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; done?: string; edit?: string }>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.rpc("onboarding_profile", { p_token: token });
  const p = data as P | null;

  if (!p) {
    return (
      <Shell>
        <div className="panel" style={{ textAlign: "center", padding: 40 }}>
          <h1>This link has expired</h1>
          <p className="muted">Ask the Mesa placement team to send you a new one.</p>
        </div>
      </Shell>
    );
  }

  if (sp.done) {
    return (
      <Shell>
        <div className="panel" style={{ textAlign: "center", padding: 40 }}>
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}><Avatar name={p.full_name} src={p.photo_url} size="lg" /></div>
          <h1>Thanks, {p.full_name.split(" ")[0]}. Your profile is in.</h1>
          <p className="muted">The placement team will review it and reach out before your first mock. You can reopen this link to make changes until it expires.</p>
          {p.has_login && <p style={{ marginTop: 16 }}><a className="btn" href="/?role=interviewer">Sign in to your portal</a></p>}
          <ClearDraft keys={[`onboard-${token}`]} />
        </div>
      </Shell>
    );
  }

  // The placement team usually fills the profile. Then the person only confirms it and picks how to sign in.
  const ready = Boolean(p.phone && p.organisation && p.designation && p.linkedin_url);
  if (ready && !sp.edit) {
    const first = p.full_name.split(" ")[0];
    return (
      <Shell>
        <div className="act">
          <h1>Welcome, {first}</h1>
          <p className="muted" style={{ margin: 0 }}>The placement team set up your profile. Check it, then {p.has_login ? "continue" : "pick how you'll sign in"}. That&apos;s it.</p>
          {sp.error && <div className="alert err" style={{ marginTop: 16, marginBottom: 0 }}>{sp.error}</div>}

          <div className="act-card">
            <Avatar name={p.full_name} src={p.photo_url} size="lg" />
            <div style={{ minWidth: 0 }}>
              <div className="act-name">{p.full_name}</div>
              <div className="muted">{p.designation} at {p.organisation}{p.years_experience ? ` · ${p.years_experience} yrs` : ""}</div>
              {p.headline && <p className="act-head">{p.headline}</p>}
              {p.highlights.length > 0 && <div className="act-tags">{p.highlights.slice(0, 4).map((h) => <span key={h} className="chip">{h}</span>)}</div>}
            </div>
            <a className="btn secondary sm act-edit" href={`/onboard/${token}?edit=1`}>Edit</a>
          </div>

          <form action={activate} className="act-form">
            <input type="hidden" name="token" value={token} />
            <label className="consent"><input type="checkbox" name="consent" required defaultChecked={!!p.submitted_at} />
              <span>Mesa can show my name, photo, role and highlights to its students, and keep the feedback I give.</span></label>
            {p.has_login ? (
              <button className="btn" type="submit" name="how" value="signin" style={{ justifyContent: "center" }}>Looks good, take me to sign in</button>
            ) : (
              <>
                <button className="btn secondary gbtn" type="submit" name="how" value="google" formNoValidate>
                  <GoogleIcon /> Continue with Google
                </button>
                <p className="hint" style={{ margin: "-4px 0 0", textAlign: "center" }}>Signs you in and syncs your Google Calendar, so busy times never get booked.</p>
                <OrLine />
                <PasswordPair required={false} />
                <button className="btn" type="submit" name="how" value="password" style={{ justifyContent: "center" }}>Create password and sign in</button>
              </>
            )}
          </form>
        </div>
      </Shell>
    );
  }


  return (
    <Shell>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>Set up your interviewer profile</h1>
        <p className="muted" style={{ margin: 0 }}>
          Hi {p.full_name.split(" ")[0]}, this takes about 5 minutes. Your answers save on this device as you go, so you can come back to finish.
        </p>
      </div>
      {sp.error && <div className="alert err">{sp.error}</div>}

      <ProfileForm mode="self" action={submitOnboarding} hidden={{ token }} data={p} draftKey={`onboard-${token}`}
        submitLabel={p.submitted_at ? "Save changes" : "Submit profile"} alreadySubmitted={!!p.submitted_at} offerPassword={!p.has_login} />
    </Shell>
  );
}
