import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { Avatar } from "@/components/avatar";
import { Tabs } from "@/components/tabs";
import { FORMATS, FUNCTIONS, KINDS, STATUSES, label } from "@/lib/taxonomy";

type SP = { q?: string; fn?: string; format?: string; company?: string; on?: string; tab?: string };

type Row = {
  interviewer_id: string; full_name: string; organisation: string | null; kind: string; is_internal: boolean;
  has_login: boolean; upcoming: number; status: string; functions: string[]; formats: string[]; sessions_done: number;
  no_shows: number; avg_rating: number | null; last_asked_at: string | null; sessions_this_month: number;
  max_sessions_per_month: number; open_slots_in_window: number;
};
type Profile = {
  id: string; email: string; photo_url: string | null; headline: string | null; designation: string | null;
  organisation: string | null; years_experience: number | null; target_companies: string[]; past_companies: string[];
  onboarded_at: string | null;
};

const GROUPS: Record<string, (s: string) => boolean> = {
  all: () => true,
  active: (s) => s === "active",
  onboarding: (s) => ["invited", "pending_approval", "profile_complete"].includes(s),
  paused: (s) => ["paused", "offboarded"].includes(s),
};

function istDay(d: string) {
  const from = new Date(`${d}T00:00:00+05:30`);
  return { from: from.toISOString(), to: new Date(from.getTime() + 86_400_000).toISOString() };
}

