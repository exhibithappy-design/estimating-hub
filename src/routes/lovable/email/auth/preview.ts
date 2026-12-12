import * as React from "react";
import { render } from "@react-email/render";
import { createFileRoute } from "@tanstack/react-router";
import { SignupEmail } from "@/lib/email-templates/signup";
import { InviteEmail } from "@/lib/email-templates/invite";
import { MagicLinkEmail } from "@/lib/email-templates/magic-link";
import { RecoveryEmail } from "@/lib/email-templates/recovery";
import { EmailChangeEmail } from "@/lib/email-templates/email-change";
import { ReauthenticationEmail } from "@/lib/email-templates/reauthentication";
import { passwordLink } from "@/legacy/password-link";

// Preview-only values. These renders never send an email.
const SITE_NAME = "Exhibit Happy | Estimating Hub";
const SITE_URL = "https://estimating.exhibithappy.com";
const SAMPLE_EMAIL = "user@example.test";
// Shaped like the sign-in service's link; the proof in it is made up and opens nothing.
const SAMPLE_VERIFY =
  "https://example.test/auth/v1/verify?token=sample-proof-0123456789abcdef&type=recovery";
const EMAIL_TEMPLATES: Record<string, React.ReactElement> = {
  signup: React.createElement(SignupEmail, {
    siteName: SITE_NAME,
    siteUrl: SITE_URL,
    recipient: SAMPLE_EMAIL,
    confirmationUrl: SITE_URL,
  }),
  invite: React.createElement(InviteEmail, {
    siteName: SITE_NAME,
    siteUrl: SITE_URL,
    confirmationUrl: passwordLink(SAMPLE_VERIFY, "invite"),
    code: "123456",
  }),
  magiclink: React.createElement(MagicLinkEmail, {
    siteName: SITE_NAME,
    confirmationUrl: SITE_URL,
  }),
  recovery: React.createElement(RecoveryEmail, {
    siteName: SITE_NAME,
    confirmationUrl: passwordLink(SAMPLE_VERIFY, "recovery"),
    code: "123456",
  }),
  email_change: React.createElement(EmailChangeEmail, {
    siteName: SITE_NAME,
    oldEmail: SAMPLE_EMAIL,
    email: SAMPLE_EMAIL,
    newEmail: SAMPLE_EMAIL,
    confirmationUrl: SITE_URL,
  }),
  reauthentication: React.createElement(ReauthenticationEmail, { token: "123456" }),
};

export const Route = createFileRoute("/lovable/email/auth/preview")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const apiKey = process.env["LOVABLE_API_KEY"];

        if (!apiKey) {
          return Response.json({ error: "Server configuration error" }, { status: 500 });
        }

        // Verify the caller is authorized with LOVABLE_API_KEY
        const authHeader = request.headers.get("Authorization");
        if (!authHeader || authHeader !== `Bearer ${apiKey}`) {
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        }

        let type: string;
        try {
          const body = await request.json();
          type = body.type;
        } catch {
          return Response.json({ error: "Invalid JSON in request body" }, { status: 400 });
        }

        const EmailTemplate = EMAIL_TEMPLATES[type];

        if (!EmailTemplate) {
          return Response.json({ error: `Unknown email type: ${type}` }, { status: 400 });
        }

        const html = await render(EmailTemplate);

        return new Response(html, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8" },
        });
      },
    },
  },
});
