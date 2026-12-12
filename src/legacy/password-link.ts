// The emailed "set your password" link and what the set-password page does with it.
// A mail scanner opens every link in an email, so opening the link must prove nothing:
// the link only carries the proof to this app's own page, and the page uses it when the
// person presses the button. The 6-digit code in the same email is the second way in.
import { MIN_PASSWORD } from "./auth-rules";
import { ESTIMATING_HOST } from "./storage-rules";

export type PasswordLinkType = "recovery" | "invite";
export const SET_PASSWORD_URL = `https://${ESTIMATING_HOST}/reset-password`;

const isType = (value: string | null): value is PasswordLinkType =>
  value === "recovery" || value === "invite";
const isProof = (value: string | null): value is string =>
  !!value && /^[A-Za-z0-9_-]{16,200}$/.test(value);

/**
 * The address to put in the email. `verifyUrl` is the sign-in service's own link, which
 * signs the person in for whoever opens it first; only its one-time proof is kept. When
 * there is none to keep, the plain page address goes out and the code is the way in.
 */
export function passwordLink(verifyUrl: string | null | undefined, type: PasswordLinkType): string {
  let proof: string | null = null;
  try {
    proof = new URL(verifyUrl ?? "").searchParams.get("token");
  } catch {
    proof = null;
  }
  if (!isProof(proof)) return SET_PASSWORD_URL;
  return `${SET_PASSWORD_URL}?token_hash=${encodeURIComponent(proof)}&type=${type}`;
}

/** What the page was opened with: the proof and its kind, or null for "enter the code". */
export function readPasswordLink(
  search: string,
): { tokenHash: string; type: PasswordLinkType } | null {
  const params = new URLSearchParams(search);
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  return isProof(tokenHash) && isType(type) ? { tokenHash, type } : null;
}

/** The code as the person typed it, spaces and dashes dropped; null unless it is 6 to 8 digits. */
export function emailedCode(typed: string): string | null {
  const digits = typed.replace(/[\s-]/g, "");
  return /^\d{6,8}$/.test(digits) ? digits : null;
}

/** What is wrong with a first or reset password as typed; null when it may be sent. */
export function newPasswordProblem(next: string, confirm: string): string | null {
  if (next.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters.`;
  if (next !== confirm) return "The two passwords don’t match.";
  return null;
}
