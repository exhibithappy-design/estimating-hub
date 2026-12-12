import type { CSSProperties, ReactNode } from "react";
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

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
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 20px",
  },
  link: { color: colors.primary, textDecoration: "underline" },
  code: {
    color: colors.ink,
    fontFamily: "Courier New, monospace",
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
      <Head />
      <Preview>{preview}</Preview>
      <Body
        style={{
          backgroundColor: colors.surface,
          color: colors.ink,
          fontFamily: "'Natom Pro', Helvetica, Arial, sans-serif",
          margin: "0",
        }}
      >
        <Container style={{ maxWidth: "560px", padding: "40px 24px" }}>
          <Section style={{ borderTop: `4px solid ${colors.primary}`, paddingTop: "24px" }}>
            <Text style={{ color: colors.ink, fontSize: "22px", fontWeight: "bold", margin: "0" }}>
              Exhibit Happy
            </Text>
            <Text style={{ color: colors.muted, fontSize: "13px", margin: "4px 0 32px" }}>
              Estimating Hub
            </Text>
            <Heading
              style={{
                color: colors.ink,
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
        fontSize: "14px",
        fontWeight: "bold",
        padding: "14px 24px",
        textDecoration: "none",
      }}
    >
      {children}
    </Button>
  );
}
