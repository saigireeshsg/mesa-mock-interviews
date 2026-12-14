import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { OrgLogo, type Orgs } from "@/components/org-logo";
import { fmtDay, fmtTime } from "@/lib/time";
import type { Iv } from "@/lib/target";
import { fmtName } from "./data";

/** One interviewer, with the companies behind them as logos and, when targeted, why they fit. */
export function IvCard({ x, orgs, why, href }: { x: Iv; orgs: Orgs; why?: string[]; href?: string }) {
  const cos = [x.organisation, ...x.past_companies].filter(Boolean).filter((c, i, a) => a.indexOf(c) === i) as string[];
  return (
    <Link href={href ?? `/student/book/${x.booking_slug}`} className={`mcard${why?.length ? " targeted" : ""}`}>
      <div className="mcard-top">
        <Avatar name={x.full_name} src={x.photo_url} size="md" />
        <div style={{ minWidth: 0 }}>
          <div className="mcard-name">{x.full_name}</div>
          <div className="muted mcard-role">{[x.designation, x.organisation].filter(Boolean).join(" at ")}{x.years_experience ? ` · ${x.years_experience} yrs` : ""}</div>
        </div>
      </div>
      {cos.length > 0 && (
        <div className="logos" aria-label={`Worked at ${cos.join(", ")}`}>
          {cos.slice(0, 5).map((c) => <span key={c} className="logo-chip"><OrgLogo name={c} orgs={orgs} size={18} /><span>{c}</span></span>)}
          {cos.length > 5 && <span className="logo-chip more">+{cos.length - 5}</span>}
        </div>
      )}
      {why?.length ? <ul className="why">{why.map((w) => <li key={w}>✓ {w}</li>)}</ul> : x.headline && <p className="mcard-head">{x.headline}</p>}
      <div className="mcard-tags">
        {x.kind === "coach" && <span className="tag">Mesa coach</span>}
        {x.met > 0 && <span className="tag">You did {x.met} with them</span>}
        {x.formats.slice(0, 3).map((f) => <span key={f} className="chip">{fmtName(f)}</span>)}
      </div>
      <div className="mcard-foot">
        {x.next_slot ? <span><b>Next:</b> {fmtDay(x.next_slot)}, {fmtTime(x.next_slot)}</span> : <span className="muted">No open times right now</span>}
        <span className="go">See times →</span>
      </div>
    </Link>
  );
}

export async function orgsFor(supabase: { from: (t: string) => any }, ivs: Iv[], extra: string[] = []) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const names = [...new Set([...ivs.flatMap((x) => [x.organisation, ...x.past_companies]), ...extra].filter(Boolean))] as string[];
  if (!names.length) return {} as Orgs;
  const { data } = await supabase.from("organizations").select("name, domain, logo_url").in("name", names);
  return Object.fromEntries(((data ?? []) as { name: string; domain: string | null; logo_url: string | null }[]).map((o) => [o.name, { domain: o.domain, logo_url: o.logo_url }])) as Orgs;
}
