import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { authUrl, googleConfigured, GMAIL_SEND } from "@/lib/google";

export async function GET(req: Request) {
  const { user, role } = await getSessionUser();
  const origin = new URL(req.url).origin;
  if (!user || (role !== "admin" && role !== "leadership" && role !== "interviewer" && role !== "student")) return NextResponse.redirect(new URL("/", origin));
  if (!googleConfigured()) return NextResponse.redirect(new URL(`${role === "interviewer" ? "/interviewer" : role === "student" ? "/student/profile" : "/admin/settings"}?error=google_not_configured`, origin));
  const state = randomBytes(24).toString("base64url");
  const mail = role === "admin" && new URL(req.url).searchParams.get("mail") === "1";
  const res = NextResponse.redirect(authUrl(state, false, mail ? [GMAIL_SEND] : []));
  const opts = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/google", maxAge: 600 };
  res.cookies.set("g_oauth_state", state, opts);
  res.cookies.set("g_oauth_mode", "connect", opts);
  return res;
}
