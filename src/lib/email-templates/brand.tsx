import type { CSSProperties, ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Font,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

import lockup from "../../assets/exhibit-happy-lockup.png.asset.json";
import { SET_PASSWORD_URL } from "../../legacy/password-link";

// The lockup is the prototype's own PNG (assets/14-proposal-logo.png, byte for
// byte). Email clients need an absolute address and do not draw SVG.
const LOGO_URL = `https://estimating.exhibithappy.com${lockup.url}`;
const FONT_STACK = "Poppins, Helvetica, Arial, sans-serif";
const POPPINS: [number, string][] = [
  [400, "https://fonts.gstatic.com/s/poppins/v24/pxiEyp8kv8JHgFVrJJfecg.woff2"],
  [600, "https://fonts.gstatic.com/s/poppins/v24/pxiByp8kv8JHgFVrLEj6Z1xlFQ.woff2"],
  [700, "https://fonts.gstatic.com/s/poppins/v24/pxiByp8kv8JHgFVrLCz7Z1xlFQ.woff2"],
];

// Email clients cannot resolve the legacy stylesheet's CSS variables. These
// inline roles mirror its light-theme tokens without loading or changing it.
const colors = {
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
    fontFamily: FONT_STACK,
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 20px",
  },
  link: { color: colors.primary, fontFamily: FONT_STACK, textDecoration: "underline" },
  code: {
    color: colors.ink,
    fontFamily: FONT_STACK,
    letterSpacing: "4px",
    fontSize: "28px",
    fontWeight: "bold",
    margin: "24px 0",
  },
} satisfies Record<string, CSSProperties>;

export function EmailLayout({
  preview,
  heading,
  children,
  footer,
}: {
  preview: string;
  heading: string;
  children: ReactNode;
  footer: string;
}) {
  return (
    <Html lang="en" dir="ltr">
      <Head>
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
          fontFamily: FONT_STACK,
          margin: "0",
        }}
      >
        <Container style={{ maxWidth: "560px", padding: "40px 24px" }}>
          <Section style={{ borderTop: `4px solid ${colors.primary}`, paddingTop: "24px" }}>
            <Img
              src={LOGO_URL}
              width="200"
              height="48"
              alt="Exhibit Happy by Steelhead"
              style={{ border: "0", display: "block", margin: "0" }}
            />
            <Text
              style={{
                color: colors.muted,
                fontFamily: FONT_STACK,
                fontSize: "13px",
                margin: "10px 0 32px",
              }}
            >
              Estimating Hub
            </Text>
            <Heading
              style={{
                color: colors.ink,
                fontFamily: FONT_STACK,
                fontWeight: 700,
                fontSize: "26px",
                lineHeight: "34px",
                margin: "0 0 20px",
              }}
            >
              {heading}
            </Heading>
            {children}
            <Hr style={{ borderColor: colors.border, margin: "32px 0 20px" }} />
            <Text
              style={{
                color: colors.muted,
                fontFamily: FONT_STACK,
                fontSize: "12px",
                lineHeight: "20px",
                margin: "0 0 16px",
              }}
            >
              {footer}
            </Text>
            <Link
              href="https://estimating.exhibithappy.com"
              style={{ ...emailStyles.link, fontSize: "12px" }}
            >
              estimating.exhibithappy.com
            </Link>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

export function EmailAction({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Button
      href={href}
      style={{
        backgroundColor: colors.primary,
        color: colors.surface,
        borderRadius: "6px",
        fontFamily: FONT_STACK,
        fontSize: "14px",
        fontWeight: 600,
        padding: "14px 24px",
        textDecoration: "none",
      }}
    >
      {children}
    </Button>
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
      <Text style={{ ...emailStyles.text, fontSize: "13px", lineHeight: "20px", margin: "0" }}>
        The button and the code are for you only. Each works once and stops working after a short
        time.
      </Text>
    </>
  );
}
