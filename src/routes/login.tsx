import { createFileRoute } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";

import { supabase } from "@/integrations/supabase/client";
import { AuthPage } from "@/legacy/AuthPage";
import { authPageLinks } from "@/legacy/auth-page-links";
import { isCompanyEmail } from "@/legacy/auth-rules";
import { oauthReturnPath } from "@/lib/oauth-return-path";

// Sign-in for someone who arrives from outside the app (connecting Claude) without a session.
// The Hub itself keeps the prototype's own sign-in screen at "/". Same accounts, same rules.
export const Route = createFileRoute("/login")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { next?: string } =>
    typeof s["next"] === "string" ? { next: s["next"] } : {},
  head: () => ({
    meta: [
      { title: "Sign in · Estimating Hub" },
      { name: "description", content: "Sign in to the Exhibit Happy Estimating Hub." },
      { property: "og:title", content: "Sign in · Estimating Hub" },
      { property: "og:description", content: "Sign in to the Exhibit Happy Estimating Hub." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: authPageLinks,
  }),
  component: Login,
});

function Login() {
  const { next } = Route.useSearch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const address = email.trim().toLowerCase();
    if (!isCompanyEmail(address)) {
      setMessage("Use your Exhibit Happy email address.");
      return;
    }
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({ email: address, password });
    if (error) {
      setBusy(false);
      setMessage(
        "That email and password don’t match. Try again, or reset your password in the Hub.",
      );
      return;
    }
    // Validated once here; only a path on this site is ever followed.
    window.location.assign(oauthReturnPath(next));
  }

  return (
    <AuthPage title="Sign in">
      <p className="sub">Use your Estimating Hub account to continue</p>
      <form className="af" noValidate onSubmit={(e) => void submit(e)}>
        <div>
          <div className="afl">
            <label htmlFor="lgEmail">Email</label>
          </div>
          <input
            className="ain"
            id="lgEmail"
            type="email"
            autoComplete="username"
            placeholder="you@exhibithappy.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div>
          <div className="afl">
            <label htmlFor="lgPassword">Password</label>
          </div>
          <input
            className="ain"
            id="lgPassword"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <button className="abtn p" type="submit" disabled={busy}>
          {busy ? "Signing in" : "Sign in"}
        </button>
      </form>
      {message ? (
        <p className="bynote" role="alert" style={{ color: "var(--eh-danger-ink)" }}>
          {message}
        </p>
      ) : null}
      <p className="foot">Need an account? Contact your administrator.</p>
    </AuthPage>
  );
}
