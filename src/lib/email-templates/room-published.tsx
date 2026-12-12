import { Link, Text } from "@react-email/components";
import { EmailAction, EmailFacts, EmailLayout, emailStyles } from "./brand";
import type { TemplateEntry } from "./registry";

interface Props {
  show?: string;
  client?: string;
  concept?: string;
  validUntil?: string;
  by?: string;
  update?: boolean;
  link?: string;
}

function Email({ show, client, concept, validUntil, by, update, link }: Props) {
  const room = link ?? "https://proposal.exhibithappy.com";
  return (
    <EmailLayout
      preview={`The proposal room for ${client ?? "your client"} is ${update ? "updated" : "published"}`}
      heading={update ? "The proposal room is updated" : "The proposal room is published"}
      footer="You get this because you are on this job's team. Turn it off in Settings, Notifications."
    >
      <Text style={emailStyles.text}>
        {by ?? "The estimator"} {update ? "published a new version to" : "published"} the proposal
        room{concept ? ` for concept ${concept}` : ""}. The link is ready to share with the client.
      </Text>
      <EmailFacts
        rows={[
          ["Show", show],
          ["Client", client],
          ["Valid until", validUntil],
          [
            "Room link",
            <Link key="l" href={room} style={emailStyles.link}>
              {room.replace("https://", "")}
            </Link>,
          ],
        ]}
      />
      <EmailAction href={room}>Open the proposal room</EmailAction>
    </EmailLayout>
  );
}

export const template = {
  component: Email,
  subject: (d) =>
    `Proposal room ${d["update"] ? "updated" : "published"}: ${d["client"] ?? "your client"}${d["show"] ? `, ${d["show"]}` : ""}`,
  displayName: "Proposal room published",
  previewData: {
    show: "CES 2027",
    client: "Sample Co.",
    validUntil: "Jan 11, 2027",
    by: "Liz Tran",
    link: "https://proposal.exhibithappy.com/sample-co-0101-k7m2pq9xwz",
  },
} satisfies TemplateEntry;
