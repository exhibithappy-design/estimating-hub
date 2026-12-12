import { Text } from "@react-email/components";
import { EmailAction, EmailFacts, EmailLayout, emailStyles } from "./brand";
import type { TemplateEntry } from "./registry";

interface Props {
  show?: string;
  client?: string;
  due?: string;
  p2e?: string;
  by?: string;
  link?: string;
}

function Email({ show, client, due, p2e, by, link }: Props) {
  return (
    <EmailLayout
      preview={`${client ?? "A show"} is in your queue`}
      heading="A show is assigned to you"
      footer="You get this because the show's estimator is you. Turn it off in Settings, Notifications."
    >
      <Text style={emailStyles.text}>
        {by ? `${by} assigned this show to you.` : "This show was assigned to you."} It is in your
        queue now.
      </Text>
      <EmailFacts
        rows={[
          ["Show", show],
          ["Client", client],
          ["Due", due || "Not set"],
          ["P2E meeting", p2e || "Not set"],
        ]}
      />
      <EmailAction href={link ?? "https://estimating.exhibithappy.com"}>Open the show</EmailAction>
    </EmailLayout>
  );
}

export const template = {
  component: Email,
  subject: (d) => `Assigned to you: ${d["client"] ?? "a show"}${d["show"] ? `, ${d["show"]}` : ""}`,
  displayName: "Show assigned to you",
  previewData: {
    show: "CES 2027",
    client: "Sample Co.",
    due: "Dec 18, 2026",
    p2e: "Dec 15, 2026",
    by: "Melissa Hengst",
    link: "https://estimating.exhibithappy.com/#project-p101",
  },
} satisfies TemplateEntry;
