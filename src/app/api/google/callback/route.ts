import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { encrypt, exchangeCode, GOOGLE_SCOPES } from "@/lib/google";
import { createServiceClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const hasCalendar = (scope: string) => scope.includes(GOOGLE_SCOPES[2]) && scope.includes(GOOGLE_SCOPES[3]);

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const mode = req.cookies.get("g_oauth_mode")?.value;
  const login = mode === "login" || mode === "login_student";
  const go = (path: string) => {
    const r = NextResponse.redirect(new URL(path, url.origin));
    r.cookies.delete({ name: "g_oauth_state", path: "/api/google" });
    r.cookies.delete({ name: "g_oauth_mode", path: "/api/google" });
    return r;
  };
  const state = url.searchParams.get("state");
  const stateOk = Boolean(state) && state === req.cookies.get("g_oauth_state")?.value;

  // ---- sign in with Google ----
  if (login) {
    const fail = (e: string) => go(`/?role=${mode === "login_student" ? "student" : "interviewer"}&error=${e}`);
    if (url.searchParams.get("error")) return fail("google_denied");
    if (!stateOk) return fail("google_state");
    try {
      const t = await exchangeCode(url.searchParams.get("code") ?? "");
      const email = t.email?.toLowerCase();
      if (!email || !t.emailVerified) return fail("google_unverified");
      const svc = createServiceClient();
      // Only people the placement team already added can get in this way.
      const [{ data: iv }, { data: stu }, { data: staff }] = await Promise.all([
        svc.from("interviewers").select("id, user_id").eq("email", email).maybeSingle(),
        svc.from("students").select("id, user_id").eq("email", email).maybeSingle(),
        svc.from("profiles").select("id, role").eq("email", email).maybeSingle(),
      ]);
      if (!iv && !stu && staff?.role !== "admin") return fail("google_unknown");
      const needsLogin = (iv && !iv.user_id) || (stu && !stu.user_id);
      if (needsLogin && !staff) {
        const { error } = await svc.auth.admin.createUser({ email, email_confirm: true });
        if (error && !/already/i.test(error.message)) return fail("google_exchange");
      }
      const { data: link, error: lErr } = await svc.auth.admin.generateLink({ type: "magiclink", email });
      if (lErr || !link.properties?.hashed_token) return fail("google_exchange");
      const supabase = await createClient();
      const { data: s, error: vErr } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: link.properties.hashed_token });
      if (vErr || !s.user) return fail("google_exchange");
      if ((iv || stu) && t.refresh_token && hasCalendar(t.scope)) {
        await svc.from("calendar_connections").upsert({
          user_id: s.user.id, google_email: email, refresh_token_encrypted: encrypt(t.refresh_token),
          scopes: t.scope, connected_at: new Date().toISOString(),
        });
      }
      const { data: prof } = await svc.from("profiles").select("role").eq("id", s.user.id).maybeSingle();
      const r = prof?.role ?? staff?.role;
      return go(r === "admin" ? "/admin" : r === "student" ? "/student" : "/interviewer");
    } catch {
      return fail("google_exchange");
    }
  }

  // ---- connect calendar for someone already signed in ----
  const { user, role } = await getSessionUser();
  if (!user) return go("/");
  const home = role === "interviewer" ? "/interviewer" : role === "student" ? "/student/profile" : "/admin/settings";
  if (url.searchParams.get("error")) return go(`${home}?error=google_denied`);
  if (!stateOk) return go(`${home}?error=google_state`);
  try {
    const t = await exchangeCode(url.searchParams.get("code") ?? "");
    if (!t.refresh_token) return go(`${home}?error=google_no_refresh`);
    if (!hasCalendar(t.scope)) return go(`${home}?error=google_scope`);
    await createServiceClient().from("calendar_connections").upsert({
      user_id: user.id, google_email: t.email ?? "unknown", refresh_token_encrypted: encrypt(t.refresh_token),
      scopes: t.scope, connected_at: new Date().toISOString(),
    });
    return go(`${home}?ok=calendar_connected`);
  } catch {
    return go(`${home}?error=google_exchange`);
  }
}
