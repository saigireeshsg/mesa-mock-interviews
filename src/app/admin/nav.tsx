"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";

const LIVE = [
  ["/admin", "Today", Icon.home],
  ["/admin/readiness", "Readiness", Icon.flow],
  ["/admin/mocks", "Mocks", Icon.clock],
  ["/admin/students", "Students", Icon.grad],
  ["/admin/interviewers", "Interviewers", Icon.users],
  ["/admin/insights", "Insights", Icon.chart],
  ["/admin/claude", "Claude", Icon.spark],
] as const;

export function Nav() {
  const path = usePathname();
  const on = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <>
      <div className="group">Placement</div>
      {LIVE.map(([href, text, I]) => (
        <Link key={href} href={href} className={`nav-a${on(href) ? " on" : ""}`}>
          <I />{text}
        </Link>
      ))}
    </>
  );
}
