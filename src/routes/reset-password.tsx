import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { supabase } from "@/integrations/supabase/client";
import { AuthPage } from "@/legacy/AuthPage";
import { authPageLinks } from "@/legacy/auth-page-links";
import {
  emailedCode,
  newPasswordProblem,
  readPasswordLink,
  type PasswordLinkType,
} from "@/legacy/password-link";
import { OWN_PASSWORD_MARK } from "@/legacy/auth-rules";

// Where the emailed "set your password" link lands. Public. Opening the page proves nothing
// and uses nothing up (mail scanners open every link): the link's proof, or the 6-digit code
// from the same email, is checked only when the person presses "Set my password".
// Styled by the legacy stylesheets with the sign-in screen's own classes, not Tailwind.
export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Set your password · Estimating Hub" },
      { name: "description", content: "Set a new password for your Estimating Hub staff account." },
      { property: "og:title", content: "Set your password · Estimating Hub" },
      {
        property: "og:description",
        content: "Set a new password for your Estimating Hub staff account.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: authPageLinks,
  }),
  component: ResetPassword,
});

// "link": opened from the email's button. "code": the person types the emailed code.
type Mode = "link" | "code";
const USED_LINK =
  "That link has expired or was already used. Enter the 6-digit code from the same email, or go back to sign in and choose “Forgot password?” for a new email.";

function ResetPassword() {
  const [link] = useState(() => readPasswordLink(window.location.search));
  const [mode, setMode] = useState<Mode>(link ? "link" : "code");
  // True once the sign-in service has accepted the link or the code in this tab.
  const [verified, setVerified] = useState(false);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    // Emails sent before Dec 12, 2026 carried a link that signs in on opening and lands here
    // with the result after the #. Read it before the client clears it.
    const hash = window.location.hash;
    if (/(^|[#&])error(_code|_description)?=/.test(hash)) {
      setMode("code");
      setMessage(USED_LINK);
      return;
    }
    if (!/(^|[#&])type=(recovery|invite)/.test(hash)) return;
    let live = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!live) return;
      if (data.session) setVerified(true);
      else {
        setMode("code");
        setMessage(USED_LINK);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  async function prove(): Promise<string | null> {
    if (mode === "link" && link) {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: link.tokenHash,
        type: link.type,
      });
      if (!error) return null;
      setMode("code");
      return USED_LINK;
    }
    const address = email.trim().toLowerCase();
    const digits = emailedCode(code);
    if (!address.includes("@")) return "Enter your work email.";
    if (!digits) return "Enter the 6-digit code from the email.";
    // The code belongs to one kind of email; a person cannot tell which they were sent.
    const kinds: PasswordLinkType[] =
      link?.type === "invite" ? ["invite", "recovery"] : ["recovery", "invite"];
    for (const type of kinds) {
      const { error } = await supabase.auth.verifyOtp({ email: address, token: digits, type });
      if (!error) return null;
    }
    return "That code isn’t right or has expired. Check the newest email, or go back to sign in and choose “Forgot password?” for a new one.";
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || done) return;
    const problem = newPasswordProblem(password, confirm);
    if (problem) {
      setMessage(problem);
      return;
    }
    setSaving(true);
    setMessage("");
    if (!verified) {
      const refused = await prove();
      if (refused) {
        setSaving(false);
        setMessage(refused);
        return;
      }
      setVerified(true);
    }
    // A password of their own: "Set your own password" is not asked at the next sign-in.
    const { error } = await supabase.auth.updateUser({
      password,
      data: { [OWN_PASSWORD_MARK]: false },
    });
    setSaving(false);
    if (error) {
      setMessage(
        /weak|pwned|breach/i.test(error.message)
          ? "That password is too easy to guess or has appeared in a data breach. Choose another."
          : /same|different/i.test(error.message)
            ? "Choose a password different from your old one."
            : "That didn’t go through. Try again, or ask for a new email from the sign-in screen.",
      );
      return;
    }
    setDone(true);
    window.location.assign("/");
  }

  const askCode = mode === "code" && !verified;
  return (
    <AuthPage title="Set your password">
      <p className="sub">
        {askCode
          ? "Enter the 6-digit code from your email and choose a password"
          : "Choose a password for your Estimating Hub account"}
      </p>
      <form className="af" noValidate onSubmit={(e) => void submit(e)}>
        {askCode ? (
          <>
            <div>
              <div className="afl">
                <label htmlFor="rpEmail">Work email</label>
              </div>
              <input
                className="ain"
                id="rpEmail"
                type="email"
                autoComplete="username"
                placeholder="you@exhibithappy.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div>
              <div className="afl">
                <label htmlFor="rpCode">Code from the email</label>
              </div>
              <input
                className="ain"
                id="rpCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="6 digits"
                maxLength={12}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
          </>
        ) : null}
        <div>
          <div className="afl">
            <label htmlFor="rpNew">New password</label>
          </div>
          <div className="pw">
            <input
              className="ain"
              id="rpNew"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button
              type="button"
              className="eye"
              onClick={() => setShow((v) => !v)}
              aria-label={show ? "Hide password" : "Show password"}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </button>
          </div>
        </div>
        <div>
          <div className="afl">
            <label htmlFor="rpConfirm">Confirm password</label>
          </div>
          <input
            className="ain"
            id="rpConfirm"
            type={show ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Repeat the password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <button className="abtn p" type="submit" disabled={saving || done}>
          {done ? "Password saved" : saving ? "Saving" : "Set my password"}
        </button>
      </form>
      {message ? (
        <p className="bynote" role="alert" style={{ color: "var(--eh-danger-ink)" }}>
          {message}
        </p>
      ) : null}
      {mode === "link" && !verified ? (
        <button
          type="button"
          className="abtn o"
          style={{ marginTop: 12 }}
          onClick={() => {
            setMode("code");
            setMessage("");
          }}
        >
          Enter the code from the email instead
        </button>
      ) : null}
      <p className="foot">Need an account? Contact your administrator.</p>
    </AuthPage>
  );
}