export default async function Interviewers({ searchParams }: { searchParams: Promise<SP> }) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const tab = sp.tab && GROUPS[sp.tab] ? sp.tab : "all";
  const window = sp.on ? istDay(sp.on) : null;

  const [{ data, error }, { data: profiles }, { data: links }] = await Promise.all([
    supabase.rpc("search_interviewers", {
      p_function: sp.fn || null, p_format: sp.format || null,
      p_from: window?.from ?? null, p_to: window?.to ?? null, p_program: null, p_include_inactive: true,
    }),
    supabase.from("interviewers").select("id, email, photo_url, headline, designation, organisation, years_experience, target_companies, past_companies, onboarded_at"),
    supabase.from("interviewer_onboarding_links").select("interviewer_id, expires_at, submitted_at").order("created_at", { ascending: false }),
  ]);

  const prof = new Map(((profiles ?? []) as Profile[]).map((p) => [p.id, p]));
  const linkOf = new Map<string, { expires_at: string; submitted_at: string | null }>();
  (links ?? []).forEach((l) => { if (!linkOf.has(l.interviewer_id)) linkOf.set(l.interviewer_id, l); });

  const q = (sp.q ?? "").toLowerCase();
  const company = (sp.company ?? "").toLowerCase();
  const base = ((data ?? []) as Row[]).filter((r) => {
    const p = prof.get(r.interviewer_id);
    return (!q || [r.full_name, r.organisation ?? "", p?.email ?? "", p?.headline ?? ""].some((s) => s.toLowerCase().includes(q)))
      && (!company || [...(p?.target_companies ?? []), ...(p?.past_companies ?? []), r.organisation ?? ""].some((c) => c.toLowerCase().includes(company)));
  });
  const rows = base.filter((r) => GROUPS[tab](r.status));
  const count = (k: string) => base.filter((r) => GROUPS[k](r.status)).length;
  const filtered = !!(sp.q || sp.fn || sp.format || sp.company || sp.on);
  const keep = new URLSearchParams(Object.entries(sp).filter(([k, v]) => k !== "tab" && v) as [string, string][]).toString();

  return (
    <>
      <div className="head">
        <div><div className="crumb">Workspace</div><h1>Interviewers</h1>
          <div className="muted">Everyone who runs mocks for Mesa students. Least recently asked show first.</div></div>
        <Link className="btn" href="/admin/interviewers/new">+ Add interviewer</Link>
      </div>

      {(() => {
        // Supply funnel: where interviewers drop out between being invited and being worth booking.
        const all = (data ?? []) as Row[];
        const steps: [string, number, string][] = [
          ["Invited", all.length, "/admin/interviewers"],
          ["Filled profile", all.filter((r) => prof.get(r.interviewer_id)?.onboarded_at).length, "/admin/interviewers?tab=onboarding"],
          ["Active", all.filter((r) => r.status === "active").length, "/admin/interviewers?tab=active"],
          ["Ran a mock", all.filter((r) => r.sessions_done > 0).length, "/admin/interviewers?tab=active"],
          ["Rated 4+", all.filter((r) => (r.avg_rating ?? 0) >= 4).length, "/admin/interviewers?tab=active"],
        ];
        const cap = all.filter((r) => r.status === "active").reduce((a, r) => a + Math.max(0, r.max_sessions_per_month - r.sessions_this_month), 0);
        return (
          <>
            <div className="funnel">
              {steps.map(([l, n, href]) => <Link key={l} href={href} className="fn-step"><b>{n}</b><span>{l}</span><i style={{ width: `${all.length ? (n / all.length) * 100 : 0}%` }} /></Link>)}
            </div>
            <p className="hint" style={{ marginTop: -6 }}>Active interviewers can still take {cap} more mocks this month. Where students want more interviewers is on <Link href="/admin/readiness">Readiness</Link>.</p>
          </>
        );
      })()}

      <details className="filters-fold" open={filtered}>
      <summary className="btn secondary sm">Filter{filtered ? " (on)" : ""}</summary>
      <form className="panel filters" method="get">
        {tab !== "all" && <input type="hidden" name="tab" value={tab} />}
        <label>Search<input name="q" defaultValue={sp.q} placeholder="Name, company, email" /></label>
        <label>Function
          <select name="fn" defaultValue={sp.fn ?? ""}><option value="">Any</option>{FUNCTIONS.map((f) => <option key={f}>{f}</option>)}</select>
        </label>
        <label>Format
          <select name="format" defaultValue={sp.format ?? ""}><option value="">Any</option>{FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        </label>
        <label>Company fit<input name="company" defaultValue={sp.company} placeholder="e.g. Swiggy" /></label>
        <label>Free on<input type="date" name="on" defaultValue={sp.on} /></label>
        <div className="row">
          <button className="btn" type="submit">Filter</button>
          {filtered && <Link className="btn secondary" href={`/admin/interviewers${tab !== "all" ? `?tab=${tab}` : ""}`}>Clear</Link>}
        </div>
      </form>
      </details>

      <Tabs base={`/admin/interviewers${keep ? `?${keep}` : ""}`} current={tab}
        items={[["all", "All", count("all")], ["active", "Active", count("active")], ["onboarding", "Onboarding", count("onboarding")], ["paused", "Paused", count("paused")]]} />

      {error && <div className="alert err">{error.message}</div>}

      <div className="cards">
        {rows.map((r) => {
          const p = prof.get(r.interviewer_id);
          const link = linkOf.get(r.interviewer_id);
          const role = [p?.designation, r.organisation].filter(Boolean).join(" · ") || label(KINDS, r.kind);
          const fit = (p?.target_companies ?? []).slice(0, 3);
          const note = !p?.onboarded_at
            ? !link ? "Onboarding link not sent yet" : new Date(link.expires_at) < new Date() ? "Onboarding link expired" : "Waiting for them to fill the form"
            : r.status === "profile_complete" ? "Profile in. Review and set to Active." : null;
          return (
            <Link key={r.interviewer_id} href={`/admin/interviewers/${r.interviewer_id}`} className="ic">
              <div className="top">
                <Avatar name={r.full_name} src={p?.photo_url} size="md" />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="row" style={{ justifyContent: "space-between", flexWrap: "nowrap" }}>
                    <span className="nm">{r.full_name}</span>
                    <span className={`badge ${r.status}`}>{label(STATUSES, r.status)}</span>
                  </div>
                  <div className="sub">{role}</div>
                </div>
              </div>
              {p?.headline && <div className="sub" style={{ color: "var(--ink-2)" }}>{p.headline}</div>}
              <div className="tags">
                {fit.map((c) => <span key={c} className="tag fit">{c}</span>)}
                {r.functions.slice(0, fit.length ? 2 : 3).map((f) => <span key={f} className="tag">{f}</span>)}
                {!fit.length && !r.functions.length && <span className="hint">No expertise added yet</span>}
              </div>
              {note && <div className="note">{note}</div>}
              <div className="stats">
                <div><b>{r.sessions_done}</b><span>Mocks done</span></div>
                <div><b>{r.avg_rating ?? "–"}</b><span>Rating</span></div>
                <div><b>{window ? r.open_slots_in_window : r.upcoming}</b><span>{window ? "Open slots" : "Upcoming"}</span></div>
              </div>
            </Link>
          );
        })}
      </div>
      {!rows.length && (
        <div className="panel empty">{filtered || tab !== "all" ? "No interviewers match." : "No interviewers yet. Add your first one."}</div>
      )}
    </>
  );
}
