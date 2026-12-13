import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";

export default async function Home() {
  const { user, role } = await getSessionUser();
  if (!user) redirect("/login");
  if (role === "admin") redirect("/admin/interviewers");
  return (
    <main className="center">
      <div className="card">
        <h1>Mesa Mock Interviews</h1>
        <p className="muted">Your portal is coming soon. You are signed in as {user.email}.</p>
      </div>
    </main>
  );
}
