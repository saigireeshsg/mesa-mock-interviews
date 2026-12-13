"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";

const LIVE = [
  ["/admin", "Overview", Icon.home],
  ["/admin/interviewers", "Interviewers", Icon.users],
  ["/admin/settings", "Calendar", Icon.calendar],
] as const;
const SOON = [["Programs & cohorts", Icon.layers], ["Students", Icon.grad], ["Sessions", Icon.clock]] as const;

export function Nav() {
  const path = usePathname();
  const on = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <>
      <div className="group">Workspace</div>
      {LIVE.map(([href, text, I]) => (
        <Link key={href} href={href} className={`nav-a${on(href) ? " on" : ""}`}>
          <I />{text}
        </Link>
      ))}
      <div className="group">Coming next</div>
      {SOON.map(([text, I]) => <span key={text} className="nav-a soon"><I />{text}</span>)}
    </>
  );
}
