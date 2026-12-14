"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";

// Ordered by how often the placement team does the job: daily running first, people next, one-time setup last.
const GROUPS = [
  ["Run · every day", [
    ["/admin", "Today", Icon.home],
    ["/admin/mocks", "Mocks", Icon.clock],
    ["/admin/readiness", "Readiness", Icon.flow],
    ["/admin/insights", "Insights", Icon.chart],
  ]],
  ["People", [
    ["/admin/students", "Students", Icon.grad],
    ["/admin/interviewers", "Interviewers", Icon.users],
  ]],
  ["Set up once", [
    ["/admin/setup", "Setup", Icon.key],
    ["/admin/claude", "Claude", Icon.spark],
  ]],
] as const;

export function Nav({ setup }: { setup?: { done: number; total: number } }) {
  const path = usePathname();
  const on = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));
  return (
    <>
      {GROUPS.map(([title, items]) => (
        <div key={title}>
          <div className="group">{title}</div>
          {items.map(([href, text, I]) => (
            <Link key={href} href={href} className={`nav-a${on(href) ? " on" : ""}`}>
              <I />{text}
              {href === "/admin/setup" && setup && <span className={`nav-pill${setup.done === setup.total ? " ok" : ""}`}>{setup.done === setup.total ? "✓" : `${setup.done}/${setup.total}`}</span>}
            </Link>
          ))}
        </div>
      ))}
    </>
  );
}
