"use client";

import { useState } from "react";

export type Org = { domain: string | null; logo_url: string | null };
export type Orgs = Record<string, Org>;

const initials = (s: string) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
/** Explicit logo first, then the site's own icon from its domain. Unknown names, or images that fail, show initials. */
export const logoSrc = (o?: Org) =>
  o?.logo_url ?? (o?.domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(o.domain)}&sz=128` : null);
const find = (orgs: Orgs, name: string) => orgs[name] ?? Object.entries(orgs).find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1];

export function OrgLogo({ name, orgs, size = 28 }: { name: string; orgs: Orgs; size?: number }) {
  const src = logoSrc(find(orgs, name));
  const [ok, setOk] = useState(true);
  return (
    <span className="org-logo" style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden>
      {src && ok
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={src} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setOk(false)} />
        : initials(name)}
    </span>
  );
}

export function OrgList({ names, orgs, sub }: { names: string[]; orgs: Orgs; sub?: (n: string) => string | undefined }) {
  const list = names.filter(Boolean);
  if (!list.length) return null;
  return (
    <ul className="org-list">
      {list.map((n) => (
        <li key={n}><OrgLogo name={n} orgs={orgs} /><span><span className="org-name">{n}</span>{sub?.(n) && <span className="hint">{sub(n)}</span>}</span></li>
      ))}
    </ul>
  );
}
