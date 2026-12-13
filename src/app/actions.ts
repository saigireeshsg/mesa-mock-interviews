"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function requestAccess(formData: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_access", {
    p_full_name: String(formData.get("full_name") ?? ""),
    p_email: String(formData.get("email") ?? ""),
    p_team_role: String(formData.get("team_role") ?? ""),
    p_note: String(formData.get("note") ?? ""),
  });
  if (error) redirect(`/?request=error&reason=${encodeURIComponent(error.message)}#request`);
  redirect("/?request=sent#request");
}
