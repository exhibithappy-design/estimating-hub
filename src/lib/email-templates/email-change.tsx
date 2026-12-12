import { Link, Text } from "@react-email/components";
import { EmailAction, EmailLayout, emailStyles } from "./brand";

interface EmailChangeEmailProps {
  siteName: string;
  oldEmail: string;
  email: string;
  newEmail: string;
  confirmationUrl: string;
}

export function EmailChangeEmail({
  siteName,
  oldEmail,
  newEmail,
  confirmationUrl,
}: EmailChangeEmailProps) {
  return (
    <EmailLayout
      preview={`Confirm your new email address for ${siteName}`}
      heading="Confirm your email change"
      footer="If you didn't request this change, secure your account and contact your administrator."
    >
      <Text style={emailStyles.text}>
        You requested to change your email address for {siteName}
        {oldEmail ? (
          <>
            {" "}
            from{" "}
            <Link href={`mailto:${oldEmail}`} style={emailStyles.link}>
              {oldEmail}
            </Link>
          </>
        ) : null}
        {newEmail ? (
          <>
            {" "}
            to{" "}
            <Link href={`mailto:${newEmail}`} style={emailStyles.link}>
              {newEmail}
            </Link>
          </>
        ) : null}
        .
      </Text>
      <Text style={emailStyles.text}>Confirm below to approve the change.</Text>
      <EmailAction href={confirmationUrl}>Confirm email change</EmailAction>
    </EmailLayout>
  );
}
export default EmailChangeEmail;
