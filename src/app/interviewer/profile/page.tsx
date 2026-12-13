import { requireInterviewer } from "@/lib/auth";
import { ProfileForm } from "@/components/profile-form";
import { changePassword, updateProfile } from "../actions";

export const metadata = { title: "Profile · Mesa Mock Interviews" };

export default async function Profile({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireInterviewer();
  const { data } = await supabase.from("interviewers").select("*").eq("user_id", user.id).single();
  return (
    <>
      <div className="head"><div><div className="crumb">Profile</div><h1>Your profile</h1></div></div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}
      <ProfileForm mode="self" layout="all" action={updateProfile} hidden={{}} data={data ?? undefined}
        draftKey={`iv-profile-${user.id}`} submitLabel="Save profile" alreadySubmitted hideAvailability />

      <form action={changePassword} className="panel" style={{ marginTop: 16 }}>
        <h2>Password</h2>
        <div className="row" style={{ alignItems: "flex-end" }}>
          <label style={{ flex: "1 1 260px" }}>New password<input name="password" type="password" minLength={8} required autoComplete="new-password" placeholder="At least 8 characters" /></label>
          <button className="btn secondary">Change password</button>
        </div>
      </form>
    </>
  );
}
