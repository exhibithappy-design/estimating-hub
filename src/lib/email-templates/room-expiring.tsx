import { Text } from "@react-email/components";
import { EmailAction, EmailFacts, EmailLayout, emailStyles } from "./brand";
import type { TemplateEntry } from "./registry";

interface Props {
  show?: string;
  client?: string;
  validUntil?: string;
  link?: string;
  linkLabel?: string;
}

function Email({ show, client, validUntil, link, linkLabel }: Props) {
  return (
    <EmailLayout
      preview={`The proposal room for ${client ?? "your client"} expires in 3 days`}
      heading="A proposal room expires in 3 days"
      footer="You get this because you are on this job's team. Turn it off in Settings, Notifications."
    >
      <Text style={emailStyles.text}>
        After {validUntil ?? "its valid-until date"} the client's link stops working. Publish again
        with a new date to keep it open.
      </Text>
      <EmailFacts
        rows={[
          ["Show", show],
          ["Client", client],
          ["Valid until", validUntil],
        ]}
      />
      <EmailAction href={link ?? "https://estimating.exhibithappy.com"}>
        {linkLabel ?? "Open the show"}
      </EmailAction>
    </EmailLayout>
  );
}

export const template = {
  component: Email,
  subject: (d) =>
    `Proposal room expires in 3 days: ${d["client"] ?? "your client"}${d["show"] ? `, ${d["show"]}` : ""}`,
  displayName: "Room expires in 3 days",
  previewData: {
    show: "CES 2027",
    client: "Sample Co.",
    validUntil: "Dec 15, 2026",
    link: "https://estimating.exhibithappy.com/#project-p101",
    linkLabel: "Open the show",
  },
} satisfies TemplateEntry;
