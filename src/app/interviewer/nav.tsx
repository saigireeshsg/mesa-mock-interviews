"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icons";

const LINKS = [
  ["/interviewer", "Home", Icon.home],
  ["/interviewer/mocks", "Mocks", Icon.clock],
  ["/interviewer/availability", "Availability", Icon.calendar],
  ["/interviewer/profile", "Profile", Icon.users],
] as const;

export function Nav() {
  const path = usePathname();
  const on = (href: string) => (href === "/interviewer" ? path === href : path.startsWith(href));
  return (
    <>
      <div className="group">Interviewer</div>
      {LINKS.map(([href, text, I]) => (
        <Link key={href} href={href} className={`nav-a${on(href) ? " on" : ""}`}><I />{text}</Link>
      ))}
    </>
  );
}
