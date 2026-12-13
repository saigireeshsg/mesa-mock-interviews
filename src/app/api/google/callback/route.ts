import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { encrypt, exchangeCode, GOOGLE_SCOPES } from "@/lib/google";
import { createServiceClient } from "@/lib/supabase/admin";

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const { user, role } = await getSessionUser();
  const home = role === "interviewer" ? "/interviewer" : "/admin/settings";
  const back = (q: string) => {
    const r = NextResponse.redirect(new URL(`${home}?${q}`, url.origin));
    r.cookies.delete({ name: "g_oauth_state", path: "/api/google" });
    return r;
  };
  if (!user) return NextResponse.redirect(new URL("/login", url.origin));
  if (url.searchParams.get("error")) return back("error=google_denied");
  const state = url.searchParams.get("state");
  if (!state || state !== req.cookies.get("g_oauth_state")?.value) return back("error=google_state");

  try {
    const t = await exchangeCode(url.searchParams.get("code") ?? "");
    if (!t.refresh_token) return back("error=google_no_refresh");
    if (!t.scope.includes(GOOGLE_SCOPES[2]) || !t.scope.includes(GOOGLE_SCOPES[3])) return back("error=google_scope");
    await createServiceClient().from("calendar_connections").upsert({
      user_id: user.id,
      google_email: t.email ?? "unknown",
      refresh_token_encrypted: encrypt(t.refresh_token),
      scopes: t.scope,
      connected_at: new Date().toISOString(),
    });
    return back("ok=calendar_connected");
  } catch {
    return back("error=google_exchange");
  }
}
