import { redirect } from "next/navigation";

/** Old sign-in URL: sign-in now lives on the landing page's role picker. */
export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = new URLSearchParams({ role: "placement" });
  if (sp.next) q.set("next", sp.next);
  if (sp.error) q.set("error", sp.error);
  redirect(`/?${q}`);
}
