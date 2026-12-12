import { Text } from "@react-email/components";
import { EmailAction, EmailLayout, emailStyles } from "./brand";

interface RecoveryEmailProps {
  siteName: string;
  confirmationUrl: string;
}

export function RecoveryEmail({ siteName, confirmationUrl }: RecoveryEmailProps) {
  return (
    <EmailLayout
      preview={`Choose a new password for ${siteName}`}
      heading="Set your password"
      footer="If you didn't request this email, you can safely ignore it. Your password won't change unless you choose a new one."
    >
      <Text style={emailStyles.text}>
        We received a request to set or reset your password for {siteName}. Use the secure link
        below to choose your password.
      </Text>
      <EmailAction href={confirmationUrl}>Set password</EmailAction>
    </EmailLayout>
  );
}
export default RecoveryEmail;
