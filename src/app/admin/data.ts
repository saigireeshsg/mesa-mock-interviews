export type M = { useful: number; booked: number; held: number; show_rate: number | null; ontime_rate: number | null; useful_rate: number | null };
export type Today = {
  week: M; last_week: M;
  feedback_overdue: { id: string; scheduled_at: string; student: string; interviewer: string; hours: number }[];
  awaiting: { id: string; full_name: string; status: string; since: string }[];
  no_slots: { id: string; full_name: string }[];
  idle_count: number;
  idle: { id: string; full_name: string; cohort: string; last_at: string | null }[];
  today: { id: string; scheduled_at: string; student: string; interviewer: string; meeting_url: string | null }[];
};
export type AdminMock = {
  id: string; scheduled_at: string; duration_min: number; format: string; status: string; meeting_url: string | null; has_focus: boolean;
  student: string; cohort: string; interviewer: string; notes: string | null; has_feedback: boolean; rated: boolean; verdict: string | null;
};
export const VERDICT: Record<string, string> = { ready: "Ready", almost: "Almost there", not_ready: "Not ready yet" };
export const ago = (iso: string | null) => {
  if (!iso) return "never";
  const d = Math.round((Date.now() - Date.parse(iso)) / 86400e3);
  return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
