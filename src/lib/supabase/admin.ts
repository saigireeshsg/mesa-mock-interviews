import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/**
 * Secret-key client. Bypasses RLS, so keep it to: auth invites, the staff-invite lookup at sign-in,
 * and calendar token storage (a table no API role can read). Never use it for app data an admin edits.
 */
export function createServiceClient() {
  return createClient(env.supabaseUrl(), env.secretKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createAuthAdmin() {
  return createServiceClient().auth.admin;
}
