import { MesaMark } from "@/components/brand";
import { Avatar } from "@/components/avatar";
import { createClient } from "@/lib/supabase/server";
import { FORMATS, FUNCTIONS, LEVELS } from "@/lib/taxonomy";
import { DAYS, PARTS } from "@/lib/availability";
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
  submitted_at: string | null;
};

const TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles"];

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="ob">
      <header className="ob-top"><MesaMark size={26} /><span>Mesa School of Business</span><span className="muted">· Mock Interviews</span></header>
      <main className="ob-main">{children}</main>
    </div>
  );
}

function Section({ n, title, hint, children }: { n: number; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="panel ob-sec">
      <div className="ob-h"><span className="ob-n">{n}</span><div><h2>{title}</h2>{hint && <p className="hint">{hint}</p>}</div></div>
      {children}
    </section>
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
        </div>
      </Shell>
    );
  }

  const has = (a: string[], v: string) => a.includes(v);
  const hl = [...p.highlights, "", "", ""].slice(0, 3);

  return (
    <Shell>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, letterSpacing: "-0.02em" }}>Set up your interviewer profile</h1>
        <p className="muted" style={{ margin: 0 }}>
          Takes about 5 minutes. Students see your photo, role, highlights and what you interview for. Contact details stay with the placement team.
        </p>
      </div>
      {sp.error && <div className="alert err">{sp.error}</div>}

      <form action={submitOnboarding} className="ob-form">
        <input type="hidden" name="token" value={token} />

        <Section n={1} title="About you">
          <div className="ob-photo">
            <Avatar name={p.full_name} src={p.photo_url} size="lg" />
            <label>Profile photo<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
              <span className="hint">Square headshot, JPG or PNG, under 2 MB. Your LinkedIn photo works well.</span></label>
          </div>
          <div className="g2">
            <label>Full name *<input name="full_name" required defaultValue={p.full_name} /></label>
            <label>Email<input value={p.email} disabled /></label>
            <label>Phone / WhatsApp *<input name="phone" required defaultValue={p.phone ?? ""} placeholder="+91 98xxx xxxxx" /></label>
            <label>LinkedIn profile *<input name="linkedin_url" type="url" required defaultValue={p.linkedin_url ?? ""} placeholder="https://www.linkedin.com/in/…" /></label>
            <label>City<input name="city" defaultValue={p.city ?? ""} placeholder="Bengaluru" /></label>
            <label>Time zone
              <select name="timezone" defaultValue={p.timezone}>{TIMEZONES.map((t) => <option key={t}>{t}</option>)}</select>
            </label>
          </div>
        </Section>

        <Section n={2} title="Experience" hint="This is what students read before booking you.">
          <div className="g2">
            <label>Current role *<input name="designation" required defaultValue={p.designation ?? ""} placeholder="Product Lead" /></label>
            <label>Company *<input name="organisation" required defaultValue={p.organisation ?? ""} placeholder="Razorpay" /></label>
            <label>Years of experience<input name="years_experience" type="number" min={0} max={60} defaultValue={p.years_experience ?? ""} /></label>
            <label>Previous companies<input name="past_companies" defaultValue={p.past_companies.join(", ")} placeholder="Flipkart, McKinsey" /><span className="hint">Comma separated</span></label>
          </div>
          <label>One-line headline<input name="headline" maxLength={120} defaultValue={p.headline ?? ""} placeholder="Product lead, ex-Flipkart. Hired 40+ APMs." /></label>
          <label>Short bio<textarea name="bio" rows={3} maxLength={1200} defaultValue={p.bio ?? ""} placeholder="A few lines about your career and what you enjoy helping with." /></label>
          <fieldset><legend>Key highlights (up to 3)</legend>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {hl.map((h, i) => <input key={i} name="highlights" defaultValue={h} maxLength={140}
                placeholder={["Built the payments product from 0 to 10M users", "Interviewed 300+ candidates for PM roles", "Angel investor in 12 startups"][i]} />)}
            </div>
          </fieldset>
        </Section>

        <Section n={3} title="What you interview for" hint="We use this to match you with the right students and companies.">
          <fieldset><legend>Functions *</legend><div className="checks">
            {FUNCTIONS.map((f) => <label key={f}><input type="checkbox" name="functions" value={f} defaultChecked={has(p.functions, f)} />{f}</label>)}
          </div></fieldset>
          <fieldset><legend>Interview formats *</legend><div className="checks">
            {FORMATS.map(([v, l]) => <label key={v}><input type="checkbox" name="formats" value={v} defaultChecked={has(p.formats, v)} />{l}</label>)}
          </div></fieldset>
          <fieldset><legend>Students you can assess</legend><div className="checks">
            {LEVELS.map(([v, l]) => <label key={v}><input type="checkbox" name="levels" value={v} defaultChecked={has(p.levels, v)} />{l}</label>)}
          </div></fieldset>
          <div className="g2">
            <label>Companies you can mock for<input name="target_companies" defaultValue={p.target_companies.join(", ")} placeholder="Swiggy, Zepto, CRED" /><span className="hint">Where you know the hiring bar</span></label>
            <label>Roles you can mock for<input name="target_roles" defaultValue={p.target_roles.join(", ")} placeholder="APM, Founder's Office, BizOps" /></label>
            <label>Sectors<input name="sectors" defaultValue={p.sectors.join(", ")} placeholder="Fintech, SaaS, D2C" /></label>
            <label>Languages<input name="languages" defaultValue={p.languages.join(", ") || "English"} placeholder="English, Hindi" /></label>
          </div>
          <label>What should students expect from you?
            <textarea name="interview_approach" rows={3} maxLength={1200} defaultValue={p.interview_approach ?? ""}
              placeholder="e.g. A 30-minute product case, then 10 minutes of direct feedback. Come with one product you use every day." />
          </label>
        </Section>

        <Section n={4} title="Availability" hint="Pick the times that usually work. We confirm every mock with a calendar invite and Meet link, so it blocks your calendar automatically.">
          <table className="week">
            <thead><tr><th /> {DAYS.map(([d, l]) => <th key={d}>{l}</th>)}</tr></thead>
            <tbody>
              {PARTS.map(([part, l, hrs]) => (
                <tr key={part}>
                  <th style={{ textAlign: "left", paddingRight: 8 }}>{l}<div className="hint">{hrs}</div></th>
                  {DAYS.map(([d]) => (
                    <td key={d}><label><input type="checkbox" name="weekly_availability" value={`${d}:${part}`}
                      defaultChecked={has(p.weekly_availability, `${d}:${part}`)} />{l.slice(0, 3)}</label></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="g3">
            <label>Mocks per month<input name="max_sessions_per_month" type="number" min={0} max={30} defaultValue={p.max_sessions_per_month} /></label>
            <label>Session length
              <select name="session_length_min" defaultValue={String(p.session_length_min)}>
                {[30, 45, 60].map((m) => <option key={m} value={m}>{m} minutes</option>)}
              </select>
            </label>
            <label>Minimum notice
              <select name="min_notice_hours" defaultValue={String(p.min_notice_hours)}>
                {[[12, "12 hours"], [24, "1 day"], [48, "2 days"], [72, "3 days"], [168, "1 week"]].map(([h, l]) => <option key={h} value={h}>{l}</option>)}
              </select>
            </label>
            <label>Away from<input type="date" name="away_from" defaultValue={p.away_from ?? ""} /></label>
            <label>Away until<input type="date" name="away_until" defaultValue={p.away_until ?? ""} /></label>
            <fieldset><legend>Mode</legend><div className="checks">
              {[["online", "Online"], ["campus", "On campus"]].map(([m, l]) => <label key={m}><input type="checkbox" name="modes" value={m} defaultChecked={has(p.modes, m)} />{l}</label>)}
            </div></fieldset>
          </div>
          <label>Booking link (optional)<input name="scheduling_link" type="url" defaultValue={p.scheduling_link ?? ""} placeholder="https://calendly.com/you/mock or a Google Calendar booking page" />
            <span className="hint">If you already use Calendly or Google booking pages, add it and we will book through it.</span></label>
        </Section>

        <section className="panel ob-sec">
          <label className="consent"><input type="checkbox" name="consent" required defaultChecked={!!p.submitted_at} />
            <span>I agree that Mesa can show my name, photo, role and highlights to its students, and store the feedback I give in mock interviews.</span></label>
          <button className="btn lg" type="submit">{p.submitted_at ? "Save changes" : "Submit profile"}</button>
        </section>
      </form>
    </Shell>
  );
}
