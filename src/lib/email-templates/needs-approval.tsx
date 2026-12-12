import { Text } from "@react-email/components";
import { EmailAction, EmailFacts, EmailLayout, emailStyles } from "./brand";
import type { TemplateEntry } from "./registry";

interface Props {
  show?: string;
  client?: string;
  version?: string;
  estimator?: string;
  quoted?: string;
  lowest?: string;
  month?: string;
  reason?: string;
  link?: string;
}

function Email({ show, client, version, estimator, quoted, lowest, month, reason, link }: Props) {
  return (
    <EmailLayout
      preview={`${client ?? "A show"} is priced below the lowest price`}
      heading="A price needs your approval"
      footer="You get this because you are an admin. Turn it off in Settings, Notifications."
    >
      <Text style={emailStyles.text}>
        {estimator ?? "An estimator"} priced {version ?? "a version"} below the lowest price
        {month ? ` for ${month}` : ""}. It needs sign-off before it goes out.
      </Text>
      <EmailFacts
        rows={[
          ["Show", show],
          ["Client", client],
          ["Quoted price", quoted],
          [month ? `Lowest, ${month}` : "Lowest price", lowest],
          ["Reason", reason],
        ]}
      />
      <EmailAction href={link ?? "https://estimating.exhibithappy.com"}>
        Open the Deal step
      </EmailAction>
    </EmailLayout>
  );
}

export const template = {
  component: Email,
  subject: (d) =>
    `Needs your approval: ${d["client"] ?? "a show"}${d["show"] ? `, ${d["show"]}` : ""}`,
  displayName: "Needs your approval",
  previewData: {
    show: "CES 2027",
    client: "Sample Co.",
    version: "v2",
    estimator: "Liz Tran",
    quoted: "$118,400.00",
    lowest: "$124,950.00",
    month: "January 2027",
    reason: "January show, slow month. Matched their 2026 spend to win the renewal.",
    link: "https://estimating.exhibithappy.com/#wb-w2-deal",
  },
} satisfies TemplateEntry;
