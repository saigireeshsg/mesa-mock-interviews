"use server";

import { redirect } from "next/navigation";
import { passwordProblem } from "@/lib/password";
import { getSessionUser } from "@/lib/auth";

export async function setNewPassword(formData: FormData) {
  const pw = String(formData.get("password") ?? "");
  const problem = passwordProblem(pw, String(formData.get("confirm") ?? ""));
  if (problem) redirect(`/reset?error=${encodeURIComponent(problem)}`);
  const { supabase, user, role } = await getSessionUser();
  if (!user) redirect("/?role=interviewer&error=link");
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) redirect(`/reset?error=${encodeURIComponent("Could not save that password. Try a different one.")}`);
  redirect(role === "admin" ? "/admin" : role === "student" ? "/student" : "/interviewer");
}
