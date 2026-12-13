import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { InterviewerForm } from "../form";

export default async function NewInterviewer({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { supabase } = await requireAdmin();
  const sp = await searchParams;
  const { data: programs } = await supabase.from("programs").select("id, code, name").order("code");
  return (
    <>
      <div className="head"><div><Link className="crumb" href="/admin/interviewers">← Interviewers</Link><h1>Add interviewer</h1></div></div>
      {sp.error && <div className="alert err">{sp.error}</div>}
      <div className="panel"><InterviewerForm programs={programs ?? []} /></div>
    </>
  );
}
