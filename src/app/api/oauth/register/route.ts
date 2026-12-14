import { json, preflight } from "@/lib/mcp/http";
import { registerClient } from "@/lib/mcp/oauth";

/** Dynamic client registration (RFC 7591). Claude registers itself here the first time an admin connects. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as { redirect_uris?: unknown; client_name?: unknown } | null;
  const uris = Array.isArray(body?.redirect_uris) ? body!.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  const ok = (u: string) => {
    try {
      const x = new URL(u);
      return x.protocol === "https:" || (x.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(x.hostname));
    } catch { return false; }
  };
  if (!uris.length || !uris.every(ok)) return json({ error: "invalid_redirect_uri", error_description: "redirect_uris must be https (or http on localhost)" }, 400);
  const name = typeof body?.client_name === "string" ? body.client_name.slice(0, 100) : null;
  const clientId = await registerClient(name, uris.slice(0, 10));
  return json({
    client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris,
    token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"],
  }, 201);
}
export const OPTIONS = preflight;
