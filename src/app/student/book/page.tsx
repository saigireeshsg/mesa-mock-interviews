import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { OrgLogo } from "@/components/org-logo";
import { bestFor, daysTo, type Iv, type Target } from "@/lib/target";
import { fmtName, type Home } from "../data";
import { IvCard, orgsFor } from "../ivcard";

export const metadata = { title: "Book a mock · Mock Interview Prep" };

export default async function BookMock({ searchParams }: { searchParams: Promise<{ f?: string; tab?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireStudent();
  const [{ data: m }, { data: h }, { data: cal }, { data: tg }] = await Promise.all([
    supabase.rpc("student_match"), supabase.rpc("student_home"), supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string }>(),
    supabase.from("student_targets").select("*").neq("stage", "closed").order("interview_on", { ascending: true, nullsFirst: false }),
  ]);
  const all = ((m ?? []) as Iv[]).filter((x) => x.open_count > 0 || x.fit > 0);
  const targets = (tg ?? []) as Target[];
  const home = h as Home;
  const orgs = await orgsFor(supabase, all, targets.map((t) => t.company));
  const tab = sp.tab === "regular" || (!sp.tab && !targets.length) ? "regular" : "targeted";
  const formats = [...new Set(all.flatMap((x) => x.formats))];
  const list = sp.f ? all.filter((x) => x.formats.includes(sp.f!)) : all;
  const left = home.cohort ? home.cohort.quota - home.cohort.used : 0;

  return (
    <>
      <div className="head">
        <div><div className="crumb">Book a mock</div><h1>Practise for the interview you actually have</h1></div>
        {home.cohort && <span className={`badge ${left > 0 ? "" : "not_ready"}`}>{left > 0 ? `${left} mock${left === 1 ? "" : "s"} left this term` : "No mocks left this term"}</span>}
      </div>
      {!cal && (
        <section className="empty-hero">
          <div><b>Connect your Google Calendar.</b> <span className="muted">Your mocks land on your calendar with the Meet link.</span></div>
          <a className="btn" href="/api/google/connect">Connect</a>
        </section>
      )}

      <div className="seg">
        <Link href="/student/book?tab=targeted" className={tab === "targeted" ? "on" : ""}><b>Targeted</b><span>For an internship you applied to</span></Link>
        <Link href="/student/book?tab=regular" className={tab === "regular" ? "on" : ""}><b>Regular practice</b><span>Build a skill, any interviewer</span></Link>
      </div>

      {tab === "targeted" ? (
        targets.length ? targets.map((t) => {
          const best = bestFor(t, all);
          const d = daysTo(t.interview_on);
          return (
            <section key={t.id} className="tgt-block">
              <div className="tgt-head">
                <OrgLogo name={t.company} orgs={orgs} size={36} />
                <div><b>{t.role} at {t.company}</b><div className="hint">{d !== null ? (d >= 0 ? `Interview in ${d} day${d === 1 ? "" : "s"}` : "Interview date passed") : "No interview date yet"}{t.rounds.length ? ` · ${t.rounds.map(fmtName).join(", ")}` : ""}</div></div>
                <Link href="/student/targets" className="btn sm ghost">Edit</Link>
              </div>
              {best.length ? <div className="mcards">{best.map((b) => <IvCard key={b.iv.id} x={b.iv} orgs={orgs} why={b.why} />)}</div>
                : <div className="empty">Nobody on the panel matches {t.company} closely yet. <Link href="/student/book?tab=regular">Pick a regular mock</Link> in the same round type.</div>}
            </section>
          );
        }) : (
          <section className="empty-hero">
            <div><b>Tell us where you&apos;re interviewing.</b> <span className="muted">Add the internships you applied to, and we&apos;ll match you with people who worked there or run those rounds.</span></div>
            <Link className="btn" href="/student/targets">Add an internship</Link>
          </section>
        )
      ) : (
        <>
          <div className="fchips">
            <Link href="/student/book?tab=regular" className={`fchip${!sp.f ? " on" : ""}`}>All rounds</Link>
            {formats.map((f) => <Link key={f} href={`/student/book?tab=regular&f=${f}`} className={`fchip${sp.f === f ? " on" : ""}`}>{fmtName(f)}</Link>)}
          </div>
          {list.length ? <div className="mcards">{list.map((x) => <IvCard key={x.id} x={x} orgs={orgs} />)}</div> : <div className="empty">Nobody matches this filter.</div>}
        </>
      )}
    </>
  );
}
