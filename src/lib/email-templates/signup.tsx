import { Link, Text } from "@react-email/components";
import { EmailAction, EmailLayout, emailStyles } from "./brand";

interface SignupEmailProps {
  siteName: string;
  siteUrl: string;
  recipient: string;
  confirmationUrl: string;
}

export function SignupEmail({ siteName, siteUrl, recipient, confirmationUrl }: SignupEmailProps) {
  return (
    <EmailLayout
      preview={`Confirm your email for ${siteName}`}
      heading="Confirm your email"
      footer="If you didn't create an account, you can safely ignore this email."
    >
      <Text style={emailStyles.text}>
        Confirm {recipient} to activate your account for{" "}
        <Link href={siteUrl} style={emailStyles.link}>
          {siteName}
        </Link>
        .
      </Text>
      <EmailAction href={confirmationUrl}>Confirm email</EmailAction>
    </EmailLayout>
  );
}
export default SignupEmail;
