import Link from "next/link";
import { requireInterviewer } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { fmtDay, fmtTime } from "@/lib/time";
import { FORMATS, label } from "@/lib/taxonomy";

export const metadata = { title: "Mocks · Mesa Mock Interviews" };

type Row = { id: string; scheduled_at: string; duration_min: number; format: string; status: string; meeting_url: string | null;
  student_focus: string | null; has_feedback: boolean; student: { full_name: string; program: string; cohort: string } };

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
      <div className="head"><div><div className="crumb">Your mocks</div><h1>Mocks</h1></div></div>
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
              </div>
              <span className="btn sm secondary">{tab === "review" ? "Give feedback" : tab === "upcoming" ? "Prep" : "Open"}</span>
            </Link>
          ))}
        </div>
      ) : <div className="empty">{tab === "review" ? "No feedback due. Nice." : tab === "upcoming" ? "Nothing booked yet. Students book from your open times." : "Finished mocks show up here."}</div>}
    </>
  );
}
