import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { fmtDay, fmtTime } from "@/lib/time";
import { createServiceClient } from "@/lib/supabase/admin";
import { avgOf, fmtName, SKILLS, VERDICT, type Home } from "../../data";
import type { Notes } from "@/app/interviewer/mocks/[id]/notes";

export const metadata = { title: "Mock review · Mock Interview Prep" };

const secs = (at: string) => { const [m, s] = at.split(":").map(Number); return (m || 0) * 60 + (s || 0); };
const anchor = (at: string) => `t-${at.replace(":", "")}`;
const KIND = { strong: "Worked", fix: "Fix", debrief: "Feedback" } as const;

/** One mock, start to finish: what the interviewer said, the answers rewritten, and where each fix goes next. */
export default async function Review({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireStudent();
  const [{ data: hd }, { data: nd }] = await Promise.all([supabase.rpc("student_home"), supabase.rpc("student_notes")]);
  const h = hd as Home;
  const s = h.sessions.find((x) => x.id === id);
  if (!s) notFound();
  const n = ((nd ?? {}) as Record<string, Notes>)[id];
  const f = s.feedback;
  // The mock before this one with feedback, for "since last time" deltas.
  const prev = h.sessions.filter((x) => x.feedback && Date.parse(x.scheduled_at) < Date.parse(s.scheduled_at)).sort((a, b) => b.scheduled_at.localeCompare(a.scheduled_at))[0];
  const next = h.sessions.filter((x) => x.status === "scheduled" && Date.parse(x.scheduled_at) > Date.now()).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0];
  let audio: string | null = null;
  if (n) {
    const svc = createServiceClient();
    const { data: r } = await svc.from("mock_notes").select("audio_path").eq("session_id", id).maybeSingle();
    if (r?.audio_path) audio = (await svc.storage.from("recordings").createSignedUrl(r.audio_path, 3600)).data?.signedUrl ?? null;
  }
  const a = n?.analysis;
  const moments = n?.summary?.key_moments ?? [];
  const lines = (n?.transcript ?? "").split("\n").map((l) => l.match(/^\[(\d+:\d+)\]\s*(Interviewer|Student):\s*(.*)$/)).filter(Boolean) as RegExpMatchArray[];
  const total = Math.max(60, ...lines.map((l) => secs(l[1])), ...moments.map((m) => secs(m.at))) * 1.03;
  const marked = new Map(moments.map((m) => [m.at, m.kind ?? "fix"]));
  const fixes = f?.top_fixes?.length ? f.top_fixes : a?.fix_next ?? [];
  const first = s.interviewer.full_name.split(" ")[0];

  const steps = [
    { t: "Call recorded", d: n ? "Transcript and audio below" : "No recording for this mock", on: Boolean(n) },
    { t: `${first}'s verdict`, d: f ? VERDICT[f.verdict] : "Waiting", on: Boolean(f) },
    { t: `${fixes.length || 3} fixes`, d: "Each tied to a moment in the call", on: fixes.length > 0 },
    { t: "Practise", d: "10-minute drills on Fixes", on: fixes.length > 0, href: "/student/fixes" },
    { t: "Next mock checks them", d: next ? `${next.interviewer.full_name.split(" ")[0]}, ${fmtDay(next.scheduled_at)}` : "Book one to close the loop", on: Boolean(next), href: next ? undefined : "/student/book" },
  ];

  return (
    <>
      <div className="head">
        <div>
          <div className="crumb"><Link href="/student/mocks?tab=past">My mocks</Link> · {fmtName(s.format)} · {fmtDay(s.scheduled_at)}, {fmtTime(s.scheduled_at)}</div>
          <h1 style={{ display: "flex", alignItems: "center", gap: 12 }}><Avatar name={s.interviewer.full_name} src={s.interviewer.photo_url} size="md" />{fmtName(s.format)} with {s.interviewer.full_name}</h1>
        </div>
        {f && <span className={`badge big ${f.verdict}`}>{VERDICT[f.verdict]}</span>}
      </div>

      <ol className="loop">
        {steps.map((x, i) => (
          <li key={x.t} className={x.on ? "on" : ""}>
            <span className="n">{i + 1}</span>
            <div>{x.href ? <Link href={x.href}><b>{x.t}</b></Link> : <b>{x.t}</b>}<div className="hint">{x.d}</div></div>
          </li>
        ))}
      </ol>

      {a?.overall && <p className="rv-lead">{a.overall}</p>}

      <div className="rv-top">
        {f && (
          <section className="panel">
            <h2 style={{ marginTop: 0 }}>Scores</h2>
            <ul className="skills">
              {SKILLS.map(([k, label]) => {
                const d = prev?.feedback ? f[k] - prev.feedback[k] : 0;
                return <li key={k}><span>{label}</span><span className="bar"><i style={{ width: `${(f[k] / 4) * 100}%` }} /></span><span className="score">{f[k]}<small>/4</small>{d !== 0 && <em className={d > 0 ? "up" : "down"}>{d > 0 ? `+${d}` : d}</em>}</span></li>;
              })}
              <li className="avg"><span>Average</span><span /><span className="score">{avgOf(f).toFixed(1)}</span></li>
            </ul>
            {prev && <div className="hint">Arrows compare with your {fmtName(prev.format).toLowerCase()} mock on {fmtDay(prev.scheduled_at)}.</div>}
            <div className="crumb" style={{ marginTop: 14 }}>What worked</div>
            <p style={{ marginTop: 4 }}>{f.strengths}</p>
          </section>
        )}
        {n?.summary?.debrief?.given && (
          <section className="panel said">
            <h2 style={{ marginTop: 0 }}>What {first} told you</h2>
            <ul className="nl">{n.summary.debrief.said.map((x) => <li key={x}>{x}</li>)}</ul>
            {n.summary.debrief.at && <a className="hint" href={`#${anchor(n.summary.debrief.at)}`}>Hear it in the transcript at {n.summary.debrief.at}</a>}
          </section>
        )}
      </div>

      {moments.length > 0 && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>The call at a glance</h2>
          <div className="tl">
            <div className="tl-bar" />
            {moments.map((m) => (
              <a key={m.at + m.note} href={`#${anchor(m.at)}`} className={`tl-dot ${m.kind ?? "fix"}`} style={{ left: `${(secs(m.at) / total) * 100}%` }} title={`${m.at} ${m.note}`} />
            ))}
          </div>
          <ul className="tl-list">
            {moments.map((m) => <li key={m.at + m.note} className={m.kind ?? "fix"}><a href={`#${anchor(m.at)}`}><b>{m.at}</b></a> <span className="tag">{KIND[m.kind ?? "fix"]}</span> {m.note}</li>)}
          </ul>
        </section>
      )}

      {a?.makeovers?.length ? (
        <>
          <h2 className="sec-h">Your answers, rewritten</h2>
          <p className="hint" style={{ marginTop: -6 }}>Same facts you used in the call, told the way that scores. Read the right side out loud twice.</p>
          <div className="mk-list">
            {a.makeovers.map((m) => (
              <section key={m.at} className="panel mk">
                <div className="mk-q"><a href={`#${anchor(m.at)}`}>{m.at}</a> <b>&ldquo;{m.question}&rdquo;</b></div>
                <div className="mk-cols">
                  <div className="mk-said">
                    <div className="crumb">You said</div>
                    <p>&ldquo;{m.said}&rdquo;</p>
                    <div className="mk-miss">{m.missing.map((x) => <span key={x} className="chip warn">{x}</span>)}</div>
                  </div>
                  <div className="mk-better">
                    <div className="crumb">Say it like this</div>
                    <p>&ldquo;{m.better}&rdquo;</p>
                  </div>
                </div>
                <div className="mk-pattern"><span className="crumb">Reuse this shape</span>{m.pattern.replace(/\.\s*\d+ seconds\.?$/, "").split(/,\s*/).map((p, i) => <span key={p} className="mk-step"><i>{i + 1}</i>{p}</span>)}</div>
                {fixes[m.fix] && <div className="hint">Fix {m.fix + 1}: {fixes[m.fix]}</div>}
              </section>
            ))}
          </div>
        </>
      ) : null}

      {fixes.length > 0 && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>Your 3 fixes and where they go</h2>
          <ol className="fixplan">
            {fixes.map((x, i) => (
              <li key={x}>
                <b>{x}</b>
                <div className="fp-flow"><span>Practise it</span><Link href="/student/fixes">10-minute drill</Link><span>Checked by</span><b>{next ? `${next.interviewer.full_name.split(" ")[0]} on ${fmtDay(next.scheduled_at)}` : "your next interviewer"}</b>{a?.still_to_fix?.some((t) => t.toLowerCase().includes(x.split(" ")[0].toLowerCase())) && <span className="chip warn">Flagged before</span>}</div>
                {i === fixes.length - 1 && a?.should_have_asked?.length ? <div className="asked-q"><div className="crumb">Questions you could have asked</div><ul className="nl">{a.should_have_asked.map((q) => <li key={q}>{q}</li>)}</ul></div> : null}
              </li>
            ))}
          </ol>
          {a?.improved?.length ? <div className="hint">Improved since last time: {a.improved.join("; ")}</div> : null}
        </section>
      )}

      {(lines.length > 0 || audio) && (
        <section className="panel">
          <h2 style={{ marginTop: 0 }}>The full call</h2>
          {audio && <audio controls preload="none" src={audio} className="rec" />}
          <div className="chat">
            {lines.map((l) => {
              const k = marked.get(l[1]);
              return (
                <div key={l[1] + l[3].slice(0, 12)} id={anchor(l[1])} className={`msg ${l[2] === "Student" ? "me" : "them"}${k ? ` mark ${k}` : ""}`}>
                  <span className="t">{l[1]} · {l[2] === "Student" ? "You" : first}</span>
                  <p>{l[3]}</p>
                  {k && <span className="tag">{KIND[k as keyof typeof KIND]}</span>}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!n && !f && <div className="empty">Feedback for this mock is not in yet.</div>}
    </>
  );
}
