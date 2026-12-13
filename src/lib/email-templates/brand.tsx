import type { CSSProperties, ReactNode } from "react";
import {
  Body,
  Button,
  Column,
  Container,
  Font,
  Head,
  Heading,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";

import lockup from "../../assets/exhibit-happy-lockup-email.png.asset.json";
import { SET_PASSWORD_URL } from "../../legacy/password-link";

const SITE = "https://estimating.exhibithappy.com";
// The lockup is the prototype's own PNG (assets/14-proposal-logo.png) set on white with a
// small margin: a mail app that darkens the card would otherwise lose the dark logo. Email
// clients need an absolute address and do not draw SVG.
const LOGO_URL = `${SITE}${lockup.url}`;
const BODY_FONT = "Poppins, Helvetica, Arial, sans-serif";
// The app's heading font (hub-2.css --head), served from the Hub; mail apps that load no web
// fonts fall back to Poppins, then Helvetica.
const HEAD_FONT = "'Natom Pro', Poppins, Helvetica, Arial, sans-serif";
const POPPINS: [number, string][] = [
  [400, "https://fonts.gstatic.com/s/poppins/v24/pxiEyp8kv8JHgFVrJJfecg.woff2"],
  [600, "https://fonts.gstatic.com/s/poppins/v24/pxiByp8kv8JHgFVrLEj6Z1xlFQ.woff2"],
  [700, "https://fonts.gstatic.com/s/poppins/v24/pxiByp8kv8JHgFVrLCz7Z1xlFQ.woff2"],
];

// Email clients cannot resolve the legacy stylesheet's CSS variables. These inline roles
// mirror its light-theme tokens (hub-2.css) without loading or changing it.
const colors = {
  page: "#f5f5f5",
  surface: "#ffffff",
  ink: "#1a1a1a",
  softInk: "#3d3d3d",
  muted: "#737373",
  border: "#e5e5e5",
  primary: "#ff0061",
};

export const emailStyles = {
  text: {
    color: colors.softInk,
    fontFamily: BODY_FONT,
    fontSize: "15px",
    lineHeight: "26px",
    margin: "0 0 20px",
  },
  link: { color: colors.softInk, fontFamily: BODY_FONT, textDecoration: "underline" },
  code: {
    color: colors.ink,
    fontFamily: BODY_FONT,
    letterSpacing: "4px",
    fontSize: "26px",
    fontWeight: "bold",
    margin: "24px 0",
  },
} satisfies Record<string, CSSProperties>;

const small: CSSProperties = {
  color: colors.muted,
  fontFamily: BODY_FONT,
  fontSize: "12px",
  lineHeight: "20px",
  margin: "0",
};

export function EmailLayout({
  preview,
  heading,
  children,
  footer,
  settingsLink,
}: {
  preview: string;
  heading: string;
  children: ReactNode;
  footer?: string;
  /** Settings > Notifications, for a reader who has an account. */
  settingsLink?: string | undefined;
}) {
  return (
    <Html lang="en" dir="ltr">
      <Head>
        <Font
          fontFamily="Natom Pro"
          fallbackFontFamily={["Helvetica", "Arial", "sans-serif"]}
          webFont={{ url: `${SITE}/fonts/natom-pro-bold.otf`, format: "opentype" }}
          fontWeight={700}
          fontStyle="normal"
        />
        {POPPINS.map(([weight, url]) => (
          <Font
            key={weight}
            fontFamily="Poppins"
            fallbackFontFamily={["Helvetica", "Arial", "sans-serif"]}
            webFont={{ url, format: "woff2" }}
            fontWeight={weight}
            fontStyle="normal"
          />
        ))}
      </Head>
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: colors.surface,
          color: colors.ink,
          fontFamily: BODY_FONT,
          margin: "0",
          padding: "0",
        }}
      >
        {/* The very light grey page: one full-width block, the white card on top of it. */}
        <Section style={{ backgroundColor: colors.page, padding: "32px 12px 36px" }}>
          <Container
            style={{
              backgroundColor: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: "12px",
              maxWidth: "520px",
              padding: "32px 32px 36px",
            }}
          >
            <Img
              src={LOGO_URL}
              width="128"
              height="36"
              alt="Exhibit Happy by Steelhead"
              style={{ border: "0", borderRadius: "6px", display: "block", margin: "0 0 0 -4px" }}
            />
            <Text style={{ ...small, margin: "2px 0 32px" }}>Estimating Hub</Text>
            <Heading
              style={{
                color: colors.ink,
                fontFamily: HEAD_FONT,
                fontWeight: 700,
                fontSize: "20px",
                lineHeight: "28px",
                letterSpacing: "-0.01em",
                margin: "0 0 16px",
              }}
            >
              {heading}
            </Heading>
            {children}
          </Container>
          <Container style={{ maxWidth: "520px", padding: "20px 32px 0" }}>
            {footer ? (
              <Text style={{ ...small, margin: "0 0 8px" }}>
                {footer}
                {settingsLink ? (
                  <>
                    {" "}
                    <Link href={settingsLink} style={{ ...small, textDecoration: "underline" }}>
                      Change your email settings
                    </Link>
                  </>
                ) : null}
              </Text>
            ) : null}
            <Text style={small}>
              <Link href={SITE} style={{ ...small, textDecoration: "underline" }}>
                estimating.exhibithappy.com
              </Link>
            </Text>
          </Container>
        </Section>
      </Body>
    </Html>
  );
}

