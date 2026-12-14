import { FORMATS } from "@/lib/taxonomy";

export type Fb = {
  communication: number; structure: number; role_knowledge: number; problem_solving: number; self_presentation: number;
  strengths: string; top_fixes: string[]; verdict: "not_ready" | "almost" | "ready"; submitted_at: string;
};
export type Sess = {
  id: string; scheduled_at: string; duration_min: number; format: string; meeting_url: string | null;
  status: "scheduled" | "completed" | "no_show_student" | "no_show_interviewer" | "cancelled";
  cancel_reason: string | null; late_cancel: boolean; rated: boolean; feedback: Fb | null;
  interviewer: { full_name: string; designation: string | null; organisation: string | null; photo_url: string | null; booking_slug: string; interview_approach: string | null };
};
export type Home = {
  student: { full_name: string; roll_no: string; email: string };
  career: { target_roles: string[]; target_sectors: string[]; last_company: string | null } | null;
  cohort: { name: string; program: string; program_code: string; quota: number; used: number; window_start: string | null; window_end: string | null } | null;
  sessions: Sess[];
};
export type Match = {
  id: string; booking_slug: string; full_name: string; designation: string | null; organisation: string | null; photo_url: string | null;
  headline: string | null; kind: string; functions: string[]; formats: string[]; interview_approach: string | null;
  fit: number; met: number; next_slot: string | null; open_count: number;
};

export const SKILLS = [
  ["communication", "Communication"], ["structure", "Structure"], ["role_knowledge", "Role knowledge"],
  ["problem_solving", "Problem solving"], ["self_presentation", "Presence"],
] as const;
export const VERDICT = { ready: "Ready", almost: "Almost there", not_ready: "Not ready yet" } as const;
export const fmtName = (k: string) => FORMATS.find(([v]) => v === k)?.[1] ?? k.replace(/_/g, " ");
export const avgOf = (f: Fb) => (f.communication + f.structure + f.role_knowledge + f.problem_solving + f.self_presentation) / 5;
