import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { createServiceClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

/**
 * OAuth 2.1 for the Claude connector (authorization code + PKCE, dynamic client registration).
 * Tokens are random strings; only their SHA-256 is stored. They map to one admin's auth user id,
 * and every tool call is re-checked in the database (mcp_rpc refuses anyone who is no longer an admin).
 */
export const ACCESS_TTL_S = 60 * 60 * 24;          // 1 day
export const REFRESH_TTL_S = 60 * 60 * 24 * 30;    // 30 days
export const CODE_TTL_S = 60 * 10;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (prefix = "") => prefix + randomBytes(32).toString("base64url");
const s256 = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/** Public origin for metadata. Uses the request's own host so previews work too. */
export function origin(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return env.siteUrl();
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function registerClient(name: string | null, redirectUris: string[]) {
  const clientId = randomToken("mcpc_");
  const { error } = await createServiceClient().from("mcp_clients").insert({ client_id: clientId, client_name: name, redirect_uris: redirectUris });
  if (error) throw new Error(error.message);
  return clientId;
}

export async function getClient(clientId: string) {
  const { data } = await createServiceClient().from("mcp_clients").select("client_id, client_name, redirect_uris").eq("client_id", clientId).maybeSingle();
  return data as { client_id: string; client_name: string | null; redirect_uris: string[] } | null;
}

export async function createCode(p: { clientId: string; userId: string; redirectUri: string; challenge: string }) {
  const code = randomToken("mcpk_");
  const { error } = await createServiceClient().from("mcp_codes").insert({
    code_hash: sha256(code), client_id: p.clientId, user_id: p.userId, redirect_uri: p.redirectUri, code_challenge: p.challenge,
    expires_at: new Date(Date.now() + CODE_TTL_S * 1000).toISOString(),
  });
  if (error) throw new Error(error.message);
  return code;
}

async function issuePair(userId: string, clientId: string) {
  const access = randomToken("mcpa_"), refresh = randomToken("mcpr_");
  const now = Date.now();
  const { error } = await createServiceClient().from("mcp_tokens").insert([
    { token_hash: sha256(access), kind: "access", user_id: userId, client_id: clientId, expires_at: new Date(now + ACCESS_TTL_S * 1000).toISOString() },
    { token_hash: sha256(refresh), kind: "refresh", user_id: userId, client_id: clientId, expires_at: new Date(now + REFRESH_TTL_S * 1000).toISOString() },
  ]);
  if (error) throw new Error(error.message);
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: "admin" };
}

type Fail = { error: string; error_description: string };
const fail = (error: string, error_description: string): Fail => ({ error, error_description });

export async function exchangeCode(p: { code: string; verifier: string; clientId: string; redirectUri: string }) {
  const svc = createServiceClient();
  // single use: mark used in the same statement that reads it
  const { data: row } = await svc.from("mcp_codes").update({ used_at: new Date().toISOString() })
    .eq("code_hash", sha256(p.code)).is("used_at", null).select().maybeSingle();
  if (!row) return fail("invalid_grant", "Code is unknown or already used");
  if (Date.parse(row.expires_at) < Date.now()) return fail("invalid_grant", "Code expired");
  if (row.client_id !== p.clientId) return fail("invalid_grant", "Code was issued to another client");
  if (p.redirectUri && row.redirect_uri !== p.redirectUri) return fail("invalid_grant", "redirect_uri does not match");
  if (!p.verifier || s256(p.verifier) !== row.code_challenge) return fail("invalid_grant", "PKCE check failed");
  return issuePair(row.user_id, row.client_id);
}

export async function refresh(p: { token: string; clientId: string }) {
  const svc = createServiceClient();
  const { data: row } = await svc.from("mcp_tokens").update({ revoked_at: new Date().toISOString() })
    .eq("token_hash", sha256(p.token)).eq("kind", "refresh").is("revoked_at", null).select().maybeSingle();
  if (!row) return fail("invalid_grant", "Refresh token is unknown or revoked");
  if (row.expires_at && Date.parse(row.expires_at) < Date.now()) return fail("invalid_grant", "Refresh token expired");
  if (p.clientId && row.client_id !== p.clientId) return fail("invalid_grant", "Token was issued to another client");
  return issuePair(row.user_id, row.client_id);
}

/** Bearer token -> admin user id, or null. Personal tokens (for Claude Code) never expire until revoked. */
export async function verifyBearer(header: string | null) {
  const m = header?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const svc = createServiceClient();
  const { data: row } = await svc.from("mcp_tokens").select("token_hash, user_id, kind, expires_at, revoked_at, last_used_at")
    .eq("token_hash", sha256(m[1])).in("kind", ["access", "personal"]).maybeSingle();
  if (!row || row.revoked_at || (row.expires_at && Date.parse(row.expires_at) < Date.now())) return null;
  if (!row.last_used_at || Date.now() - Date.parse(row.last_used_at) > 5 * 60e3) {
    await svc.from("mcp_tokens").update({ last_used_at: new Date().toISOString() }).eq("token_hash", row.token_hash);
  }
  return row.user_id as string;
}

export async function createPersonalToken(userId: string, label: string) {
  const token = randomToken("mesa_");
  const { error } = await createServiceClient().from("mcp_tokens").insert({ token_hash: sha256(token), kind: "personal", user_id: userId, label });
  if (error) throw new Error(error.message);
  return token;
}

/** Whether this admin has Claude connected (a live OAuth grant or a personal token). */
export async function claudeConnected(userId: string) {
  const { count } = await createServiceClient().from("mcp_tokens").select("token_hash", { count: "exact", head: true })
    .eq("user_id", userId).in("kind", ["refresh", "personal"]).is("revoked_at", null)
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);
  return (count ?? 0) > 0;
}
