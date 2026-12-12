import { createFileRoute, redirect, type ErrorComponentProps } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { supabase } from "@/integrations/supabase/client";
import { AuthPage } from "@/legacy/AuthPage";
import { authPageLinks } from "@/legacy/auth-page-links";

// Where an outside app (Claude) sends a person to allow it to read the Hub as them.
// The sign-in service owns the tokens; this page only shows the request and records the answer.
interface Details {
  client?: { name?: string | null } | null;
  redirect_uri?: string | null;
  redirect_url?: string | null;
  redirect_to?: string | null;
  scope?: string | null;
}
interface Result {
  data: Details | null;
  error: { message: string } | null;
}
interface OAuthApi {
  getAuthorizationDetails(id: string): Promise<Result>;
  approveAuthorization(id: string): Promise<Result>;
  denyAuthorization(id: string): Promise<Result>;
}
// The client library's typings do not list this group of calls yet.
const oauth = (): OAuthApi => (supabase.auth as unknown as { oauth: OAuthApi }).oauth;

export const Route = createFileRoute("/.lovable/oauth/consent")({
  // The session lives in the browser; a server render would send signed-in people to sign in.
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s["authorization_id"] === "string" ? s["authorization_id"] : "",
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id)
      throw new Error("This link is missing its request. Start again from Claude.");
    const { data } = await supabase.auth.getSession();
    const next = location.pathname + location.searchStr;
    if (!data.session) throw redirect({ to: "/login", search: { next } });
  },
  loader: async ({ location }) => {
    const id = new URLSearchParams(location.searchStr).get("authorization_id") ?? "";
    const { data, error } = await oauth().getAuthorizationDetails(id);
    if (error) throw new Error(error.message);
    const immediate = data?.redirect_url ?? data?.redirect_to;
    if (immediate && !data?.client) throw redirect({ href: immediate });
    const { data: user } = await supabase.auth.getUser();
    return { details: data, email: user.user?.email ?? "" };
  },
  head: () => ({
    meta: [
      { title: "Connect to the Estimating Hub" },
      { name: "description", content: "Allow an app to read the Estimating Hub as you." },
      { property: "og:title", content: "Connect to the Estimating Hub" },
      { property: "og:description", content: "Allow an app to read the Estimating Hub as you." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
    links: authPageLinks,
  }),
  component: Consent,
  errorComponent: ConsentError,
});

function ConsentError({ error }: ErrorComponentProps) {
  return (
    <AuthPage title="This request can’t be opened">
      <p className="sub">
        It may have expired or already been answered. Go back to Claude and connect again.
      </p>
      <p className="bynote" role="alert">
        {error instanceof Error ? error.message : String(error)}
      </p>
    </AuthPage>
  );
}

const SCOPES: Record<string, string> = {
  openid: "Confirm who you are",
  email: "See your email address",
  profile: "See your name",
};

function Consent() {
  const { details, email } = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const name = details?.client?.name || "This app";
  const scopes = (details?.scope ?? "").split(/\s+/).filter(Boolean);

  useEffect(() => {
    document.title = `Connect ${name} to the Estimating Hub`;
  }, [name]);

  async function decide(approve: boolean) {
    if (busy) return;
    setBusy(true);
    setError("");
    const { data, error: failed } = approve
      ? await oauth().approveAuthorization(authorization_id)
      : await oauth().denyAuthorization(authorization_id);
    const target = data?.redirect_url ?? data?.redirect_to;
    if (failed || !target) {
      setBusy(false);
      setError(
        failed
          ? "That didn’t go through. Try again, or start over from Claude."
          : "The sign-in service did not say where to go next. Start over from Claude.",
      );
      return;
    }
    window.location.href = target;
  }

  async function switchAccount() {
    await supabase.auth.signOut({ scope: "local" });
    window.location.assign(
      `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
    );
  }

  return (
    <AuthPage title={`Connect ${name} to the Estimating Hub`}>
      <p className="sub">
        {name} will be able to read the Estimating Hub as you
        {email ? ` (${email})` : ""}.
      </p>
      <div className="af">
        <p className="bynote" style={{ textAlign: "left" }}>
          It can look up the queue, shows, workbooks, prices, capacity and time, with the same
          access you have in the app. It cannot change anything.
          {scopes.length
            ? ` It also asks to: ${scopes.map((s) => SCOPES[s] ?? `use “${s}”`).join(", ")}.`
            : ""}
          {details?.redirect_uri
            ? ` Afterwards you return to ${hostOf(details.redirect_uri)}.`
            : ""}
        </p>
        <button className="abtn p" type="button" disabled={busy} onClick={() => void decide(true)}>
          {busy ? "Working" : "Allow"}
        </button>
        <button className="abtn o" type="button" disabled={busy} onClick={() => void decide(false)}>
          Cancel connection
        </button>
      </div>
      {error ? (
        <p className="bynote" role="alert" style={{ color: "var(--eh-danger-ink)" }}>
          {error}
        </p>
      ) : null}
      <p className="foot">
        Not you?{" "}
        <button
          type="button"
          style={{
            background: "none",
            border: 0,
            padding: 0,
            font: "inherit",
            color: "inherit",
            textDecoration: "underline",
            cursor: "pointer",
          }}
          onClick={() => void switchAccount()}
        >
          Use another account
        </button>
      </p>
    </AuthPage>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "the app";
  }
}
