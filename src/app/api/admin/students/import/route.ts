import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAuthAdmin } from "@/lib/supabase/admin";
import { parseStudentCsv } from "@/lib/csv";
import { env } from "@/lib/env";

/**
 * POST multipart/form-data: cohortId, file (CSV), dryRun ("true"|"false"), invite ("true"|"false")
 * Dry run returns a row-level preview. A real run imports valid rows and, if asked, sends magic-link invites.
 * Authorization (admin only) and all validation live in the import_students RPC.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const cohortId = String(form.get("cohortId") ?? "");
  const file = form.get("file");
  const dryRun = form.get("dryRun") !== "false";
  const invite = form.get("invite") === "true";

  if (!cohortId || !(file instanceof File)) {
    return NextResponse.json({ error: "cohortId and file are required" }, { status: 400 });
  }
  if (file.size > 2_000_000) {
    return NextResponse.json({ error: "file too large (max 2 MB)" }, { status: 413 });
  }

  const { rows, unknownHeaders, missingHeaders } = parseStudentCsv(await file.text());
  if (missingHeaders.length) {
    return NextResponse.json({ error: `missing columns: ${missingHeaders.join(", ")}`, unknownHeaders }, { status: 422 });
  }

  const supabase = await createClient();
  const { data: results, error } = await supabase.rpc("import_students", {
    p_cohort: cohortId,
    p_rows: rows,
    p_dry_run: dryRun,
  });
  if (error) {
    const status = error.code === "42501" ? 403 : 400;
    return NextResponse.json({ error: error.message }, { status });
  }

  const summary = {
    total: results.length,
    inserted: results.filter((r: { action: string }) => r.action === "insert").length,
    updated: results.filter((r: { action: string }) => r.action === "update").length,
    errors: results.filter((r: { action: string }) => r.action === "error"),
  };

  let invited = 0;
  const inviteFailures: { email: string; error: string }[] = [];
  if (!dryRun && invite) {
    const okRolls = results.filter((r: { action: string }) => r.action !== "error").map((r: { roll_no: string }) => r.roll_no);
    const { data: pending } = await supabase
      .from("students")
      .select("id, email")
      .in("roll_no", okRolls)
      .eq("invite_status", "not_invited");

    const auth = createAuthAdmin();
    const sent: string[] = [];
    for (const s of pending ?? []) {
      const { error: e } = await auth.inviteUserByEmail(s.email, { redirectTo: `${env.siteUrl()}/auth/callback` });
      if (e) inviteFailures.push({ email: s.email, error: e.message });
      else sent.push(s.id);
    }
    if (sent.length) {
      const { data } = await supabase.rpc("mark_students_invited", { p_student_ids: sent });
      invited = data ?? 0;
    }
  }

  return NextResponse.json({ dryRun, unknownHeaders, summary, results, invited, inviteFailures });
}
