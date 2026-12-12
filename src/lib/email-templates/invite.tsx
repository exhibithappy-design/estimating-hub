import { Link, Text } from "@react-email/components";
import { EmailAction, EmailCode, EmailLayout, emailStyles } from "./brand";

interface InviteEmailProps {
  siteName: string;
  siteUrl: string;
  confirmationUrl: string;
  code?: string | null;
}

export function InviteEmail({ siteName, siteUrl, confirmationUrl, code }: InviteEmailProps) {
  return (
    <EmailLayout
      preview={`Set your password to join ${siteName}`}
      heading="You're invited to Estimating Hub"
      footer="If you weren't expecting this invitation, you can safely ignore this email."
    >
      <Text style={emailStyles.text}>
        You've been invited to{" "}
        <Link href={siteUrl} style={emailStyles.link}>
          {siteName}
        </Link>
        . Open the page below, choose a password for your account and press “Set my password”.
      </Text>
      <EmailAction href={confirmationUrl}>Set my password</EmailAction>
      <EmailCode code={code} />
    </EmailLayout>
  );
}
export default InviteEmail;
