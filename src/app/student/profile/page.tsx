import { requireStudent } from "@/lib/auth";
import { saveProfile, openResume } from "./actions";

export const metadata = { title: "Profile · Mesa Mock Interviews" };

export default async function StudentProfile({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase, user } = await requireStudent();
  const { data: me } = await supabase.from("students").select("id, full_name, roll_no, email, linkedin_url").eq("user_id", user.id).single();
  const [{ data: cp }, { data: c }, { data: cal }] = await Promise.all([
    supabase.from("career_profiles").select("*").eq("student_id", me!.id).maybeSingle(),
    supabase.from("consents").select("*").eq("student_id", me!.id).maybeSingle(),
    supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string }>(),
  ]);
  return (
    <>
      <div className="head"><div><div className="crumb">{me?.roll_no} · {me?.email}</div><h1>Your profile</h1></div></div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}
      <section className="panel" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16 }}>
        <div>
          <h2 style={{ margin: 0 }}>Google Calendar</h2>
          <p className="hint" style={{ margin: "4px 0 0" }}>{cal ? `Connected as ${cal.google_email}. Mocks you book land on your calendar with a Meet link, and your interviewer gets the invite.` : "Connect it so every mock you book gets a Google Meet link and lands on your interviewer's calendar."}</p>
        </div>
        {cal ? <span className="badge active">Connected</span> : <a className="btn" href="/api/google/connect">Connect</a>}
      </section>
      <form action={saveProfile} className="gform">
        <section className="panel">
          <h2>What interviewers see</h2>
          <p className="hint">This goes to your interviewer with every booking, so they can tailor the mock.</p>
          <label>Roles you are aiming for<input name="roles" defaultValue={(cp?.target_roles ?? []).join(", ")} placeholder="Product Intern, Founder's Office" /><span className="hint">Separate with commas. This also decides who we suggest when you book.</span></label>
          <label>Sectors<input name="sectors" defaultValue={(cp?.target_sectors ?? []).join(", ")} placeholder="Fintech, Consumer" /></label>
          <div className="row2">
            <label>Last company<input name="last_company" defaultValue={cp?.last_company ?? ""} placeholder="None yet is fine" /></label>
            <label>Work experience (months)<input name="experience" type="number" min={0} defaultValue={cp?.work_experience_months ?? ""} /></label>
          </div>
          <label>LinkedIn<input name="linkedin" type="url" defaultValue={me?.linkedin_url ?? ""} placeholder="https://linkedin.com/in/…" /></label>
          <label>Resume (PDF, under 5 MB)
            <input name="resume" type="file" accept="application/pdf" className="file" />
            <span className="hint">{cp?.resume_path ? <>Uploaded. <button formAction={openResume} formNoValidate className="linkbtn">Open it</button>. Upload again to replace.</> : "Not uploaded yet. Interviewers prep much better with it."}</span>
          </label>
        </section>
        <section className="panel">
          <h2>Your permissions</h2>
          <p className="hint">You can change these any time. They apply to mocks from now on.</p>
          <label className="check"><input type="checkbox" name="recording_ok" defaultChecked={c?.recording_ok ?? true} /><span><b>Transcribe my mocks</b><br /><span className="hint">Mesa Notetaker joins your Meet and records the audio, so you both get notes after the call. On unless you turn it off.</span></span></label>
          <label className="check"><input type="checkbox" name="ai_analysis_ok" defaultChecked={c?.ai_analysis_ok ?? true} /><span><b>AI analysis of the transcript</b><br /><span className="hint">You get what improved, what to fix, and questions you could have asked. Your interviewer checks it first.</span></span></label>
          <label className="check"><input type="checkbox" name="share_feedback_ok" defaultChecked={c?.share_feedback_ok ?? false} /><span><b>Show past fixes to my next interviewer</b><br /><span className="hint">They see the top fixes from earlier mocks, not the full scorecards, so they can check if you improved.</span></span></label>
        </section>
        <div><button className="btn">Save</button></div>
      </form>
    </>
  );
}
