import { createClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/csv";

/** GET ?month=YYYY-MM → payout CSV for finance. Admin-only (enforced by payout_export). TDS is computed by finance. */
export async function GET(req: Request) {
  const month = new URL(req.url).searchParams.get("month") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return Response.json({ error: "month must be YYYY-MM" }, { status: 400 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("payout_export", { p_month: `${month}-01` });
  if (error) {
    return Response.json({ error: error.message }, { status: error.code === "42501" ? 403 : 400 });
  }
  const csv = toCsv(data, [
    "full_name", "email", "pan", "gst_no", "finance_vendor_id", "currency", "sessions", "rate_amounts", "gross",
  ]);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="mesa-payouts-${month}.csv"`,
      "cache-control": "no-store",
    },
  });
}
