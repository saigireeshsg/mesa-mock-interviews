import Link from "next/link";
import { notFound } from "next/navigation";
import { MesaMark } from "@/components/brand";
import { Avatar } from "@/components/avatar";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { getSessionUser } from "@/lib/auth";
import { hideBusy } from "@/lib/google";
import { dayKey, fmtDay, fmtTime, todayIST } from "@/lib/time";
import { SlotPicker } from "./picker";
import { FORMATS } from "@/lib/taxonomy";
import { bookAsStudent, bookSlot, moveMock, startNow } from "./actions";
import { OrgList, OrgLogo, type Orgs } from "@/components/org-logo";

type Page = {
  id: string; full_name: string; photo_url: string | null; headline: string | null; designation: string | null;
  organisation: string | null; linkedin_url: string | null; bio: string | null; highlights: string[]; functions: string[];
  formats: string[]; target_companies: string[]; interview_approach: string | null; session_length_min: number;
  past_companies: string[]; education: string[]; orgs: Orgs;
  accepting: boolean; slots: { id: string; starts_at: string; ends_at: string }[];
};

export async function bookingTitle(slug: string) {
  const { data } = await (await createClient()).rpc("public_booking_page", { p_slug: slug });
  return { title: data ? `Book a mock with ${(data as Page).full_name} · Mock Interview Prep` : "Mock Interview Prep" };
}

export type BookSp = { slot?: string; booked?: string; error?: string; move?: string; done?: string };
type Moving = { id: string; scheduled_at: string; format: string };

