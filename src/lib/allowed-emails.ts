/** Exact addresses only, separated by commas or newlines. A bad entry invalidates the whole list. */
export function parseAllowedEmails(value: string | undefined): string[] {
  const emails = (value ?? "")
    .split(/[,\r\n]/u)
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  if (emails.some((email) => email.length > 254 || !/^[^\s@*]+@[^\s@*]+$/u.test(email))) {
    throw new Error(
      "ALLOWED_EMAILS must hold exact email addresses separated by commas or newlines.",
    );
  }
  return [...new Set(emails)].sort();
}

/** Call only with an email from a server-verified Google sign-in. An empty or broken list admits no one. */
export function isEmailAllowed(email: unknown, list = process.env.ALLOWED_EMAILS): boolean {
  if (typeof email !== "string" || !email.trim()) return false;
  try {
    return parseAllowedEmails(list).includes(email.trim().toLowerCase());
  } catch {
    return false;
  }
}
