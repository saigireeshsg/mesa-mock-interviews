import { requireAdmin } from "@/lib/auth";
import { getClient } from "@/lib/mcp/oauth";
import { allowClaude, denyClaude } from "../actions";

type SP = { client_id?: string; redirect_uri?: string; code_challenge?: string; code_challenge_method?: string; state?: string; response_type?: string };

/** OAuth consent: Claude asks to act as this admin. */
export default async function Authorize({ searchParams }: { searchParams: Promise<SP> }) {
  const { user, name } = await requireAdmin();
  const sp = await searchParams;
  const client = sp.client_id ? await getClient(sp.client_id) : null;
  const problem = !client ? "This connection request is from an app we do not know. Start again from Claude."
    : !sp.redirect_uri || !client.redirect_uris.includes(sp.redirect_uri) ? "The return address does not match the app that registered."
    : sp.response_type !== "code" || !sp.code_challenge || (sp.code_challenge_method ?? "S256") !== "S256" ? "The request is missing its security check (PKCE). Start again from Claude."
    : null;
  return (
    <div style={{ maxWidth: 520, margin: "40px auto" }}>
      <div className="panel">
        <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Connect {client?.client_name || "Claude"} to Mesa?</h1>
        {problem ? <div className="alert err" style={{ marginBottom: 0 }}>{problem}</div> : (
          <>
            <p className="muted" style={{ marginTop: 0 }}>
              It will act as <b>{name ?? user.email}</b> (placement admin). It can read every mock, student and interviewer, and it can book,
              move, cancel and mark mocks, change interviewer status, and undo changes. Every change it makes shows in the history on the
              Connect Claude page, tagged Claude, and can be undone.
            </p>
            <p className="muted">You can remove its access any time from Connect Claude.</p>
            <div className="row" style={{ marginTop: 16 }}>
              <form action={allowClaude}>
                {(["client_id", "redirect_uri", "code_challenge", "state"] as const).map((k) => <input key={k} type="hidden" name={k} value={sp[k] ?? ""} />)}
                <button className="btn">Allow</button>
              </form>
              <form action={denyClaude}>
                {(["client_id", "redirect_uri", "state"] as const).map((k) => <input key={k} type="hidden" name={k} value={sp[k] ?? ""} />)}
                <button className="btn secondary">Not now</button>
              </form>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
