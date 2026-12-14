import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { fmtDay, fmtTime } from "@/lib/time";
import { fmtName, type Home, type Match } from "../data";

export const metadata = { title: "Book a mock · Mesa Mock Interviews" };

export default async function BookMock({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireStudent();
  const [{ data: m }, { data: h }, { data: cal }] = await Promise.all([
    supabase.rpc("student_match"), supabase.rpc("student_home"), supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string }>(),
  ]);
  const all = ((m ?? []) as Match[]).filter((x) => x.open_count > 0 || x.fit > 0);
  const home = h as Home;
  const target = home.career?.target_roles?.[0] ?? "your target role";
  const formats = [...new Set(all.flatMap((x) => x.formats))];
  const list = sp.f ? all.filter((x) => x.formats.includes(sp.f!)) : all;
  const best = list.filter((x) => x.fit > 0 && x.kind !== "coach");
  const rest = list.filter((x) => !(x.fit > 0 && x.kind !== "coach"));
  const left = home.cohort ? home.cohort.quota - home.cohort.used : 0;

  return (
    <>
      <div className="head">
        <div><div className="crumb">Book a mock</div><h1>Who do you want to practise with?</h1></div>
        {home.cohort && <span className={`badge ${left > 0 ? "" : "not_ready"}`}>{left > 0 ? `${left} mock${left === 1 ? "" : "s"} left this term` : "No mocks left this term"}</span>}
      </div>
      {!cal && (
        <section className="empty-hero">
          <div><b>Connect your Google Calendar.</b> <span className="muted">So your mocks land on your calendar, and so we can create the Meet if your interviewer has not connected theirs.</span></div>
          <a className="btn" href="/api/google/connect">Connect</a>
        </section>
      )}
      <div className="fchips">
        <Link href="/student/book" className={`fchip${!sp.f ? " on" : ""}`}>All formats</Link>
        {formats.map((f) => <Link key={f} href={`/student/book?f=${f}`} className={`fchip${sp.f === f ? " on" : ""}`}>{fmtName(f)}</Link>)}
      </div>

      {best.length > 0 && (
        <>
          <h2 className="sec-h">Best fit for {target}</h2>
          <div className="mcards">{best.map((x) => <Card key={x.id} x={x} fit />)}</div>
        </>
      )}
      <h2 className="sec-h">{best.length ? "Also available" : "Available interviewers"}</h2>
      {rest.length ? <div className="mcards">{rest.map((x) => <Card key={x.id} x={x} />)}</div> : <div className="empty">Nobody else matches this filter.</div>}
    </>
  );
}

function Card({ x, fit = false }: { x: Match; fit?: boolean }) {
  return (
    <Link href={`/student/book/${x.booking_slug}`} className="mcard">
      <div className="mcard-top">
        <Avatar name={x.full_name} src={x.photo_url} size="md" />
        <div style={{ minWidth: 0 }}>
          <div className="mcard-name">{x.full_name}</div>
          <div className="muted mcard-role">{[x.designation, x.organisation].filter(Boolean).join(" at ")}</div>
        </div>
      </div>
      {x.headline && <p className="mcard-head">{x.headline}</p>}
      <div className="mcard-tags">
        {fit && <span className="tag fit">Interviews for your target</span>}
        {x.kind === "coach" && <span className="tag">Mesa coach</span>}
        {x.met > 0 && <span className="tag">You did {x.met} with them</span>}
        {x.formats.slice(0, 3).map((f) => <span key={f} className="chip">{fmtName(f)}</span>)}
      </div>
      <div className="mcard-foot">
        {x.next_slot ? <span><b>Next:</b> {fmtDay(x.next_slot)}, {fmtTime(x.next_slot)}</span> : <span className="muted">No open times right now</span>}
        <span className="go">See times →</span>
      </div>
    </Link>
  );
}
