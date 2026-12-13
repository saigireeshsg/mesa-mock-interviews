"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";

const LIVE = [
  ["/admin", "Overview", Icon.home],
  ["/admin/interviewers", "Interviewers", Icon.users],
  ["/admin/access", "Access requests", Icon.key],
  ["/admin/settings", "Calendar", Icon.calendar],
] as const;
const SOON = [["Programs & cohorts", Icon.layers], ["Students", Icon.grad], ["Sessions", Icon.clock], ["Payouts", Icon.wallet]] as const;

export function Nav({ pending }: { pending: number }) {
  const path = usePathname();
  const on = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <>
      <div className="group">Workspace</div>
      {LIVE.map(([href, text, I]) => (
        <Link key={href} href={href} className={`nav-a${on(href) ? " on" : ""}`}>
          <I />{text}
          {href === "/admin/access" && pending > 0 && <span className="count">{pending}</span>}
        </Link>
      ))}
      <div className="group">Coming next</div>
      {SOON.map(([text, I]) => <span key={text} className="nav-a soon"><I />{text}</span>)}
    </>
  );
}
