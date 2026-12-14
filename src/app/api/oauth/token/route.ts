import { json, preflight } from "@/lib/mcp/http";
import { exchangeCode, refresh } from "@/lib/mcp/oauth";

/** Token endpoint: authorization_code (+PKCE) and refresh_token (rotating). */
export async function POST(req: Request) {
  const type = req.headers.get("content-type") ?? "";
  const raw = type.includes("application/json")
    ? Object.fromEntries(Object.entries(await req.json().catch(() => ({}))).map(([k, v]) => [k, String(v)]))
    : Object.fromEntries(new URLSearchParams(await req.text()));
  let clientId = raw.client_id ?? "";
  const basic = req.headers.get("authorization")?.match(/^Basic\s+(.+)$/i);
  if (!clientId && basic) clientId = decodeURIComponent(Buffer.from(basic[1], "base64").toString().split(":")[0] ?? "");

  const out = raw.grant_type === "authorization_code"
    ? await exchangeCode({ code: raw.code ?? "", verifier: raw.code_verifier ?? "", clientId, redirectUri: raw.redirect_uri ?? "" })
    : raw.grant_type === "refresh_token"
      ? await refresh({ token: raw.refresh_token ?? "", clientId })
      : { error: "unsupported_grant_type", error_description: "Use authorization_code or refresh_token" };
  return json(out, "error" in out ? 400 : 200);
}
export const OPTIONS = preflight;
