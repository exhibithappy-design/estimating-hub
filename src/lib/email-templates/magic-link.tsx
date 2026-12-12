import { Text } from "@react-email/components";
import { EmailAction, EmailLayout, emailStyles } from "./brand";

interface MagicLinkEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export function MagicLinkEmail({ siteName, confirmationUrl }: MagicLinkEmailProps) {
  return (
    <EmailLayout
      preview={`Your secure sign-in link for ${siteName}`}
      heading="Sign in to Estimating Hub"
      footer="If you didn't request this link, you can safely ignore this email. Don't share this sign-in link."
    >
      <Text style={emailStyles.text}>
        Use this secure link to sign in to {siteName}. If the link has expired, request a new one.
      </Text>
      <EmailAction href={confirmationUrl}>Sign in</EmailAction>
    </EmailLayout>
  );
}
export default MagicLinkEmail;