/** The Calendly-style page. Public at /book/<slug>; students see it inside their portal, where it can also move a booked mock. */
export async function BookingView({ slug, sp, inPortal = false, moving }: { slug: string; sp: BookSp; inPortal?: boolean; moving?: Moving | null }) {
  const base = inPortal ? `/student/book/${slug}${moving ? `?move=${moving.id}` : ""}` : `/book/${slug}`;
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_booking_page", { p_slug: slug });
  if (!data) notFound();
  const p = data as Page;
  const { role } = await getSessionUser();
  const admin = role === "admin";
  const student = role === "student";

  // Hide times that clash with the interviewer's Google Calendar, when it is connected.
  let slots = p.slots;
  let instant = false;
  if (process.env.SUPABASE_SECRET_KEY) {
    const { data: iv } = await createServiceClient().from("interviewers").select("user_id, instant_ok").eq("id", p.id).single();
    instant = Boolean(iv?.instant_ok);
    if (slots.length) slots = await hideBusy(iv?.user_id ?? null, slots);
  }
  const picked = slots.find((s) => s.id === sp.slot);
  // For a student: their open mistakes, so the page can say what to ask this interviewer to push on.
  let pushOn: { theme: string; skill: string }[] = [];
  if (student) {
    const { data: cc } = await supabase.from("student_coach").select("data").maybeSingle();
    pushOn = (((cc?.data as { mistakes?: { theme: string; skill: string; status?: string }[] } | null)?.mistakes) ?? []).filter((m) => m.status !== "fixed").slice(0, 3);
  }
  const fmt = (k: string) => FORMATS.find(([v]) => v === k)?.[1] ?? k.replace(/_/g, " ");

  // The student's own details for the "check your details" step.
  type Me = { id: string; full_name: string; email: string; linkedin_url: string | null; career_profiles: { resume_path: string | null; target_roles: string[] } | { resume_path: string | null; target_roles: string[] }[] | null };
  let me: Me | null = null;
  if (student && (picked || sp.done)) {
    const { user } = await getSessionUser();
    const { data: m } = await supabase.from("students").select("id, full_name, email, linkedin_url, career_profiles(resume_path, target_roles)").eq("user_id", user!.id).maybeSingle();
    me = m as Me | null;
  }
  const career = me ? (Array.isArray(me.career_profiles) ? me.career_profiles[0] : me.career_profiles) : null;
  let done: { scheduled_at: string; duration_min: number; meeting_url: string | null; format: string; student_focus: string | null } | null = null;
  if (student && sp.done) {
    const { data: d } = await supabase.from("sessions").select("scheduled_at, duration_min, meeting_url, format, student_focus").eq("id", sp.done).maybeSingle();
    done = d;
  }

  let students: { id: string; full_name: string; roll_no: string }[] = [];
  if (admin && picked) {
    const { data: st } = await supabase.from("students").select("id, full_name, roll_no").order("full_name").limit(1000);
    students = st ?? [];
  }

  return (
    <div className={inPortal ? "" : "ob"}>
      {inPortal ? (
        <div className="crumb" style={{ marginBottom: 12 }}><Link href={moving ? "/student/mocks" : "/student/book"}>{moving ? "Mocks" : "Book"}</Link> · {p.full_name}</div>
      ) : (
        <header className="ob-top"><MesaMark size={26} /><span>Mesa School of Business</span><span className="muted ob-sub">· Mock Interview Prep</span>{admin && <Link href="/admin" className="btn ghost sm" style={{ marginLeft: "auto" }}>← Admin</Link>}</header>
      )}
      <main className={`bk${inPortal ? " in" : ""}`}>
        <aside className="panel bk-who">
          <Avatar name={p.full_name} src={p.photo_url} size="lg" />
          <h1>{p.full_name}</h1>
          <p className="muted org-current" style={{ margin: 0 }}>
            {p.organisation && <OrgLogo name={p.organisation} orgs={p.orgs ?? {}} size={20} />}
            {[p.designation, p.organisation].filter(Boolean).join(" at ")}
          </p>
          {p.headline && <p style={{ margin: "10px 0 0" }}>{p.headline}</p>}
          <div className="bk-meta"><span className="chip">{p.session_length_min} min</span><span className="chip">Google Meet</span>{instant && <span className="chip">Instant mocks</span>}</div>
          {p.interview_approach && <><h3>How {p.full_name.split(" ")[0]} interviews</h3><p className="bk-approach">{p.interview_approach}</p></>}
          {pushOn.length > 0 && (
            <div className="bk-push">
              <h3>Ask {p.full_name.split(" ")[0]} to push you on</h3>
              <ul>{pushOn.map((m) => <li key={m.theme}>{m.theme}</li>)}</ul>
              <span className="hint">Your open fixes. Paste one into &ldquo;what to push on&rdquo; when you book.</span>
            </div>
          )}
          {p.formats.length > 0 && <><h3>Formats</h3><div>{p.formats.map((f) => <span className="chip" key={f}>{fmt(f)}</span>)}</div></>}
          {p.target_companies.length > 0 && <><h3>Good fit for</h3><div>{p.target_companies.map((c) => <span className="tag fit" key={c}>{c}</span>)}</div></>}
          {(p.past_companies ?? []).length > 0 && <><h3>Previously</h3><OrgList names={p.past_companies} orgs={p.orgs ?? {}} /></>}
          {(p.education ?? []).length > 0 && <><h3>Education</h3><OrgList names={p.education} orgs={p.orgs ?? {}} /></>}
          {p.highlights.filter(Boolean).length > 0 && <><h3>Highlights</h3><ul className="bk-hl">{p.highlights.filter(Boolean).map((h) => <li key={h}>{h}</li>)}</ul></>}
          {p.linkedin_url && <a className="btn secondary sm" href={p.linkedin_url} target="_blank" rel="noreferrer" style={{ marginTop: 14 }}>LinkedIn</a>}
        </aside>

        <section className="panel bk-pick">
          {sp.booked && (
            <div className="alert ok">Booked. {sp.booked === "meet" ? "A calendar invite with the Google Meet link has gone to both of you." : "It shows on the interviewer's home page. Add the Meet link once Google Calendar is connected."}</div>
          )}
          {sp.error && <div className="alert err">{sp.error}</div>}
          {student && instant && !done && !picked && !moving && (
            <form action={startNow} className="instant">
              <input type="hidden" name="slug" value={slug} />
              <input type="hidden" name="interviewer" value={p.id} />
              <div><b>Start a 15-minute mock right now</b><div className="hint">{p.full_name.split(" ")[0]} takes instant mocks. You both get the Meet link at once, and the note-taker joins within a minute, so you get notes and AI analysis after the call.</div></div>
              <button className="btn live">Start now</button>
            </form>
          )}
          {done ? (
            <div className="bk-done">
              <ol className="bk-steps"><li className="d">Time</li><li className="d">Your details</li><li className="n">Done</li></ol>
              <div className="bk-tick">✓</div>
              <h2 style={{ margin: "8px 0 4px" }}>{Date.parse(done.scheduled_at) <= Date.now() ? "Your mock is starting now" : "You're booked"}</h2>
              {done.meeting_url && Date.parse(done.scheduled_at) <= Date.now() && Date.now() < Date.parse(done.scheduled_at) + done.duration_min * 60e3 && (
                <a className="btn live" href={done.meeting_url} target="_blank" rel="noreferrer" style={{ margin: "10px 0" }}>Join the Meet now</a>
              )}
              <p className="muted" style={{ margin: 0 }}>{fmt(done.format)} with {p.full_name} · {fmtDay(done.scheduled_at)}, {fmtTime(done.scheduled_at)} IST · {done.duration_min} min</p>
              <ul className="bk-sumlist">
                <li>{done.meeting_url ? <>Google Meet: <a href={done.meeting_url} target="_blank" rel="noreferrer">{done.meeting_url.replace("https://", "")}</a></> : "The Meet link will follow on the calendar invite."}</li>
                <li>Calendar invite emailed to you{me ? ` (${me.email})` : ""} and {p.full_name.split(" ")[0]}. It is blocked on both calendars.</li>
                <li>{career?.resume_path ? "Your resume is attached for them to prep." : "No resume attached. Add one in your profile before the call."}</li>
                <li>Mesa Notetaker joins on its own, so you get notes after the call.</li>
              </ul>
              <div className="row" style={{ marginTop: 16 }}><Link className="btn" href="/student/mocks">See my mocks</Link><Link className="btn ghost" href="/student">Home</Link></div>
            </div>
          ) : picked ? (
            <div className="bk-confirm2">
              <Link className="back" href={base} scroll={false}>← Pick another time</Link>
              <div className="bk-sum" style={{ marginTop: 14 }}>
                <b>{fmtDay(picked.starts_at)}, {fmtTime(picked.starts_at)} to {fmtTime(picked.ends_at)}</b>
                <span className="muted">{p.session_length_min} min mock with {p.full_name} on Google Meet · India time</span>
              </div>
              {admin ? (
                <form action={bookSlot} className="bk-form">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="slot" value={picked.id} />
                  <label>Student
                    <select name="student" required defaultValue="">
                      <option value="" disabled>Choose a student</option>
                      {students.map((s) => <option key={s.id} value={s.id}>{s.full_name} · {s.roll_no}</option>)}
                    </select>
                  </label>
                  <label>Format
                    <select name="format" required defaultValue={p.formats[0] ?? ""}>
                      {p.formats.map((f) => <option key={f} value={f}>{fmt(f)}</option>)}
                    </select>
                  </label>
                  <button className="btn" style={{ justifyContent: "center", height: 48 }}>Confirm booking</button>
                </form>
              ) : student && moving ? (
                <form action={moveMock} className="bk-form">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="slot" value={picked.id} />
                  <input type="hidden" name="session" value={moving.id} />
                  <p style={{ margin: 0 }}>Moving your {fmt(moving.format)} mock from <b>{fmtDay(moving.scheduled_at)}, {fmtTime(moving.scheduled_at)}</b>. Your focus and questions come with it, and the calendar invite updates for both of you.</p>
                  <button className="btn" style={{ justifyContent: "center", height: 48 }}>Move to this time</button>
                  <p className="hint" style={{ margin: 0 }}>Moving does not use another mock.</p>
                </form>
              ) : student ? (
                <form action={bookAsStudent} className="bk-form">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="slot" value={picked.id} />
                  <ol className="bk-steps"><li className="d">Time</li><li className="n">Your details</li><li>Done</li></ol>
                  <fieldset className="bk-me">
                    <legend>Check your details</legend>
                    <div className="row2">
                      <label><span>Name</span><input value={me?.full_name ?? ""} readOnly /></label>
                      <label><span>Email <span className="hint">(invite goes here)</span></span><input value={me?.email ?? ""} readOnly /></label>
                    </div>
                    <label><span>LinkedIn</span><input name="linkedin" type="url" defaultValue={me?.linkedin_url ?? ""} placeholder="https://linkedin.com/in/…" /></label>
                    <label><span>Resume <span className="hint">(attached to the invite)</span></span>
                      {career?.resume_path ? <span className="bk-file">✓ resume.pdf is attached <span className="hint">· upload a new PDF below to replace it</span></span> : <span className="bk-file warn">No resume yet. Add one so {p.full_name.split(" ")[0]} can prep.</span>}
                      <input name="resume" type="file" accept="application/pdf" className="file" />
                    </label>
                    {career?.target_roles?.length ? <p className="hint" style={{ margin: 0 }}>Aiming for {career.target_roles.join(", ")}. <Link href="/student/profile">Change</Link></p> : null}
                  </fieldset>
                  <label><span>Round</span>
                    <select name="format" required defaultValue={p.formats[0] ?? ""}>
                      {p.formats.map((f) => <option key={f} value={f}>{fmt(f)}</option>)}
                    </select>
                  </label>
                  <label><span>What should {p.full_name.split(" ")[0]} push you on?</span>
                    <input name="focus" maxLength={500} placeholder="e.g. structuring a product case, my 'why PM' story" />
                  </label>
                  <label><span>Questions for them <span className="hint">(optional)</span></span>
                    <textarea name="questions" rows={3} maxLength={1500} placeholder="Anything you want to ask about the role or how they hire" />
                  </label>
                  <button className="btn" style={{ justifyContent: "center", height: 48 }}>Confirm booking</button>
                  <p className="hint" style={{ margin: 0 }}>This blocks the time on both calendars and emails the invite with the Meet link to you and {p.full_name.split(" ")[0]}. It uses one of your mocks; cancel or move it at least 12 hours before so it does not count as a late cancel.</p>
                </form>
              ) : (
                <p className="muted" style={{ margin: 0 }}>Sign in as a student to book this time. <Link href={`/?role=student&next=/student/book/${slug}`}>Sign in</Link></p>
              )}
            </div>
          ) : (
            <>
              <h2 style={{ marginBottom: 18 }}>{moving ? `Pick a new time (now ${fmtDay(moving.scheduled_at)}, ${fmtTime(moving.scheduled_at)})` : "Select a date and time"}</h2>
              {!p.accepting ? (
                <div className="empty">{p.full_name.split(" ")[0]} is not taking bookings right now.</div>
              ) : slots.length === 0 ? (
                <div className="empty">No open times right now. Check back soon.</div>
              ) : (
                <SlotPicker base={base} today={todayIST()} slots={slots.map((s) => ({ id: s.id, day: dayKey(s.starts_at), time: fmtTime(s.starts_at) }))} />
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
