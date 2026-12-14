import { requireStudent } from "@/lib/auth";
import { BookingView, bookingTitle, type BookSp } from "@/app/book/[slug]/view";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return bookingTitle((await params).slug);
}

export default async function StudentBook({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<BookSp> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const { supabase } = await requireStudent();
  let moving = null;
  if (sp.move) {
    const { data } = await supabase.from("sessions").select("id, scheduled_at, format, status").eq("id", sp.move).maybeSingle();
    if (data?.status === "scheduled") moving = data;
  }
  return <BookingView slug={slug} sp={sp} inPortal moving={moving} />;
}
