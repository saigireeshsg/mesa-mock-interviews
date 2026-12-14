"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";

const LINKS = [
  ["/student", "Home", Icon.home],
  ["/student/fixes", "Fixes", Icon.chart],
  ["/student/targets", "Targets", Icon.grad],
  ["/student/book", "Book", Icon.calendar],
  ["/student/mocks", "Mocks", Icon.clock],
  ["/student/profile", "Profile", Icon.users],
] as const;

export function Nav() {
  const path = usePathname();
  const on = (href: string) => (href === "/student" ? path === href : path.startsWith(href));
  return (
    <>
      <div className="group">Student</div>
      {LINKS.map(([href, text, I]) => (
        <Link key={href} href={href} className={`nav-a${on(href) ? " on" : ""}`}><I />{text}</Link>
      ))}
    </>
  );
}