/** The one button of an email, drawn like the app's primary button (.btn.primary). */
export function EmailAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Section style={{ margin: "8px 0 0" }}>
      <Button
        href={href}
        style={{
          backgroundColor: colors.primary,
          border: `1px solid ${colors.primary}`,
          color: "#ffffff",
          borderRadius: "10px",
          fontFamily: BODY_FONT,
          fontSize: "14px",
          fontWeight: 600,
          lineHeight: "20px",
          padding: "11px 20px",
          textDecoration: "none",
        }}
      >
        {children}
      </Button>
    </Section>
  );
}

/** Label and value pairs, one under the other, for the app's own emails. */
export function EmailFacts({ rows }: { rows: [string, ReactNode][] }) {
  const shown = rows.filter(([, value]) => value !== null && value !== undefined && value !== "");
  return (
    <Section style={{ margin: "4px 0 24px" }}>
      {shown.map(([label, value], i) => (
        <Row key={label} style={{ borderTop: i === 0 ? "none" : `1px solid ${colors.border}` }}>
          <Column
            style={{
              color: colors.muted,
              fontFamily: BODY_FONT,
              fontSize: "13px",
              lineHeight: "22px",
              padding: "10px 12px 10px 0",
              verticalAlign: "top",
              width: "132px",
            }}
          >
            {label}
          </Column>
          <Column
            style={{
              color: colors.ink,
              fontFamily: BODY_FONT,
              fontSize: "15px",
              lineHeight: "22px",
              padding: "10px 0",
              verticalAlign: "top",
            }}
          >
            {value}
          </Column>
        </Row>
      ))}
    </Section>
  );
}

/** The second way in, for when a mail scanner or an old tab has used the link up. */
export function EmailCode({ code }: { code?: string | null | undefined }) {
  if (!code) return null;
  return (
    <>
      <Text style={{ ...emailStyles.text, margin: "28px 0 0" }}>
        If the button doesn’t work, open{" "}
        <Link href={SET_PASSWORD_URL} style={emailStyles.link}>
          {SET_PASSWORD_URL.replace("https://", "")}
        </Link>{" "}
        and enter this code:
      </Text>
      <Text style={{ ...emailStyles.code, margin: "12px 0 16px" }}>{code}</Text>
      <Text style={{ ...emailStyles.text, fontSize: "13px", lineHeight: "22px", margin: "0" }}>
        The button and the code are for you only. Each works once and stops working after a short
        time.
      </Text>
    </>
  );
}
