import "server-only";
import { origin } from "@/lib/mcp/oauth";

export const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id",
  "access-control-expose-headers": "www-authenticate, mcp-session-id",
};
export const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS, ...extra } });
export const preflight = () => new Response(null, { status: 204, headers: CORS });

export function resourceMetadata(req: Request) {
  const o = origin(req);
  return { resource: `${o}/api/mcp`, authorization_servers: [o], scopes_supported: ["admin"], bearer_methods_supported: ["header"], resource_name: "Mesa placement admin" };
}

export function authServerMetadata(req: Request) {
  const o = origin(req);
  return {
    issuer: o,
    authorization_endpoint: `${o}/admin/claude/authorize`,
    token_endpoint: `${o}/api/oauth/token`,
    registration_endpoint: `${o}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: ["admin"],
  };
}
