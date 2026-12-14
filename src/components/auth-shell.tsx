import { MesaMark } from "@/components/brand";

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="ob">
      <header className="ob-top"><MesaMark size={26} /><span>Mesa School of Business</span><span className="muted ob-sub">· Mock Interview Prep</span></header>
      <main className="ob-main"><div className="panel auth-card">{children}</div></main>
    </div>
  );
}
