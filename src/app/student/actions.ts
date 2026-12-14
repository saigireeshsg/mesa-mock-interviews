"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireStudent } from "@/lib/auth";
import { sentence } from "@/lib/profile-payload";
import { cancelBot } from "@/lib/recall";

export async function rateMock(f: FormData) {
  const { supabase } = await requireStudent();
  const back = String(f.get("back") ?? "/student/mocks");
  const n = (k: string) => Math.min(5, Math.max(1, Number(f.get(k)) || 0));
  const { error } = await supabase.from("student_ratings").insert({
    session_id: String(f.get("session")), interviewer_rating: n("rating"), usefulness: n("useful"),
    comment: String(f.get("comment") ?? "").trim() || null,
  });
  revalidatePath("/student", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${error ? `error=${encodeURIComponent(sentence(error.message))}` : "ok=Thanks, that helps the placement team."}`);
}

export async function cancelMock(f: FormData) {
  const { supabase } = await requireStudent();
  const reason = String(f.get("reason") ?? "").trim();
  const { error } = await supabase.rpc("cancel_session", { p_session: String(f.get("session")), p_reason: reason || "Student cancelled" });
  if (!error) await cancelBot(String(f.get("session"))).catch(() => {});
  revalidatePath("/student", "layout");
  redirect(`/student/mocks?${error ? `error=${encodeURIComponent(sentence(error.message))}` : "ok=Cancelled. The slot is open for someone else now."}`);
}
