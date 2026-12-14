import Link from "next/link";
import { requireInterviewer } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { JobHeader } from "@/components/job";
import { fmtDay, fmtTime } from "@/lib/time";
import { FORMATS, label } from "@/lib/taxonomy";

export const metadata = { title: "Mocks · Mock Interview Prep" };

type Row = { id: string; scheduled_at: string; duration_min: number; format: string; status: string; meeting_url: string | null;
  student_focus: string | null; has_feedback: boolean; student: { full_name: string; program: string; cohort: string };
  feedback_at?: string | null; feedback_source?: string | null; notetaker?: boolean; notes?: string | null; has_draft?: boolean; rated?: boolean };

type Stage = { k: string; t: string; s: "d" | "n" | "x" | "" };
const ago = (ms: number) => { const m = Math.max(0, Math.round(ms / 60e3)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };

/** Where one mock is, after the call: Interviewed → Note-taker → Transcript → Scorecard → Sent → Rated. */
function stages(r: Row, now: number): { steps: Stage[]; line: string } {
  const end = Date.parse(r.scheduled_at) + r.duration_min * 60e3;
  if (r.status.startsWith("no_show")) return { steps: [{ k: "i", t: r.status === "no_show_student" ? "Student didn't come" : "Marked no-show", s: "x" }], line: "No feedback needed." };
  const held = now >= end;
  const live = !held && now >= Date.parse(r.scheduled_at);
  const notes = r.notes ?? null;
  const steps: Stage[] = [
    { k: "i", t: live ? "In the call" : "Interviewed", s: held ? "d" : live ? "n" : "" },
    { k: "b", t: r.notetaker ? "Note-taker joined" : "No note-taker", s: r.notetaker ? (held ? "d" : "") : held ? "x" : "" },
    { k: "t", t: notes === "ready" ? "Transcript ready" : notes === "processing" ? "Transcribing" : notes === "failed" ? "Transcript failed" : notes === "uploaded" ? "Recording in" : "Transcript", s: notes === "ready" ? "d" : notes === "failed" ? "x" : held && r.notetaker ? "n" : "" },
    { k: "s", t: r.has_feedback ? "Scorecard sent" : r.has_draft ? "Scorecard filled in, check it" : "Scorecard", s: r.has_feedback ? "d" : held && (r.has_draft || notes === "failed" || !r.notetaker) ? "n" : "" },
    { k: "r", t: r.rated ? "Student rated it" : "Student rating", s: r.rated ? "d" : r.has_feedback ? "n" : "" },
  ];
  const fbLate = r.feedback_at ? Date.parse(r.feedback_at) - end : 0;
  const line = !held ? (live ? "Happening now." : "Not started yet.")
    : r.has_feedback ? `You sent feedback ${ago(fbLate)} after the call${r.feedback_source === "ai" ? ", as the AI filled it" : r.feedback_source === "ai_edited" ? ", after editing the AI draft" : r.feedback_source === "dictation" ? ", by dictation" : ""}.${r.rated ? "" : " Waiting for the student's rating."}`
    : r.has_draft ? `Waiting on you for ${ago(now - end)}. The scorecard is already filled in from the call.`
    : notes === "processing" ? "The note-taker is transcribing. Your scorecard will be filled in within a few minutes."
    : notes === "failed" ? `Waiting on you for ${ago(now - end)}. The transcript failed, so fill the form or dictate it.`
    : r.notetaker ? "Waiting for the note-taker's recording. It's usually ready 5–15 minutes after the call."
    : `Waiting on you for ${ago(now - end)}. No note-taker was in this call, so dictate or type the form.`;
  return { steps, line };
}

const TABS = [["review", "Feedback due"], ["upcoming", "Coming up"], ["done", "Done"]] as const;

export default async function Mocks({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const sp = await searchParams;
  const { supabase } = await requireInterviewer();
  const { data } = await supabase.rpc("interviewer_sessions");
  const rows = (data ?? []) as Row[];
  const now = Date.now();
  const groups = {
    review: rows.filter((r) => !r.has_feedback && Date.parse(r.scheduled_at) < now && ["scheduled", "completed"].includes(r.status)),
    upcoming: rows.filter((r) => r.status === "scheduled" && Date.parse(r.scheduled_at) >= now).reverse(),
    done: rows.filter((r) => r.has_feedback || r.status.startsWith("no_show")),
  };
  const tab = (TABS.find(([k]) => k === sp.tab)?.[0] ?? (groups.review.length ? "review" : "upcoming")) as keyof typeof groups;
  const list = groups[tab];
  return (
    <>
      <JobHeader crumb="Mocks" job={groups.review.length ? `${groups.review.length} scorecard${groups.review.length === 1 ? "" : "s"} to send` : "Every student has their feedback"}
        done={groups.done.length} total={groups.done.length + groups.review.length} unit="held mocks have feedback" />
      <nav className="tabs">
        {TABS.map(([k, t]) => <Link key={k} href={`/interviewer/mocks?tab=${k}`} className={`tab ${tab === k ? "on" : ""}`}>{t} <span className="count">{groups[k].length}</span></Link>)}
      </nav>
      {list.length ? (
        <div className="mlist">
          {list.map((r) => (
            <Link key={r.id} href={`/interviewer/mocks/${r.id}`} className="panel mrow">
              <Avatar name={r.student.full_name} size="sm" />
              <div className="mock-who">
                <b>{r.student.full_name}</b> <span className="muted">· {r.student.cohort}</span>
                <div className="muted">{label(FORMATS, r.format)} · {fmtDay(r.scheduled_at)}, {fmtTime(r.scheduled_at)}{r.student_focus ? ` · wants: ${r.student_focus}` : ""}</div>
                {tab !== "upcoming" && (() => { const g = stages(r, now); return (
                  <>
                    <ol className="pipe" aria-label="Where this mock is">{g.steps.map((x) => <li key={x.k} className={x.s}><i />{x.t}</li>)}</ol>
                    <div className="pipe-l">{g.line}</div>
                  </>
                ); })()}
              </div>
              {tab === "review" && (() => { const h = Math.max(0, Math.floor((now - Date.parse(r.scheduled_at) - r.duration_min * 60e3) / 3600e3)); return <span className={`wait${h >= 24 ? " late" : ""}`}>{h >= 24 ? `Waiting ${Math.floor(h / 24)}d` : `${24 - h}h left for on-time`}</span>; })()}
              <span className="btn sm secondary">{tab === "review" ? "Give feedback" : tab === "upcoming" ? "Prep" : "Open"}</span>
            </Link>
          ))}
        </div>
      ) : <div className="empty">{tab === "review" ? "✓ Inbox zero. Every student has their feedback." : tab === "upcoming" ? "Nothing booked yet. Students book from your open times." : "Finished mocks show up here."}</div>}
    </>
  );
}
