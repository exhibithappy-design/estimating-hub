// Alex's rule (Dec 12, 2026): Microsoft 365 Safe Links opened his first set-password link and
// used it up. Opening the emailed link must verify nothing; only pressing "Set my password"
// does, and the same email carries a 6-digit code as the second way in.
import { describe, expect, it } from "vitest";

import {
  SET_PASSWORD_URL,
  emailedCode,
  newPasswordProblem,
  passwordLink,
  readPasswordLink,
} from "@/legacy/password-link";

const PROOF = "pkce_3f1c9a7e5b2d4f60819a_bcDEF-0123456789";
const VERIFY = `https://qtfemzpxlwkulmjbuagz.supabase.co/auth/v1/verify?token=${PROOF}&type=recovery&redirect_to=https://estimating.exhibithappy.com/reset-password`;

describe("emailed set-password link", () => {
  it("opens this app's own page on the estimating domain, never the sign-in service", () => {
    for (const type of ["recovery", "invite"] as const) {
      const link = new URL(passwordLink(VERIFY, type));
      expect(link.origin + link.pathname).toBe(
        "https://estimating.exhibithappy.com/reset-password",
      );
      expect(link.searchParams.get("token_hash")).toBe(PROOF);
      expect(link.searchParams.get("type")).toBe(type);
      expect(link.href).not.toContain("/auth/v1/verify");
      expect(link.href).not.toContain("supabase.co");
    }
  });

  it("never falls back to the link that verifies on opening", () => {
    for (const bad of [null, undefined, "", "not a link", "https://x.supabase.co/auth/v1/verify"]) {
      expect(passwordLink(bad, "recovery")).toBe(SET_PASSWORD_URL);
    }
    expect(passwordLink("https://x.test/verify?token=<script>", "recovery")).toBe(SET_PASSWORD_URL);
  });

  it("is read back by the page only when whole", () => {
    const link = new URL(passwordLink(VERIFY, "invite"));
    expect(readPasswordLink(link.search)).toEqual({ tokenHash: PROOF, type: "invite" });
    expect(readPasswordLink("")).toBeNull();
    expect(readPasswordLink(`?token_hash=${PROOF}`)).toBeNull();
    expect(readPasswordLink(`?token_hash=${PROOF}&type=magiclink`)).toBeNull();
    expect(readPasswordLink("?token_hash=short&type=recovery")).toBeNull();
  });
});

describe("6-digit code and new password", () => {
  it("takes the code with or without spaces, and nothing that is not a code", () => {
    expect(emailedCode("123456")).toBe("123456");
    expect(emailedCode(" 123 456 ")).toBe("123456");
    expect(emailedCode("123-456")).toBe("123456");
    expect(emailedCode("12345")).toBeNull();
    expect(emailedCode("12345a")).toBeNull();
    expect(emailedCode("")).toBeNull();
  });

  it("asks for at least 8 characters, typed the same twice", () => {
    expect(newPasswordProblem("short", "short")).toBe("Use at least 8 characters.");
    expect(newPasswordProblem("long enough 1", "long enough 2")).toBe(
      "The two passwords don’t match.",
    );
    expect(newPasswordProblem("long enough 1", "long enough 1")).toBeNull();
  });
});
