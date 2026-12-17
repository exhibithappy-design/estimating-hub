import { z } from "zod";

export const datasetArg = {
  dataset: z
    .enum(["live", "sample"])
    .optional()
    .describe(
      'Which data set to read. Leave out for live data (the default). Use "sample" only when the person asks for the sample or demo set.',
    ),
};

export const workbookArgs = {
  workbook_id: z
    .string()
    .optional()
    .describe("The version's id, for example w12. Takes priority over project."),
  project: z
    .string()
    .optional()
    .describe("Project id (for example p101) or job number. Used when workbook_id is not given."),
  version: z
    .number()
    .int()
    .optional()
    .describe("Version number within the project. Leave out for the latest version."),
  concept: z
    .string()
    .optional()
    .describe("Concept letter (A, B…) when the show has more than one concept."),
};

export interface WorkbookInput {
  workbook_id?: string | undefined;
  project?: string | undefined;
  version?: number | undefined;
  concept?: string | undefined;
}
export const workbookRef = (a: WorkbookInput) => ({
  workbook: a.workbook_id,
  project: a.project,
  version: a.version,
  concept: a.concept,
});

type Json = Record<string, unknown>;

export function reply(dataset: string, data: Json) {
  const out = { dataset, ...data };
  return {
    content: [{ type: "text" as const, text: JSON.stringify(out) }],
    structuredContent: out,
  };
}

export function problem(text: string) {
  return { content: [{ type: "text" as const, text }], isError: true };
}

export const NO_VERSION =
  "No version matches. Give a workbook_id, or a project id or job number (and a version number if you want one that is not the latest). Use list_queue or get_project to find them.";
export const NO_PROJECT =
  "No project matches that id or job number in this data set. Use list_queue to find it.";
export const READ_ONLY = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };
export const WRITES = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};
export const writeArgs = {
  dry_run: z
    .boolean()
    .optional()
    .describe(
      "Leave out or true: show what would change and save nothing. false: save it, and then preview_id is required.",
    ),
  preview_id: z
    .string()
    .uuid()
    .optional()
    .describe(
      "The preview_id the dry run returned. Needed with dry_run false; the other arguments must be the same as in the dry run.",
    ),
};
export const QUEUE_TWO_STEP =
  " Two steps, always: call it first without dry_run. It saves nothing and returns, for every row, exactly what would happen (create, update with each field's before and after, skip with the reason, or conflict with the candidates), plus the effect on each estimator's next two weeks. Show the person those exact changes and wait for their go. Only then call it again with the same arguments, dry_run false and the preview_id. A preview lasts 15 minutes and is refused if one of those shows changed meanwhile. It never deletes anything; each save returns a batch_id that undo_batch can reverse.";
export const TWO_STEP =
  " Two steps: call it first without dry_run to get the exact changes and a preview_id, show them to the person, and only after they agree call it again with the same arguments, dry_run false and that preview_id. A preview lasts 15 minutes and is refused if the version changed meanwhile. Drafts only; only the show's estimator or an admin.";
