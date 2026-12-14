import Link from "next/link";
import { after } from "next/server";
import { requireStudent } from "@/lib/auth";
import { JobHeader } from "@/components/job";
import { fmtDay } from "@/lib/time";
import { buildCoach, type Coach, type Track } from "@/lib/coach";
import { geminiConfigured } from "@/lib/gemini";
import { fmtName, SKILLS, type Home } from "../data";

export const metadata = { title: "Fixes · Mock Interview Prep" };

const STATUS = {
  still: ["Still showing", "Your latest mock flagged it again. Work on this first."],
  new: ["New", "Came up in your latest mock."],
  improving: ["Improving", "Your latest interviewer saw it get better. Keep going."],
  fixed: ["Fixed", "Clean in your last mocks that tested it."],
} as const;
const DOT: Record<Track, string> = { flagged: "Flagged", better: "Better", clean: "Clean", not_tested: "Not tested" };
type Notes = Record<string, { summary?: { covered?: string[] } | null }>;

/** Every mistake an interviewer has raised, tracked across your mocks: what's still open, what's improving, what you fixed. */
export default async function Fixes() {
  const { supabase, user } = await requireStudent();
  const [{ data }, { data: cc }, { data: me }, { data: nd }] = await Promise.all([
    supabase.rpc("student_home"),
    supabase.from("student_coach").select("data, feedback_count").maybeSingle(),
    supabase.from("students").select("id").eq("user_id", user.id).maybeSingle(),
    supabase.rpc("student_notes"),
  ]);
  const h = data as Home;
  const done = h.sessions.filter((s) => s.feedback).reverse(); // oldest first
  const coach = (cc?.data ?? null) as Coach | null;
  const fresh = coach?.v === 2 && cc?.feedback_count === done.length;
  if (me && done.length && !fresh && geminiConfigured()) after(() => buildCoach(me.id).catch(() => null));
  const ms = coach?.mistakes ?? [];
  const order = ["still", "new", "improving", "fixed"] as const;
  const groups = order.map((k) => [k, ms.filter((m) => (m.status ?? "still") === k)] as const);
  const open = ms.filter((m) => m.status !== "fixed").length;
  const fixed = ms.filter((m) => m.status === "fixed").length;
  // Questions you were actually asked, from the call notes, newest mock first.
  const notes = (nd ?? {}) as Notes;
  const asked = [...h.sessions].filter((s) => notes[s.id]?.summary?.covered?.length)
    .map((s) => ({ s, qs: notes[s.id]!.summary!.covered! }));

  return (
    <>
      <JobHeader crumb="Fixes" job={!done.length ? "Your fixes show up here after your first mock" : open ? `${open} thing${open === 1 ? "" : "s"} to fix before your next mock` : "Nothing open. Book a harder round"}
        done={fixed} total={ms.length || undefined} unit="mistakes fixed"
        action={{ href: "/student/book", label: "Book a mock to test them" }} />

      {done.length > 0 && !fresh && <div className="alert">Updating your fixes from your latest feedback. Refresh in a minute.</div>}

      {done.length > 0 && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Your scores, mock by mock</h2>
          <div className="scroll">
            <table className="heat skills-trail">
              <thead><tr><th>Skill</th>{done.map((s, i) => <th key={s.id} title={`${fmtName(s.format)} · ${fmtDay(s.scheduled_at)}`}>#{i + 1}<small>{fmtName(s.format).split(" ")[0]}</small></th>)}</tr></thead>
              <tbody>{SKILLS.map(([k, t]) => (
                <tr key={k}><td><b>{t}</b></td>{done.map((s) => { const v = s.feedback![k]; return <td key={s.id} className={v <= 2 ? "lo" : v === 3 ? "mid" : "hi"}>{v}</td>; })}</tr>
              ))}</tbody>
            </table>
          </div>
          <p className="hint">Scores out of 4 from each interviewer. 1–2 means the skill needs work, 3 is strong, 4 is exceptional.</p>
        </section>
      )}

      {groups.map(([k, list]) => list.length ? (
        <section key={k} className={`fixgroup ${k}`}>
          <h2 className="sec-h">{STATUS[k][0]} <span className="count">{list.length}</span></h2>
          <p className="hint" style={{ marginTop: -6 }}>{STATUS[k][1]}</p>
          <div className="fixcards">
            {list.map((m) => (
              <article key={m.theme} className="panel fixcard">
                <div className="fc-top"><b>{m.theme}</b><span className="chip">{SKILLS.find(([s]) => s === m.skill)?.[1] ?? m.skill}</span></div>
                {m.track?.length ? (
                  <ol className="fc-track" aria-label="Across your mocks">
                    {m.track.map((t, i) => <li key={i} className={t} title={`Mock #${i + 1}: ${DOT[t]}`}><i />#{i + 1}</li>)}
                  </ol>
                ) : null}
                <p className="fc-proof">&ldquo;{m.quote}&rdquo;{m.proof ? <> <span className="hint">· {m.proof}</span></> : null}</p>
                {k !== "fixed" && <div className="fc-drill"><b>10-minute drill</b><p>{m.drill}</p></div>}
              </article>
            ))}
          </div>
        </section>
      ) : null)}

      {asked.length > 0 && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Questions you&apos;ve been asked</h2>
          <p className="hint">From the note-taker in your mocks. Practise answering each out loud in under 2 minutes, then book a mock to test it.</p>
          {asked.map(({ s, qs }) => (
            <details key={s.id} className="asked">
              <summary><b>{fmtName(s.format)}</b> with {s.interviewer.full_name} · {fmtDay(s.scheduled_at)} <span className="count">{qs.length}</span></summary>
              <ol>{qs.map((q) => <li key={q}>{q}</li>)}</ol>
            </details>
          ))}
        </section>
      )}

      {!done.length && <div className="empty">After each mock, every mistake your interviewer raises lands here. You&apos;ll see which ones keep coming back and which you&apos;ve fixed. <Link href="/student/book">Book your first mock</Link></div>}
    </>
  );
}
