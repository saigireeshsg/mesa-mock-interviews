import Link from "next/link";
import { requireStudent } from "@/lib/auth";
import { OrgLogo } from "@/components/org-logo";
import { FORMATS } from "@/lib/taxonomy";
import { bestFor, daysTo, likelyRounds, STAGES, type Iv, type Target } from "@/lib/target";
import { avgOf, fmtName, type Home } from "../data";
import { orgsFor } from "../ivcard";
import { addTarget, removeTarget, updateTarget } from "./actions";

export const metadata = { title: "My internships · Mock Interview Prep" };

export default async function Targets({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireStudent();
  const [{ data: tg }, { data: m }, { data: h }, { data: known }] = await Promise.all([
    supabase.from("student_targets").select("*").order("interview_on", { ascending: true, nullsFirst: false }),
    supabase.rpc("student_match"), supabase.rpc("student_home"),
    supabase.from("organizations").select("name").eq("kind", "company").limit(300),
  ]);
  const targets = (tg ?? []) as Target[];
  const ivs = (m ?? []) as Iv[];
  const home = h as Home;
  const orgs = await orgsFor(supabase, [], targets.map((t) => t.company));
  const graded = home.sessions.filter((x) => x.feedback);
  const open = targets.filter((t) => t.stage !== "closed");

  return (
    <>
      <div className="head">
        <div><div className="crumb">My internships</div><h1>{open.length ? `${open.length} internship${open.length === 1 ? "" : "s"} in play` : "Where are you interviewing?"}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>Add each internship you applied to. You get a mock plan for its rounds and the people best placed to run them.</p></div>
      </div>
      {sp.ok && <div className="alert ok">{sp.ok}</div>}
      {sp.error && <div className="alert err">{sp.error}</div>}

      {targets.map((t) => {
        const rounds = t.rounds.length ? t.rounds : likelyRounds(t.role);
        const d = daysTo(t.interview_on);
        const best = bestFor(t, ivs, 2);
        const stageIx = STAGES.findIndex(([v]) => v === t.stage);
        return (
          <section key={t.id} className={`panel tgt${t.stage === "closed" ? " closed" : ""}`}>
            <div className="tgt-head">
              <OrgLogo name={t.company} orgs={orgs} size={44} />
              <div style={{ minWidth: 0 }}><b className="tgt-co">{t.company}</b><div className="muted">{t.role}</div></div>
              {d !== null && t.stage !== "closed" && <div className={`count-down${d <= 3 ? " hot" : ""}`}><b>{d < 0 ? "–" : d}</b><span>{d < 0 ? "done" : d === 1 ? "day" : "days"}</span></div>}
            </div>
            <ol className="stages">{STAGES.slice(0, 4).map(([v, l], i) => <li key={v} className={i <= stageIx && t.stage !== "closed" ? "on" : ""}>{l}</li>)}</ol>
            <div className="crumb" style={{ marginTop: 14 }}>Your rounds and how ready you are</div>
            <div className="round-grid">
              {rounds.map((r) => {
                const mine = graded.filter((x) => x.format === r);
                const avg = mine.length ? mine.reduce((a, x) => a + avgOf(x.feedback!), 0) / mine.length : null;
                const tone = avg === null ? "none" : avg >= 3 ? "good" : avg >= 2.5 ? "mid" : "low";
                return (
                  <div key={r} className={`round ${tone}`}>
                    <b>{fmtName(r)}</b>
                    <span className="round-score">{avg === null ? "Not practised" : `${avg.toFixed(1)}/4`}</span>
                    <span className="hint">{mine.length} mock{mine.length === 1 ? "" : "s"}{avg === null ? " · book one" : avg < 3 ? " · practise again" : " · solid"}</span>
                  </div>
                );
              })}
            </div>
            {best.length > 0 && t.stage !== "closed" && (
              <div className="tgt-best">
                <span className="crumb">Best people to mock you</span>
                {best.map((b) => <Link key={b.iv.id} href={`/student/book/${b.iv.booking_slug}`} className="tgt-iv"><b>{b.iv.full_name}</b> <span className="hint">{b.why.slice(0, 2).join(" · ")}</span><span className="go">Book →</span></Link>)}
              </div>
            )}
            <details className="tgt-edit"><summary>Update stage or date</summary>
              <form action={updateTarget} className="rate-row">
                <input type="hidden" name="id" value={t.id} />
                <select name="stage" defaultValue={t.stage}>{STAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                <input type="date" name="interview_on" defaultValue={t.interview_on ?? ""} />
                <button className="btn sm secondary">Save</button>
                <button formAction={removeTarget} className="btn sm ghost">Remove</button>
              </form>
            </details>
          </section>
        );
      })}

      <section className="panel add-tgt">
        <h2>{targets.length ? "Add another internship" : "Add your first internship"}</h2>
        <form action={addTarget} className="g2">
          <label>Company<input name="company" required maxLength={80} list="cos" placeholder="e.g. Razorpay" /></label>
          <datalist id="cos">{(known ?? []).map((o: { name: string }) => <option key={o.name} value={o.name} />)}</datalist>
          <label>Role<input name="role" required maxLength={80} placeholder="e.g. Product Intern" /></label>
          <label>Interview date <span className="hint">(if you know it)</span><input type="date" name="interview_on" /></label>
          <label>Stage<select name="stage" defaultValue="applied">{STAGES.slice(0, 4).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <fieldset className="checks" style={{ gridColumn: "1 / -1" }}>
            <legend>Rounds you expect <span className="hint">(skip it and we&apos;ll guess from the role)</span></legend>
            {FORMATS.map(([v, l]) => <label key={v}><input type="checkbox" name="rounds" value={v} /> {l}</label>)}
          </fieldset>
          <div><button className="btn">Add internship</button></div>
        </form>
      </section>
    </>
  );
}
