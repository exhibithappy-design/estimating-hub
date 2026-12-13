import { Text } from "@react-email/components";
import { EmailAction, EmailFacts, EmailLayout, emailStyles } from "./brand";
import { SETTINGS_LINK, whyLine } from "@/lib/app-email-rules";
import type { TemplateEntry } from "./registry";

interface Props {
  /** The reader has an account, so the footer links to their email settings. */
  settings?: boolean;
  show?: string;
  client?: string;
  picks?: string[];
  total?: string;
  link?: string;
  linkLabel?: string;
}

function Email({ show, client, picks, total, link, linkLabel, settings }: Props) {
  const list = picks ?? [];
  return (
    <EmailLayout
      preview={`${client ?? "The client"} confirmed their options`}
      heading="The client confirmed their options"
      footer={whyLine("confirmed", show)}
      settingsLink={settings ? SETTINGS_LINK : undefined}
    >
      <Text style={emailStyles.text}>
        {client ?? "The client"} confirmed their options in the proposal room. They carry into the
        next version.
      </Text>
      <EmailFacts
        rows={[
          ["Show", show],
          [
            "They picked",
            list.length
              ? list.map((p) => (
                  <span key={p} style={{ display: "block" }}>
                    {p}
                  </span>
                ))
              : "The proposal as it stands",
          ],
          ["New total", total],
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
    `${d["client"] ?? "The client"} confirmed options${d["show"] ? `: ${d["show"]}` : ""}`,
  displayName: "Client confirmed options",
  previewData: {
    settings: true,
    show: "CES 2027",
    client: "Sample Co.",
    picks: ["Flooring: Rental carpet", "AV: Two 55 in. monitors"],
    total: "$112,640.25",
    link: "https://estimating.exhibithappy.com/#project-p101",
    linkLabel: "Open the show",
  },
} satisfies TemplateEntry;
