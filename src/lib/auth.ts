import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Role = "admin" | "student" | "interviewer" | "leadership";

/** Signed-in user and role, or null. Uses getUser() so the token is verified by Supabase Auth. */
export async function getSessionUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, role: null as Role | null, name: null as string | null };
  const { data: profile } = await supabase.from("profiles").select("role, full_name").eq("id", user.id).maybeSingle();
  return { supabase, user, role: (profile?.role ?? null) as Role | null, name: (profile?.full_name ?? null) as string | null };
}

/** Gate for the interviewer portal. RPCs check the same thing again in the database. */
export async function requireInterviewer() {
  const s = await getSessionUser();
  if (!s.user) redirect("/?role=interviewer");
  if (s.role !== "interviewer") redirect("/?role=interviewer&error=not_interviewer");
  return s as typeof s & { user: NonNullable<typeof s.user> };
}

/** Gate for the student portal. RPCs check the same thing again in the database. */
export async function requireStudent() {
  const s = await getSessionUser();
  if (!s.user) redirect("/?role=student");
  if (s.role !== "student") redirect("/?role=student&error=not_student");
  return s as typeof s & { user: NonNullable<typeof s.user> };
}

/** Gate for every admin page and action. The database enforces the same rule again through RLS. */
export async function requireAdmin() {
  const s = await getSessionUser();
  if (!s.user) redirect("/?role=placement");
  if (s.role !== "admin") redirect("/?role=placement&error=not_admin");
  return s as typeof s & { user: NonNullable<typeof s.user> };
}
