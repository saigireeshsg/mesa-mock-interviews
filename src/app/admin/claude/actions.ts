"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/admin";
import { createCode, createPersonalToken, getClient } from "@/lib/mcp/oauth";
import { TOOLS } from "@/lib/mcp/tools";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const withQuery = (uri: string, q: Record<string, string>) => {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(q)) if (v) u.searchParams.set(k, v);
  return u.toString();
};

/** The admin says yes on the consent screen: hand Claude a one-time code. */
export async function allowClaude(f: FormData) {
  const { user } = await requireAdmin();
  const client = await getClient(str(f, "client_id"));
  const redirectUri = str(f, "redirect_uri");
  if (!client || !client.redirect_uris.includes(redirectUri)) redirect("/admin/claude?error=That%20connection%20request%20is%20not%20valid");
  const code = await createCode({ clientId: client!.client_id, userId: user.id, redirectUri, challenge: str(f, "code_challenge") });
  redirect(withQuery(redirectUri, { code, state: str(f, "state") }));
}

export async function denyClaude(f: FormData) {
  await requireAdmin();
  const client = await getClient(str(f, "client_id"));
  const redirectUri = str(f, "redirect_uri");
  if (!client || !client.redirect_uris.includes(redirectUri)) redirect("/admin/claude");
  redirect(withQuery(redirectUri, { error: "access_denied", state: str(f, "state") }));
}

/** A token for Claude Code or any MCP client that takes a header. Shown once. */
export async function makeToken(f: FormData) {
  const { user } = await requireAdmin();
  const token = await createPersonalToken(user.id, str(f, "label") || "Claude Code");
  redirect(`/admin/claude?token=${encodeURIComponent(token)}#code`);
}

export async function revokeAccess(f: FormData) {
  const { user } = await requireAdmin();
  const svc = createServiceClient();
  const client = str(f, "client_id"), hash = str(f, "token_hash");
  const now = new Date().toISOString();
  if (client) await svc.from("mcp_tokens").update({ revoked_at: now }).eq("user_id", user.id).eq("client_id", client).is("revoked_at", null);
  if (hash) await svc.from("mcp_tokens").update({ revoked_at: now }).eq("user_id", user.id).eq("token_hash", hash);
  revalidatePath("/admin/claude");
  redirect("/admin/claude?ok=Access%20removed");
}

/** Undo from the history list, with the same calendar and note-taker follow-up as Claude's undo. */
export async function undoFromApp(f: FormData) {
  const { user } = await requireAdmin();
  const tool = TOOLS.find((t) => t.name === "undo_change")!;
  let q: string;
  try { await tool.run(user.id, { change_id: Number(str(f, "change")) }); q = "ok=Undone. It shows in the history, and you can undo the undo."; }
  catch (e) { q = `error=${encodeURIComponent((e as Error).message)}`; }
  revalidatePath("/admin", "layout");
  redirect(`/admin/claude?${q}#history`);
}
