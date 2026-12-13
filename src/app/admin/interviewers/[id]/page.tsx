import Link from "next/link";
import { notFound } from "next/navigation";
import { randomBytes } from "node:crypto";
import { requireAdmin } from "@/lib/auth";
import { env } from "@/lib/env";
import { Avatar } from "@/components/avatar";
import { Tabs } from "@/components/tabs";
import { CopyField } from "@/components/copy-field";
import { DAYS, PARTS } from "@/lib/availability";
import { FORMATS, KINDS, LEVELS, STATUSES, label } from "@/lib/taxonomy";
import { ClearDraft, ProfileForm } from "@/components/profile-form";
import { OrgList, type Orgs } from "@/components/org-logo";
import { addSlot, saveInterviewer, sendOnboardingLink, setLoginPassword, setStatus, withdrawSlot } from "../actions";

const fmt = (d: string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const day = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const CRITERIA = ["communication", "structure", "role_knowledge", "problem_solving", "self_presentation"] as const;
const TABS = ["overview", "activity", "availability", "settings"] as const;

type Fb = { verdict: string; submitted_at: string } & Record<(typeof CRITERIA)[number], number>;
type Sess = {
  id: string; scheduled_at: string; duration_min: number; format: string; status: string;
  students: { full_name: string; roll_no: string } | null; feedback: Fb | null; student_ratings: { interviewer_rating: number } | null;
};

export default async function InterviewerDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string; tab?: string; link?: string }>;
}) {
  const { supabase } = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "overview";

  const [{ data: iv }, { data: programs }, { data: links }, { data: slots }, { data: sessData }, { data: obLink }] = await Promise.all([
    supabase.from("interviewers").select("*").eq("id", id).maybeSingle(),
    supabase.from("programs").select("id, code, name").order("code"),
    supabase.from("interviewer_programs").select("program_id").eq("interviewer_id", id),
    supabase.from("availability_slots").select("id, starts_at, ends_at, mode, status").eq("interviewer_id", id)
      .gte("ends_at", new Date().toISOString()).neq("status", "withdrawn").order("starts_at").limit(30),
    supabase.from("sessions")
      .select("id, scheduled_at, duration_min, format, status, students(full_name, roll_no), feedback(*), student_ratings(interviewer_rating)")
      .eq("interviewer_id", id).order("scheduled_at", { ascending: false }).limit(200),
    supabase.from("interviewer_onboarding_links").select("created_at, expires_at, submitted_at").eq("interviewer_id", id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!iv) notFound();
  const orgNames = [iv.organisation, ...(iv.past_companies ?? []), ...(iv.education ?? [])].filter(Boolean) as string[];
  const { data: orgRows } = orgNames.length
    ? await supabase.from("organizations").select("name, domain, logo_url").in("name", orgNames)
    : { data: [] };
  const orgs: Orgs = Object.fromEntries((orgRows ?? []).map((o) => [o.name, { domain: o.domain, logo_url: o.logo_url }]));

  const sessions = (sessData ?? []) as unknown as Sess[];
  const done = sessions.filter((s) => s.status === "completed");
  const upcoming = sessions.filter((s) => s.status === "scheduled" && new Date(s.scheduled_at) > new Date());
  const ivNoShows = sessions.filter((s) => s.status === "no_show_interviewer").length;
  const withFb = done.filter((s) => s.feedback);
  const onTime = withFb.filter((s) => new Date(s.feedback!.submitted_at).getTime() - new Date(s.scheduled_at).getTime() <= (s.duration_min + 24 * 60) * 60_000).length;
  const ratings = sessions.map((s) => s.student_ratings?.interviewer_rating).filter((x): x is number => typeof x === "number");
  const avgRating = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : "–";
  const verdicts = { ready: 0, almost: 0, not_ready: 0 } as Record<string, number>;
  withFb.forEach((s) => { verdicts[s.feedback!.verdict] = (verdicts[s.feedback!.verdict] ?? 0) + 1; });
  const avgGiven = CRITERIA.map((c) => [c, withFb.length ? withFb.reduce((a, s) => a + s.feedback![c], 0) / withFb.length : 0] as const);
  const suggestion = `Mesa-${randomBytes(6).toString("base64url")}`;
  const linkUrl = sp.link ? `${env.siteUrl()}/onboard/${sp.link}` : null;
  const week = new Set<string>(iv.weekly_availability ?? []);
  const linkState = !obLink ? "Not sent" : obLink.submitted_at ? `Submitted ${day(obLink.submitted_at)}`
    : new Date(obLink.expires_at) < new Date() ? "Expired" : `Sent ${day(obLink.created_at)}, not filled yet`;

  return (
    <>
      <Link className="crumb" href="/admin/interviewers">← Interviewers</Link>
      <div className="ph" style={{ marginTop: 10 }}>
        <Avatar name={iv.full_name} src={iv.photo_url} size="lg" />
        <div className="who">
          <div className="row"><h1>{iv.full_name}</h1><span className={`badge ${iv.status}`}>{label(STATUSES, iv.status)}</span></div>
          <div className="line">{[iv.designation, iv.organisation].filter(Boolean).join(" at ") || label(KINDS, iv.kind)}</div>
          {iv.headline && <div className="line" style={{ color: "var(--muted)" }}>{iv.headline}</div>}
          <div className="meta">
            {[iv.years_experience != null ? `${iv.years_experience} yrs experience` : null, iv.city, iv.is_internal ? "Internal" : "External", label(KINDS, iv.kind)]
              .filter(Boolean).join(" · ")}
          </div>
        </div>
        <div className="acts">
          {iv.linkedin_url && <a className="btn secondary" href={iv.linkedin_url} target="_blank" rel="noreferrer">LinkedIn</a>}
          {iv.booking_slug && <a className="btn secondary" href={`/book/${iv.booking_slug}`} target="_blank" rel="noreferrer">Booking page</a>}
          {!iv.onboarded_at && <form action={sendOnboardingLink}><input type="hidden" name="id" value={id} /><button className="btn">Get onboarding link</button></form>}
        </div>
      </div>

      <div className="kpis" style={{ marginTop: 16 }}>
        {([
          ["Mocks done", done.length],
          ["Upcoming", upcoming.length],
          ["Student rating", avgRating, `${ratings.length} ratings`],
          ["Feedback on time", withFb.length ? `${Math.round((onTime / withFb.length) * 100)}%` : "–"],
          ["No-shows", ivNoShows],
        ] as [string, string | number, string?][]).map(([l, v, s]) => (
          <div className="kpi" key={l}><div className="v">{v}</div><div className="l">{l}{s ? ` · ${s}` : ""}</div></div>
        ))}
      </div>

      <Tabs base={`/admin/interviewers/${id}`} current={tab}
        items={[["overview", "Overview"], ["activity", "Activity", sessions.length], ["availability", "Availability", (slots ?? []).filter((s) => s.status === "open").length], ["settings", "Settings"]]} />

      {sp.ok && <div className="alert ok">{sp.ok}<ClearDraft keys={["iv-new", `iv-${id}`]} /></div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      {tab === "overview" && (
        <div className="two">
          <div>
            <div className="panel">
              <h2>About</h2>
              {iv.bio ? <p style={{ marginTop: 0, whiteSpace: "pre-line" }}>{iv.bio}</p> : <p className="muted" style={{ marginTop: 0 }}>No bio yet.</p>}
              {(iv.highlights ?? []).length > 0 && (<><h3 style={{ marginTop: 16 }}>Highlights</h3>
                <ul className="hl">{(iv.highlights as string[]).map((h) => <li key={h}>{h}</li>)}</ul></>)}
            </div>
            <div className="panel">
              <h2>What students can expect</h2>
              {iv.interview_approach ? <p style={{ margin: 0, whiteSpace: "pre-line" }}>{iv.interview_approach}</p> : <p className="muted" style={{ margin: 0 }}>Not added yet.</p>}
            </div>
          </div>
          <div>
            <div className="panel">
              <h2>Good fit for</h2>
              <h3 className="muted" style={{ fontWeight: 500 }}>Companies</h3>
              <div>{(iv.target_companies ?? []).map((c: string) => <span key={c} className="tag fit">{c}</span>)}{!(iv.target_companies ?? []).length && <span className="hint">–</span>}</div>
              <h3 className="muted" style={{ fontWeight: 500, marginTop: 10 }}>Roles</h3>
              <div>{(iv.target_roles ?? []).map((c: string) => <span key={c} className="tag">{c}</span>)}{!(iv.target_roles ?? []).length && <span className="hint">–</span>}</div>
              <h3 className="muted" style={{ fontWeight: 500, marginTop: 10 }}>Functions and formats</h3>
              <div>
                {(iv.functions as string[]).map((f) => <span key={f} className="tag">{f}</span>)}
                {(iv.formats as string[]).map((f) => <span key={f} className="tag line">{label(FORMATS, f)}</span>)}
              </div>
              <h3 className="muted" style={{ fontWeight: 500, marginTop: 10 }}>Students</h3>
              <div>{(iv.levels as string[]).map((f) => <span key={f} className="tag line">{label(LEVELS, f)}</span>)}{!(iv.levels ?? []).length && <span className="hint">–</span>}</div>
            </div>
            <div className="panel">
              <h2>Background</h2>
              <OrgList names={[iv.organisation, ...(iv.past_companies ?? [])]} orgs={orgs} sub={(n) => (n === iv.organisation ? "Current" : undefined)} />
              {(iv.education ?? []).length > 0 && <><h3 className="muted" style={{ fontWeight: 500, marginTop: 14 }}>Education</h3><OrgList names={iv.education} orgs={orgs} /></>}
              <div style={{ height: 10 }} />
              <div className="hint">{[(iv.sectors ?? []).join(", "), (iv.languages ?? []).join(", ")].filter(Boolean).join(" · ") || "No sectors or languages added."}</div>
            </div>
          </div>
        </div>
      )}

      {tab === "activity" && (
        <>
          <div className="panel" style={{ padding: 0 }}>
            <div style={{ padding: "16px 20px 4px" }}><h2>Mock interviews</h2></div>
            <table>
              <thead><tr><th>When (IST)</th><th>Student</th><th>Format</th><th>Status</th><th>Verdict</th></tr></thead>
              <tbody>
                {sessions.slice(0, 50).map((s) => (
                  <tr key={s.id}>
                    <td>{fmt(s.scheduled_at)}</td>
                    <td>{s.students?.full_name}<div className="hint">{s.students?.roll_no}</div></td>
                    <td>{label(FORMATS, s.format)}</td>
                    <td><span className={`badge ${s.status}`}>{s.status.replaceAll("_", " ")}</span></td>
                    <td>{s.feedback ? <span className={`badge ${s.feedback.verdict}`}>{s.feedback.verdict.replace("_", " ")}</span>
                      : s.status === "completed" ? <span className="muted">Feedback missing</span> : "–"}</td>
                  </tr>
                ))}
                {!sessions.length && <tr><td colSpan={5} className="empty">No mock interviews yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="panel">
            <h2>How they score</h2>
            {withFb.length ? (
              <div className="two" style={{ gap: 24 }}>
                <div>
                  {avgGiven.map(([c, v]) => (
                    <div key={c} style={{ marginBottom: 10 }}>
                      <div className="row" style={{ justifyContent: "space-between", fontSize: 13 }}><span>{c.replace("_", " ")}</span><span>{v.toFixed(1)} / 4</span></div>
                      <div className="bar"><span style={{ width: `${(v / 4) * 100}%` }} /></div>
                    </div>
                  ))}
                </div>
                <div>
                  {(["ready", "almost", "not_ready"] as const).map((k) => (
                    <div key={k} className="row" style={{ justifyContent: "space-between", padding: "4px 0" }}>
                      <span className={`badge ${k}`}>{k.replace("_", " ")}</span><span>{verdicts[k]}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : <div className="muted">Shows up after their first feedback.</div>}
          </div>
        </>
      )}

      {tab === "availability" && (
        <div className="two">
          <div className="panel">
            <h2>Usual weekly times</h2>
            <table className="week">
              <thead><tr><th />{DAYS.map(([d, l]) => <th key={d}>{l}</th>)}</tr></thead>
              <tbody>
                {PARTS.map(([part, l, hrs]) => (
                  <tr key={part}>
                    <th style={{ textAlign: "left", paddingRight: 8 }}>{l}<div className="hint">{hrs}</div></th>
                    {DAYS.map(([d]) => <td key={d}><span className={week.has(`${d}:${part}`) ? "on" : ""}>{week.has(`${d}:${part}`) ? "Free" : ""}</span></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="hint" style={{ marginTop: 12 }}>
              {iv.session_length_min} min sessions · {iv.min_notice_hours}h notice · up to {iv.max_sessions_per_month} a month
              {iv.away_from && ` · Away ${day(iv.away_from)} – ${iv.away_until ? day(iv.away_until) : "?"}`}
            </div>
            {iv.scheduling_link && <p style={{ marginBottom: 0 }}><a href={iv.scheduling_link} target="_blank" rel="noreferrer">Their booking link ↗</a></p>}
          </div>
          <div className="panel">
            <h2>Open slots <span className="muted" style={{ fontWeight: 400 }}>(IST)</span></h2>
            <form action={addSlot} className="row" style={{ marginBottom: 12 }}>
              <input type="hidden" name="id" value={id} />
              <input type="date" name="date" required style={{ width: 150 }} />
              <input type="time" name="time" required style={{ width: 110 }} />
              <select name="duration" defaultValue={String(iv.session_length_min ?? 45)} style={{ width: 90 }}>
                <option value="30">30m</option><option value="45">45m</option><option value="60">60m</option></select>
              <select name="mode" defaultValue="online" style={{ width: 105 }}><option value="online">Online</option><option value="campus">Campus</option></select>
              <button className="btn">Add slot</button>
            </form>
            {(slots ?? []).map((s) => (
              <div key={s.id} className="row" style={{ justifyContent: "space-between", borderTop: "1px solid var(--line)", padding: "8px 0" }}>
                <span>{fmt(s.starts_at)} · {s.mode} <span className={`badge ${s.status === "open" ? "active" : "scheduled"}`}>{s.status}</span></span>
                {s.status === "open" && (
                  <form action={withdrawSlot}><input type="hidden" name="id" value={id} /><input type="hidden" name="slot_id" value={s.id} /><button className="btn secondary sm">Withdraw</button></form>
                )}
              </div>
            ))}
            {!slots?.length && <div className="muted">No upcoming slots.</div>}
          </div>
        </div>
      )}

      {tab === "settings" && (
        <>
          <div className="two">
            <div className="panel">
              <h2>Onboarding link</h2>
              <p className="muted" style={{ marginTop: 0 }}>Status: {linkState}. Links last 14 days. A new link turns off the old one.</p>
              {linkUrl ? (
                <>
                  <CopyField value={linkUrl} />
                  <p className="hint">Send this to {iv.email} by email or WhatsApp. It opens a form with their name and email already filled in.</p>
                </>
              ) : (
                <form action={sendOnboardingLink}><input type="hidden" name="id" value={id} />
                  <button className="btn secondary">{obLink ? "Create a new link" : "Create link"}</button></form>
              )}
            </div>
            <div className="panel">
              <h2>Status</h2>
              <form action={setStatus} className="row">
                <input type="hidden" name="id" value={id} />
                <select name="status" defaultValue={iv.status} style={{ flex: 1 }}>
                  {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <button className="btn">Update</button>
              </form>
              <p className="hint" style={{ marginBottom: 0 }}>Only Active interviewers can be booked.</p>
            </div>
          </div>

          <div className="panel">
            <h2>Login</h2>
            <form action={setLoginPassword} className="row" style={{ alignItems: "end" }}>
              <input type="hidden" name="id" value={id} />
              <label style={{ flex: 1, minWidth: 240 }}>{iv.user_id ? "New password" : "Temporary password"}
                <input name="password" required minLength={10} defaultValue={suggestion} autoComplete="new-password" /></label>
              <button className="btn secondary">{iv.user_id ? "Reset password" : "Create login"}</button>
            </form>
            <p className="hint" style={{ marginBottom: 0 }}>{iv.user_id ? `${iv.email} can sign in.` : "They don't have a login yet. Share the password privately."}</p>
          </div>

          <details className="section">
            <summary>Edit full profile</summary>
            <div><ProfileForm mode="admin" layout="all" action={saveInterviewer} hidden={{ id }} data={iv} programs={programs ?? []}
              selectedPrograms={(links ?? []).map((l) => l.program_id)} draftKey={`iv-${id}`} submitLabel="Save changes" /></div>
          </details>
        </>
      )}
    </>
  );
}
