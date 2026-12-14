import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { claudeConnected } from "@/lib/mcp/oauth";

export type SetupState = {
  calendar: string | null; // connected Google email
  interviewers: { total: number; active: number; waiting: number };
  students: { total: number; signedIn: number };
  claude: boolean;
  done: number; total: number;
};

/** The one-time jobs of the placement team, and how far along they are. Cheap enough to run on every admin page. */
export async function setupState(supabase: SupabaseClient, userId: string): Promise<SetupState> {
  const [{ data: conn }, { data: ivs }, { data: sts }, claude] = await Promise.all([
    supabase.rpc("my_calendar_connection").maybeSingle<{ google_email: string }>(),
    supabase.from("interviewers").select("status"),
    supabase.from("students").select("user_id"),
    claudeConnected(userId).catch(() => false),
  ]);
  const iv = ivs ?? [];
  const st = sts ?? [];
  const s: Omit<SetupState, "done" | "total"> = {
    calendar: conn?.google_email ?? null,
    interviewers: { total: iv.length, active: iv.filter((i) => i.status === "active").length, waiting: iv.filter((i) => ["profile_complete", "pending_approval"].includes(i.status)).length },
    students: { total: st.length, signedIn: st.filter((x) => x.user_id).length },
    claude,
  };
  const flags = [Boolean(s.calendar), s.interviewers.active > 0, s.students.total > 0, s.students.total > 0 && s.students.signedIn / s.students.total >= 0.8, s.claude];
  return { ...s, done: flags.filter(Boolean).length, total: flags.length };
}
