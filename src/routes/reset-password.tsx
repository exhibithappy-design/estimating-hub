import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";

import { supabase } from "@/integrations/supabase/client";

// The same decoded files the sign-in screen carries inline (see assets/manifest.json).
import logoDark from "../../assets/19-auth-logo.svg";
import logoLight from "../../assets/20-auth-logo.svg";
import slide from "../../assets/22-auth-slide.jpg";

// Where the emailed "set your password" link lands. Public: the link itself is the proof.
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
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap",
      },
      { rel: "stylesheet", href: "/legacy/hub-1.css" },
      { rel: "stylesheet", href: "/legacy/hub-2.css" },
      { rel: "stylesheet", href: "/legacy/hub-3.css" },
      { rel: "stylesheet", href: "/legacy/hub-4.css" },
    ],
  }),
  component: ResetPassword,
});

type Stage = "checking" | "ready" | "invalid" | "done";

function ResetPassword() {
  const [stage, setStage] = useState<Stage>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let theme = "dual";
    try {
      theme = localStorage.getItem("eh-pw-theme") || "dual";
    } catch {
      // keep the default
    }
    document.documentElement.setAttribute("data-eh", theme);

    // Read the link before the client consumes it.
    const hash = window.location.hash;
    const failed = /(^|[#&])error(_code|_description)?=/.test(hash);
    let recovery = /(^|[#&])type=recovery/.test(hash);
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        recovery = true;
        setStage((s) => (s === "done" ? s : "ready"));
      }
    });
    void supabase.auth.getSession().then(({ data }) => {
      setStage((s) => {
        if (s !== "checking") return s;
        return !failed && recovery && data.session ? "ready" : "invalid";
      });
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (password.length < 8) {
      setMessage("Use at least 8 characters.");
      return;
    }
    if (password !== confirm) {
      setMessage("The two passwords don’t match.");
      return;
    }
    setSaving(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      setMessage(
        /weak|pwned|breach/i.test(error.message)
          ? "That password is too easy to guess or has appeared in a data breach. Choose another."
          : "That didn’t go through. Open the link from your email again.",
      );
      return;
    }
    setStage("done");
    window.location.assign("/");
  }

  return (
    <div className="auth">
      <div className="auth-l">
        <div className="auth-f">
          <img className="lgo lg-l" src={logoLight} alt="Exhibit Happy by Steelhead" />
          <img className="lgo lg-d" src={logoDark} alt="Exhibit Happy by Steelhead" />
          <h1>Set your password</h1>
          {stage === "ready" || stage === "done" ? (
            <>
              <p className="sub">Choose a password for your Estimating Hub account</p>
              <form className="af" noValidate onSubmit={(e) => void submit(e)}>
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
                <button className="abtn p" type="submit" disabled={saving || stage === "done"}>
                  {stage === "done" ? "Password saved" : saving ? "Saving" : "Save password"}
                </button>
              </form>
              {message ? (
                <p className="bynote" role="alert" style={{ color: "var(--eh-danger-ink)" }}>
                  {message}
                </p>
              ) : null}
            </>
          ) : stage === "invalid" ? (
            <>
              <p className="sub">
                This link has expired or was already used. Go back to sign in and choose “Forgot
                password?” to get a new one.
              </p>
              <a
                className="abtn o"
                href="/"
                style={{ display: "grid", placeItems: "center", textDecoration: "none" }}
              >
                Back to sign in
              </a>
            </>
          ) : (
            <p className="sub">Checking your link</p>
          )}
          <p className="foot">Need an account? Contact your administrator.</p>
        </div>
      </div>
      <div className="auth-r">
        <div className="slider">
          <img className="on" src={slide} alt="Exhibit Happy booth photography" />
        </div>
      </div>
    </div>
  );
}
