import { Text } from "@react-email/components";
import { EmailLayout, emailStyles } from "./brand";

interface ReauthenticationEmailProps {
  token: string;
}

export function ReauthenticationEmail({ token }: ReauthenticationEmailProps) {
  return (
    <EmailLayout
      preview="Your Estimating Hub verification code"
      heading="Confirm your identity"
      footer="If you didn't request this code, you can safely ignore this email. Don't share this code with anyone."
    >
      <Text style={emailStyles.text}>
        Enter this code in Estimating Hub to confirm your identity and continue. If the code has
        expired, request a new one.
      </Text>
      <Text style={emailStyles.code}>{token}</Text>
    </EmailLayout>
  );
}
export default ReauthenticationEmail;
