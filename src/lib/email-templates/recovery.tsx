import { Text } from "@react-email/components";
import { EmailAction, EmailCode, EmailLayout, emailStyles } from "./brand";

interface RecoveryEmailProps {
  siteName: string;
  confirmationUrl: string;
  code?: string | null;
}

export function RecoveryEmail({ siteName, confirmationUrl, code }: RecoveryEmailProps) {
  return (
    <EmailLayout
      preview={`Choose a new password for ${siteName}`}
      heading="Set your password"
      footer="If you didn't request this email, you can safely ignore it. Your password won't change unless you choose a new one."
    >
      <Text style={emailStyles.text}>
        We received a request to set or reset your password for {siteName}. Open the page below,
        choose your password and press “Set my password”.
      </Text>
      <EmailAction href={confirmationUrl}>Set my password</EmailAction>
      <EmailCode code={code} />
    </EmailLayout>
  );
}
export default RecoveryEmail;
