import { Link, Text } from "@react-email/components";
import { EmailAction, EmailLayout, emailStyles } from "./brand";

interface InviteEmailProps {
  siteName: string;
  siteUrl: string;
  confirmationUrl: string;
}

export function InviteEmail({ siteName, siteUrl, confirmationUrl }: InviteEmailProps) {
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
        . Accept your invitation and set a password for your account.
      </Text>
      <EmailAction href={confirmationUrl}>Accept invitation</EmailAction>
    </EmailLayout>
  );
}
export default InviteEmail;
