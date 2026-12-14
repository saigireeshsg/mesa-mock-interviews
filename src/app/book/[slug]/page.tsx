import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { BookingView, bookingTitle, type BookSp } from "./view";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  return bookingTitle((await params).slug);
}

export default async function Book({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<BookSp> }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  // Students book inside their portal, so they never lose the nav.
  const { role } = await getSessionUser();
  if (role === "student") redirect(`/student/book/${slug}${sp.slot ? `?slot=${sp.slot}` : ""}`);
  return <BookingView slug={slug} sp={sp} />;
}
