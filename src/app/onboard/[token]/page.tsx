import { MesaMark } from "@/components/brand";
import { Avatar } from "@/components/avatar";
import { createClient } from "@/lib/supabase/server";
import { ClearDraft, ProfileForm } from "@/components/profile-form";
import { submitOnboarding } from "./actions";

export const metadata = { title: "Interviewer profile · Mesa Mock Interviews" };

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
      <header className="ob-top"><MesaMark size={26} /><span>Mesa School of Business</span><span className="muted ob-sub">· Mock Interviews</span></header>
      <main className="ob-main">{children}</main>
    </div>
  );
}


export default async function Onboard({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<{ error?: string; done?: string }>;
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
