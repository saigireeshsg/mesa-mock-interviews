/** Server-side twin of the check above. Returns an error sentence or null. */
export function passwordProblem(pw: string, confirm: string): string | null {
  if (pw.length < 8) return "Use at least 8 characters for your password.";
  if (pw !== confirm) return "The two passwords don't match.";
  return null;
}
