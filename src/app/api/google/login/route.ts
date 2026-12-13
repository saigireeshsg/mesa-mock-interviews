import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authUrl, googleConfigured } from "@/lib/google";

/** "Continue with Google": one consent signs the person in and connects their calendar. */
export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  if (!googleConfigured()) return NextResponse.redirect(new URL("/?role=interviewer&error=google_off", origin));
  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(authUrl(state));
  const opts = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/api/google", maxAge: 600 };
  res.cookies.set("g_oauth_state", state, opts);
  res.cookies.set("g_oauth_mode", "login", opts);
  return res;
}
