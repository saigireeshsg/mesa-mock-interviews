"use client";

import { useRef, useState } from "react";
import { submitFeedback } from "../actions";

const SKILLS = [
  ["communication", "Communication", "Clear, concise, easy to follow"],
  ["structure", "Structure", "Frames the problem before answering"],
  ["role_knowledge", "Role knowledge", "Knows the role, product and metrics"],
  ["problem_solving", "Problem solving", "Gets to sensible answers and trade-offs"],
  ["self_presentation", "Presence", "Confident, owns their story"],
] as const;
const SCALE = [[1, "Needs a lot of work"], [2, "Developing"], [3, "Strong"], [4, "Exceptional"]] as const;
const VERDICTS = [["not_ready", "Not ready yet"], ["almost", "Almost there"], ["ready", "Ready"]] as const;

export type Ev = { field: string; at: string; quote: string; why: string; sure: boolean };
export type Fb = Partial<Record<(typeof SKILLS)[number][0], number>> & { strengths?: string; top_fixes?: string[]; verdict?: string; raw_notes?: string | null; evidence?: Ev[] };

/** The call's own words behind an AI-filled answer, so the interviewer can check it at a glance. */
function Proof({ e }: { e?: Ev }) {
  if (!e) return null;
  return (
    <div className={`proof${e.sure ? "" : " unsure"}`}>
      {!e.sure && <span className="chip warn">Check this</span>}
      <b>{e.at}</b> &ldquo;{e.quote}&rdquo; <span className="hint">{e.why}</span>
    </div>
  );
}

