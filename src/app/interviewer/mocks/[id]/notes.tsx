import { approveNotes } from "../actions";

export type Makeover = { at: string; question: string; said: string; missing: string[]; better: string; pattern: string; fix: number };

export type Notes = {
  status: string; error: string | null; transcript: string | null; ready_at: string | null; approved_at: string | null;
  summary: { covered: string[]; key_moments: { at: string; note: string; kind?: "strong" | "fix" | "debrief" }[]; debrief?: { given: boolean; at: string; said: string[] } } | null;
  audio?: string | null;
  analysis: { overall: string; improved: string[]; still_to_fix: string[]; fix_next: string[]; should_have_asked: string[]; strong_moments: string[]; makeovers?: Makeover[] } | null;
};

const L = ({ title, items }: { title: string; items?: string[] }) =>
  items?.length ? <><div className="crumb">{title}</div><ul className="nl">{items.map((x) => <li key={x}>{x}</li>)}</ul></> : null;

/** What the note-taker produced. Used on both the interviewer and student side. */
export function NotesView({ n, session, canApprove }: { n: Notes; session?: string; canApprove?: boolean }) {
  const a = n.analysis;
  return (
    <div className="notes">
      {n.summary && (
        <div>
          <L title="Covered" items={n.summary.covered} />
          {n.summary.key_moments.length > 0 && <><div className="crumb">Key moments</div><ul className="nl">{n.summary.key_moments.map((m) => <li key={m.at + m.note}><b>{m.at}</b> {m.note}</li>)}</ul></>}
        </div>
      )}
      {a && (
        <div>
          <p style={{ marginTop: 0 }}>{a.overall}</p>
          <L title="Improved since last time" items={a.improved} />
          <L title="Still showing up" items={a.still_to_fix} />
          <L title="Fix next" items={a.fix_next} />
          <L title="Questions you could have asked" items={a.should_have_asked} />
          <L title="What worked" items={a.strong_moments} />
        </div>
      )}
      {n.summary?.debrief?.given && n.summary.debrief.said.length > 0 && <div className="full debrief"><div className="crumb">Said in the debrief{n.summary.debrief.at ? ` (from ${n.summary.debrief.at})` : ""}</div><ul className="nl">{n.summary.debrief.said.map((x) => <li key={x}>{x}</li>)}</ul></div>}
      {n.audio && <div className="full"><div className="crumb">Recording</div><audio controls preload="none" src={n.audio} className="rec" /></div>}
      {n.transcript && <details className="full"><summary>Full transcript</summary><pre className="transcript">{n.transcript}</pre></details>}
      {canApprove && session && a && (
        <form action={approveNotes} className="full fb-send">
          <input type="hidden" name="session" value={session} />
          {n.approved_at ? <span className="hint">Sent to the student.</span> : <><button className="btn sm">Send AI notes to the student</button><span className="hint">If you don&apos;t, they go automatically 24 hours after the call.</span></>}
        </form>
      )}
    </div>
  );
}
