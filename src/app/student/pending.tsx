"use client";
import { useFormStatus } from "react-dom";

/** Submit button that shows progress while a slow server action runs. */
export function Pending({ label, busy, className = "btn" }: { label: string; busy: string; className?: string }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending} aria-busy={pending}>{pending ? busy : label}</button>;
}
