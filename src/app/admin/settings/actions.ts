"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { disconnect } from "@/lib/google";

export async function disconnectCalendar() {
  const { user } = await requireAdmin();
  await disconnect(user.id);
  redirect("/admin/settings?ok=calendar_disconnected");
}