export function FeedbackForm({ session, initial, locked, fromAi = false }: { session: string; initial: Fb | null; locked: boolean; fromAi?: boolean }) {
  const [v, setV] = useState<Fb>(initial ?? {});
  const [edited, setEdited] = useState(false);
  const ev = (k: string) => (fromAi ? initial?.evidence?.find((e) => e.field === k) : undefined);
  const unsure = fromAi ? (initial?.evidence ?? []).filter((e) => !e.sure).length : 0;
  const [fixes, setFixes] = useState<string[]>([...(initial?.top_fixes ?? []), "", "", ""].slice(0, 3));
  const [notes, setNotes] = useState(initial?.raw_notes ?? "");
  const [source, setSource] = useState(fromAi ? "ai" : "typed");
  const [rec, setRec] = useState<"idle" | "rec" | "busy">("idle");
  const [msg, setMsg] = useState<string | null>(fromAi ? "Pre-filled from the call notes. Change anything that is off before you send." : null);
  const [secs, setSecs] = useState(0);
  const mr = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const set = (k: keyof Fb, x: unknown) => { setEdited(true); setV((o) => ({ ...o, [k]: x })); };

  async function start() {
    setMsg(null);
    try {
      // Browser-side clean-up before anything leaves the device: noise suppression, echo cancellation, steady level.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true, channelCount: 1, sampleRate: 48000 },
      });
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 48000 } : undefined);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) clearInterval(timer.current);
        const blob = new Blob(chunks, { type: r.mimeType || type || "audio/webm" });
        if (blob.size < 2000) { setRec("idle"); return setMsg("That was too short to hear anything. Hold Dictate, talk for a few seconds, then press Stop."); }
        setRec("busy");
        try {
          const body = new FormData();
          body.append("session", session);
          body.append("audio", blob, "dictation");
          const res = await fetch("/api/dictate", { method: "POST", body });
          const j = await res.json().catch(() => ({ error: `The server did not answer (${res.status}). Try again, or type below.` }));
          if (!res.ok) return setMsg(j.error ?? "Could not transcribe. Try again, or type below.");
          if (!j.transcript?.trim()) return setMsg("We couldn't hear any words. Check the right microphone is selected (and not muted), then try again.");
          setNotes((n) => (n ? `${n}\n\n` : "") + j.transcript);
          setEdited(true);
          setSource("dictation");
          const d = j.draft ?? {};
          setV((o) => {
            const next = { ...o };
            for (const [k] of SKILLS) if (d[k] && !o[k]) next[k] = d[k];
            if (d.strengths && !o.strengths) next.strengths = d.strengths;
            if (d.verdict && !o.verdict) next.verdict = d.verdict;
            return next;
          });
          if (Array.isArray(d.top_fixes)) setFixes((f) => f.map((x, i) => x || d.top_fixes[i] || ""));
          setMsg("Filled in what you said. Check everything before you send.");
        } catch {
          setMsg("Lost the connection while sending your recording. Try again, or type below.");
        } finally {
          setRec("idle");
        }
      };
      r.start(1000);
      mr.current = r;
      setSecs(0);
      timer.current = setInterval(() => setSecs((s) => { if (s >= 599) r.stop(); return s + 1; }), 1000);
      setRec("rec");
    } catch (e) {
      const name = (e as Error)?.name;
      setMsg(name === "NotAllowedError" ? "Microphone is blocked. Click the lock icon in the address bar, allow the microphone, then try again."
        : name === "NotFoundError" ? "No microphone found on this device. Type below instead."
        : typeof MediaRecorder === "undefined" ? "This browser can't record audio. Use Chrome, Edge or Safari, or type below."
        : "Couldn't start the microphone. Try again, or type below.");
    }
  }

  const done = SKILLS.every(([k]) => v[k]) && v.strengths && fixes[0] && v.verdict;
  const filled = SKILLS.filter(([k]) => v[k]).length + (v.strengths ? 1 : 0) + (fixes[0] ? 1 : 0) + (v.verdict ? 1 : 0);
  const total = SKILLS.length + 3;
  return (
    <form action={submitFeedback} className="gform fbform">
      <input type="hidden" name="session" value={session} />
      <input type="hidden" name="source" value={source === "ai" && edited ? "ai_edited" : source} />
      {fromAi && !locked && (
        <section className="panel approve">
          <div>
            <b>Your scorecard is filled in from the call</b>
            <div className="hint">{unsure ? `${unsure} answer${unsure === 1 ? "" : "s"} marked “Check this” had little to go on. ` : ""}Each score shows the moment it came from. Change anything that is off, or send it as it is.</div>
          </div>
          <button className="btn" disabled={!done}>Looks right, send ✓</button>
        </section>
      )}
      <section className="panel dictate">
        <div>
          <b>Say it instead of typing</b>
          <div className="hint">Talk through how it went. We write down exactly what you say and fill the form for you to check.</div>
        </div>
        {rec === "rec" ? (
          <button type="button" className="btn rec" onClick={() => mr.current?.stop()}><span className="pulse" />Stop · {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</button>
        ) : (
          <button type="button" className="btn secondary" disabled={rec === "busy" || locked} onClick={start}>{rec === "busy" ? "Writing it down…" : "🎙 Dictate"}</button>
        )}
        {msg && <div className="hint full">{msg}</div>}
      </section>

      {SKILLS.map(([k, name, hint]) => (
        <fieldset key={k} className="panel q">
          <legend><b>{name}</b> <span className="req">*</span></legend>
          <div className="hint">{hint}</div>
          <Proof e={ev(k)} />
          <div className="scale">
            {SCALE.map(([n, t]) => (
              <label key={n} className={v[k] === n ? "on" : ""}>
                <input type="radio" name={k} value={n} required checked={v[k] === n} onChange={() => set(k, n)} disabled={locked} />
                <span className="n">{n}</span><span className="t">{t}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <section className="panel q">
        <label><span>What went well <span className="req">*</span></span>
          <textarea name="strengths" rows={3} required maxLength={4000} value={v.strengths ?? ""} onChange={(e) => set("strengths", e.target.value)} disabled={locked} placeholder="The one or two things they should keep doing" />
        </label>
      </section>
      <section className="panel q">
        <label><span>Fix before the next mock <span className="req">*</span></span><span className="hint">Up to three. Specific actions work best: &ldquo;Lead with the answer, then the reasons&rdquo;.</span></label>
        {fixes.map((x, i) => (
          <input key={i} name={`fix${i + 1}`} required={i === 0} maxLength={200} value={x} disabled={locked}
            onChange={(e) => { setEdited(true); setFixes((f) => f.map((y, j) => (j === i ? e.target.value : y))); }} placeholder={`Fix ${i + 1}${i ? " (optional)" : ""}`} />
        ))}
      </section>
      <fieldset className="panel q">
        <legend><b>Would they clear this round today?</b> <span className="req">*</span></legend>
        <Proof e={ev("verdict")} />
        <div className="scale three">
          {VERDICTS.map(([k, t]) => (
            <label key={k} className={v.verdict === k ? "on" : ""}>
              <input type="radio" name="verdict" value={k} required checked={v.verdict === k} onChange={() => set("verdict", k)} disabled={locked} />
              <span className="t">{t}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <section className="panel q">
        <label><span>Your notes <span className="hint">(optional)</span></span>
          <textarea name="raw_notes" rows={5} maxLength={20000} value={notes} onChange={(e) => { setEdited(true); setNotes(e.target.value); }} disabled={locked} placeholder="Raw notes or the dictation transcript" />
        </label>
      </section>
      {!locked && (
        <div className="fb-send sticky">
          <span className="fb-meter" aria-label={`${filled} of ${total} answered`}>
            {Array.from({ length: total }, (_, i) => <i key={i} className={i < filled ? "on" : ""} />)}
          </span>
          <span className="hint">{done ? "All set. The student sees it the moment you send." : `${filled} of ${total} answered`}</span>
          <button className="btn" disabled={!done}>{done ? "Send feedback ✓" : "Send feedback"}</button>
        </div>
      )}
    </form>
  );
}
