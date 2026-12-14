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
import { bookAsStudent, bookSlot } from "./actions";
import { OrgList, OrgLogo, type Orgs } from "@/components/org-logo";

type Page = {
  id: string; full_name: string; photo_url: string | null; headline: string | null; designation: string | null;
  organisation: string | null; linkedin_url: string | null; bio: string | null; highlights: string[]; functions: string[];
  formats: string[]; target_companies: string[]; interview_approach: string | null; session_length_min: number;
  past_companies: string[]; education: string[]; orgs: Orgs;
  accepting: boolean; slots: { id: string; starts_at: string; ends_at: string }[];
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { data } = await (await createClient()).rpc("public_booking_page", { p_slug: slug });
  return { title: data ? `Book a mock with ${(data as Page).full_name} · Mesa` : "Mesa Mock Interviews" };
}

export default async function Book({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ slot?: string; booked?: string; error?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.rpc("public_booking_page", { p_slug: slug });
  if (!data) notFound();
  const p = data as Page;
  const { role } = await getSessionUser();
  const admin = role === "admin";
  const student = role === "student";

  // Hide times that clash with the interviewer's Google Calendar, when it is connected.
  let slots = p.slots;
  if (slots.length && process.env.SUPABASE_SECRET_KEY) {
    const { data: iv } = await createServiceClient().from("interviewers").select("user_id").eq("id", p.id).single();
    slots = await hideBusy(iv?.user_id ?? null, slots);
  }
  const picked = slots.find((s) => s.id === sp.slot);
  const fmt = (k: string) => FORMATS.find(([v]) => v === k)?.[1] ?? k.replace(/_/g, " ");

  let students: { id: string; full_name: string; roll_no: string }[] = [];
  if (admin && picked) {
    const { data: st } = await supabase.from("students").select("id, full_name, roll_no").order("full_name").limit(1000);
    students = st ?? [];
  }

  return (
    <div className="ob">
      <header className="ob-top"><MesaMark size={26} /><span>Mesa School of Business</span><span className="muted ob-sub">· Mock Interviews</span>{student && <Link href="/student/book" className="btn ghost sm" style={{ marginLeft: "auto" }}>← Back to interviewers</Link>}{admin && <Link href="/admin" className="btn ghost sm" style={{ marginLeft: "auto" }}>← Admin</Link>}</header>
      <main className="bk">
        <aside className="panel bk-who">
          <Avatar name={p.full_name} src={p.photo_url} size="lg" />
          <h1>{p.full_name}</h1>
          <p className="muted org-current" style={{ margin: 0 }}>
            {p.organisation && <OrgLogo name={p.organisation} orgs={p.orgs ?? {}} size={20} />}
            {[p.designation, p.organisation].filter(Boolean).join(" at ")}
          </p>
          {p.headline && <p style={{ margin: "10px 0 0" }}>{p.headline}</p>}
          <div className="bk-meta"><span className="chip">{p.session_length_min} min</span><span className="chip">Google Meet</span></div>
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
          {picked ? (
            <div className="bk-confirm2">
              <Link className="back" href={`/book/${slug}`} scroll={false}>← Pick another time</Link>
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
              ) : student ? (
                <form action={bookAsStudent} className="bk-form">
                  <input type="hidden" name="slug" value={slug} />
                  <input type="hidden" name="slot" value={picked.id} />
                  <label>Round
                    <select name="format" required defaultValue={p.formats[0] ?? ""}>
                      {p.formats.map((f) => <option key={f} value={f}>{fmt(f)}</option>)}
                    </select>
                  </label>
                  <label>What should {p.full_name.split(" ")[0]} push you on?
                    <input name="focus" maxLength={500} placeholder="e.g. structuring a product case, my 'why PM' story" />
                  </label>
                  <label>Questions for them <span className="hint">(optional)</span>
                    <textarea name="questions" rows={3} maxLength={1500} placeholder="Anything you want to ask about the role or how they hire" />
                  </label>
                  <p className="hint" style={{ margin: 0 }}>Your profile and resume go to the interviewer with the invite. <Link href="/student/profile">Check them</Link></p>
                  <button className="btn" style={{ justifyContent: "center", height: 48 }}>Confirm booking</button>
                  <p className="hint" style={{ margin: 0 }}>This uses one of your mocks for the term. Cancel at least 12 hours before so it does not count as a late cancel.</p>
                </form>
              ) : (
                <p className="muted" style={{ margin: 0 }}>Sign in as a student to book this time. <Link href={`/?role=student&next=/book/${slug}`}>Sign in</Link></p>
              )}
            </div>
          ) : (
            <>
              <h2 style={{ marginBottom: 18 }}>Select a date and time</h2>
              {!p.accepting ? (
                <div className="empty">{p.full_name.split(" ")[0]} is not taking bookings right now.</div>
              ) : slots.length === 0 ? (
                <div className="empty">No open times right now. Check back soon.</div>
              ) : (
                <SlotPicker slug={slug} today={todayIST()} slots={slots.map((s) => ({ id: s.id, day: dayKey(s.starts_at), time: fmtTime(s.starts_at) }))} />
              )}
            </>
          )}
        </section>
      </main>
    </div>
  );
}
