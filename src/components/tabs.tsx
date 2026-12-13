import Link from "next/link";

/** Link-based tabs (`?tab=`), so they render on the server and survive reloads. */
export function Tabs({ base, current, items }: { base: string; current: string; items: [key: string, label: string, count?: number][] }) {
  return (
    <nav className="tabs">
      {items.map(([k, l, n]) => (
        <Link key={k} href={`${base}${base.includes("?") ? "&" : "?"}tab=${k}`} className={`tab${current === k ? " on" : ""}`} scroll={false}>
          {l}{typeof n === "number" && <span className="n">{n}</span>}
        </Link>
      ))}
    </nav>
  );
}
