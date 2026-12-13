import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Secret-key client. Bypasses RLS, so it is used for exactly one thing: sending auth invites.
 * Never use it to read or write application data.
 */
export function createAuthAdmin() {
  return createClient(env.supabaseUrl(), env.secretKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  }).auth.admin;
}
