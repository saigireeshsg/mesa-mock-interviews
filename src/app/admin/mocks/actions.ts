"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { sentence } from "@/lib/profile-payload";
import { cancelBot, upgradeToOpenMeet } from "@/lib/recall";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (id: string, q: Record<string, string>) => redirect(`/admin/mocks/${id}?${new URLSearchParams(q)}`);

export async function adminCancel(f: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(f, "session");
  const { error } = await supabase.rpc("cancel_session", { p_session: id, p_reason: str(f, "reason") || "Cancelled by placement team" });
  if (!error) await cancelBot(id).catch(() => {});
  revalidatePath("/admin", "layout");
  back(id, error ? { error: sentence(error.message) } : { ok: "Cancelled. The time is open again." });
}

export async function adminMark(f: FormData) {
  const { supabase } = await requireAdmin();
  const id = str(f, "session");
  const status = str(f, "status");
  if (!["no_show_student", "no_show_interviewer", "completed"].includes(status)) back(id, { error: "Unknown status" });
  const { error } = await supabase.rpc("mark_session", { p_session: id, p_status: status });
  revalidatePath("/admin", "layout");
  back(id, error ? { error: sentence(error.message) } : { ok: "Updated." });
}

export async function adminResume(f: FormData) {
  const { supabase } = await requireAdmin();
  const { data } = await supabase.storage.from("resumes").createSignedUrl(str(f, "path"), 300);
  redirect(data?.signedUrl ?? `/admin/mocks/${str(f, "session")}?error=Could%20not%20open%20the%20resume`);
}

export async function adminOpenMeet(f: FormData) {
  await requireAdmin();
  const id = str(f, "session");
  let msg: Record<string, string>;
  try {
    const url = await upgradeToOpenMeet(id);
    msg = url ? { ok: "New open Meet link sent to both calendars. Nobody needs to be admitted." }
      : { error: "Google refused an open Meet. Enable the Google Meet API in Google Cloud, then try again." };
  } catch (e) { msg = { error: (e as Error).message }; }
  revalidatePath("/admin", "layout");
  back(id, msg);
}
