import type { PrepKit } from "@/lib/prepkit";
import { buildKit } from "./actions";
import { Sparkle } from "@/components/doodles";
import { Pending } from "./pending";

/** AI prep kit for one upcoming mock: flip cards to practise out loud, a story, carry-over fixes, a warm-up. */
export function Kit({ session, kit, back, who }: { session: string; kit: PrepKit | null; back: string; who: string }) {
  const form = (label: string, cls = "btn") => (
    <form action={buildKit}><input type="hidden" name="session" value={session} /><input type="hidden" name="back" value={back} /><Pending className={cls} label={label} busy="Building… about 20 seconds" /></form>
  );
  if (!kit) return (
    <section className="panel kit kit-empty" id="kit">
      <Sparkle className="kit-sp" />
      <div><h2 style={{ margin: 0 }}>Your prep kit for this mock</h2>
        <div className="hint">The questions {who} is likely to ask, the story from your resume to lead with, and what to show you fixed since last time. Built from their style, your resume and your past feedback.</div></div>
      {form("Build my prep kit")}
    </section>
  );
  return (
    <section className="panel kit" id="kit">
      <div className="kit-top">
        <div><div className="crumb">Prep kit · built by AI from {who}&apos;s style, your resume and feedback</div><h2 style={{ margin: "2px 0 0" }}>{kit.angle}</h2></div>
        {form("Rebuild", "btn sm ghost")}
      </div>
      {kit.resume === false && <div className="alert warn" style={{ marginTop: 12 }}>No resume on file, so the story below is generic. <a href="/student/profile">Upload your resume</a>, then Rebuild for one built on your real experience.</div>}
      <h3>Practise out loud, then flip</h3>
      <div className="flips">
        {kit.questions.map((x, i) => (
          <details key={i} className="flip">
            <summary><span className="flip-n">{i + 1}</span>{x.q}</summary>
            <div className="flip-back"><p><b>They&apos;re checking:</b> {x.why}</p><p><b>Your angle:</b> {x.tip}</p></div>
          </details>
        ))}
      </div>
      <div className="grid-2 kit-grid">
        <div className="kit-card story"><div className="crumb">Lead with this story</div><b>{kit.story.pick}</b><p>{kit.story.frame}</p></div>
        <div className="kit-card"><div className="crumb">Show you fixed</div>{kit.carry.length ? <ul>{kit.carry.map((c) => <li key={c}>{c}</li>)}</ul> : <p className="hint">No past fixes yet. This mock sets your baseline.</p>}</div>
        <div className="kit-card"><div className="crumb">15 minutes before</div>
          <ul className="warm">{kit.warmup.map((w) => <li key={w}><label><input type="checkbox" /> <span>{w}</span></label></li>)}</ul></div>
        <div className="kit-card ask"><div className="crumb">Ask them at the end</div><p>&ldquo;{kit.ask}&rdquo;</p></div>
      </div>
    </section>
  );
}
