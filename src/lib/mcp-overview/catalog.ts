// What the public MCP overview page (/mcp-overview) says about each tool, in plain words.
// One entry per tool in src/lib/mcp/index.ts: src/test/mcp-overview.test.ts fails when a tool
// is added, renamed or retitled there and not here. Client-safe: no server imports.

export const MCP_ADDRESS = "https://estimating.exhibithappy.com/mcp";
export const CONNECTOR_NAME = "Estimating Hub";

export type ToolEntry = {
  /** The tool's exact name on the server. */
  name: string;
  /** The tool's title on the server. */
  title: string;
  /** True when the tool can save something (always after a preview). */
  writes: boolean;
  /** One or two plain sentences for a person, not for Claude. */
  does: string;
};

export type ToolGroup = { id: string; title: string; about: string; tools: ToolEntry[] };

const read = (name: string, title: string, does: string): ToolEntry => ({
  name,
  title,
  writes: false,
  does,
});
const write = (name: string, title: string, does: string): ToolEntry => ({
  name,
  title,
  writes: true,
  does,
});

export const TOOL_GROUPS: ToolGroup[] = [
  {id:'past-jobs',title:'Past jobs and repricing',about:'Bring in history and price new work without changing what was issued.',tools:[
    write('import_past_jobs','Import past jobs','Import readable V2.5 revisions as locked history on their own rate cards. Outcome and estimator are optional; omitted outcome is Not set. Price differences never block import; Rates to review keeps a job out of repricing and Comparables until cleared in the Hub. No notifications.'),
    read('list_past_jobs','List past jobs','Find imported history by client or job number and check exact revisions.'),
    read('reprice_preview','Preview a job on today’s rates','Compare issued history with current rates and Hub math; see missing items and hand-entered rates.'),
    write('start_project_from_past_job','Start a project from a past job','Preview then create a new live draft, linked to its historical version, with the person’s new show details.')
  ]},
  {
    id: "queue",
    title: "Queue and shows",
    about: "Find a show and see where it stands.",
    tools: [
      read(
        "list_queue",
        "List the estimating queue",
        "Shows in estimating right now, soonest due first, with status, start and due date, planned hours, estimator, brand rep and where the entry came from. Can include delivered and cancelled shows. Never returns prices.",
      ),
      read(
        "get_project",
        "Get a project",
        "One show by job number: its versions, job team, booth sections, timeline and design deck.",
      ),
      read(
        "get_timeline",
        "Get a show's timeline",
        "The show's milestones in order, who owns each, and whether the timeline is approved for the proposal.",
      ),
      read(
        "get_proposal_room",
        "Get a show's proposal room",
        "Whether the proposal room is published, which version it shows, until when, and what the client can see. The link goes only to admins and the show's estimator.",
      ),
    ],
  },
  {
    id: "workbook",
    title: "Workbook and price",
    about: "Read a version and explain its numbers.",
    tools: [
      read(
        "get_workbook",
        "Get a workbook version",
        "One version line by line: quantity, cost, markup, price and booth section, grouped by step.",
      ),
      read(
        "get_summary",
        "Get a version's price summary",
        "Cost, price, margin and tax for a version, in total and by section (price with tax is the total investment), plus the Deal step: list price before discounts, the discount, and whether a manager's OK is needed.",
      ),
      read(
        "get_flags",
        "Get a version's open flags",
        "What still needs checking on a version: items not in inventory or no longer in ExhibitForce, shortages, freight quotes, margin below the floor, and names not yet reviewed for clients.",
      ),
      read(
        "trace_price",
        "Explain one line's price",
        "Why one line costs what it does: the rate card row, quantity, markup, discount, tax and any override.",
      ),
      read(
        "diff_versions",
        "Compare two versions line by line",
        "What changed between two versions: lines added, removed and repriced, and the effect on total and margin.",
      ),
      read(
        "compare_to_ballpark",
        "Compare a version to the Fast Lane ballpark",
        "How far a priced version moved from the Fast Lane ballpark, by category, biggest gaps first.",
      ),
      read(
        "find_comparables",
        "Find comparable past jobs",
        "Past signed jobs near a booth size and city, to sanity-check a price. Empty until signed jobs exist in the Hub.",
      ),
    ],
  },
  {
    id: "writes",
    title: "Filling a draft",
    about: "Every one of these shows a preview first and saves only after a yes, to a draft only.",
    tools: [
      write(
        "import_pre_estimator",
        "Load Blake's pre-estimator export into a draft",
        "Fills a draft from Blake's Pre-Estimator export. Quantities and sizes come from the export; every price comes from the Hub's rate card.",
      ),
      write(
        "upsert_lines",
        "Add or update lines on one step",
        "Adds or updates lines on one step of a draft from items and quantities you give. Prices come from the rate card.",
      ),
      write(
        "set_job_details",
        "Set a draft's job details",
        "Sets booth size, booth number, city, venue and show dates on a draft, and shows what that does to the total.",
      ),
      write(
        "set_booth_sections",
        "Add, rename or reorder booth sections",
        "Adds, renames or reorders booth sections on a draft. Never removes one.",
      ),
      write(
        "save_meeting_notes",
        "File a meeting into Meeting Notes",
        "Files a P2E or client call into Meeting Notes: summary on top, transcript underneath. Never changes what the estimator typed.",
      ),
      write(
        "import_fast_lane",
        "Log a Fast Lane ballpark on a show",
        "Logs the Fastlane Lite ballpark, its split by category and the PDF on the show. Never creates workbook lines.",
      ),
      write(
        "undo_batch",
        "Undo one batch",
        "Reverses one saved change in full. Refused if a person has edited one of those lines since.",
      ),
    ],
  },
  {
    id: "sync",
    title: "Keeping the queue current",
    about:
      "For shows that are on the whiteboard or in the P2E channel before anyone has made them in the Hub. Preview first, saved only after a yes, never deleted.",
    tools: [
      write(
        "upsert_queue_projects",
        "Add or update queue shows",
        "Adds shows to the queue, or updates shows that have no version yet, from the P2E channel or a photo of the whiteboard, up to 50 at once. Never overwrites what a person typed and never makes a duplicate.",
      ),
      write(
        "close_queue_projects",
        "Close queue shows",
        "Marks shows delivered or cancelled so they leave the queue and capacity. They stay in the client's history. Nothing is deleted.",
      ),
    ],
  },
  {
    id: "inventory",
    title: "Inventory and rate card",
    about: "Look things up before pricing.",
    tools: [
      read(
        "search_inventory",
        "Search inventory",
        "Finds rental items by item number, name or category in the inventory synced from ExhibitForce: how many we own, where, cost, retail, install hours and the proposal name.",
      ),
      read(
        "match_items",
        "Find the closest inventory items",
        "For an item number that isn't in inventory, or a plain description, the closest items we do have, with a reason for each.",
      ),
      read(
        "check_availability",
        "Check item availability for a show's dates",
        "For a show's dates: how many of an item we own, how many are held on other shows, how many are free and how many short.",
      ),
      read(
        "get_rate_card",
        "Get a rate card",
        "A published rate card: who published it and when, and its tables for labor, I&D, freight, flooring, AV and markups.",
      ),
    ],
  },
  {
    id: "team",
    title: "Capacity and time",
    about: "Who has room, who is out, where the hours went. No prices and no time-off reasons.",
    tools: [
      read(
        "get_capacity",
        "Get estimating capacity",
        "Each estimator's load for the next two weeks: shows, planned hours against available hours, percent booked.",
      ),
      read(
        "get_openings",
        "Get likely openings",
        "When estimating could likely pick up a new show: the days enough estimators have no job running and no time off, the same answer as the public capacity page. No openings are given when the queue is not up to date.",
      ),
      read(
        "list_time_off",
        "List time off",
        "Who on the estimating team is out and when. The reason shows only to the person, whoever entered it, and admins.",
      ),
      read(
        "get_time",
        "Get logged time",
        "Hours logged in workbooks by person, show and step. Estimators see their own; admins and team leads see everyone's.",
      ),
    ],
  },
  {
    id: "health",
    title: "Data health",
    about: "Gaps in the rate card and inventory. No tool changes the rate card.",
    tools: [
      read(
        "get_data_health",
        "Get data health",
        "The gaps the Data health page counts: missing install hours, prices, freight quotes and proposal names not reviewed, with the ones jobs hit most, plus what the last ExhibitForce sync found.",
      ),
      write(
        "suggest_data_fixes",
        "Suggest data fixes",
        "Suggests values for those gaps from the closest items and, when told to, files them as reports for an admin to accept in the app.",
      ),
    ],
  },
];

export const ALL_TOOLS: ToolEntry[] = TOOL_GROUPS.flatMap((group) => group.tools);

/** What stays with people, from the plugins' house rules. */
export const NEVER = [
  "Accept its own lines",
  "Clear a flag",
  "Set the Deal step",
  "Lock or issue a version",
  "Publish the proposal room",
  "Assign an estimator",
  "Publish or change the rate card",
];

export const ALWAYS = [
  {
    title: "It is you, signed in",
    text: "Claude sees exactly what you see in the Hub, and nothing more. Your role is checked on every call.",
  },
  {
    title: "Preview, then save",
    text: "Every change is shown first, with what it does to the total. It saves only after you say yes. A preview lasts 15 minutes.",
  },
  {
    title: "Drafts only",
    text: "Issued and signed versions are read only. Claude writes only to a draft, on your own shows unless you are an admin.",
  },
  {
    title: "Prices come from the Hub",
    text: "Rates, inventory and proposal names come from the rate card on that version, never from an export, a PDF or another job.",
  },
  {
    title: "Your typing wins",
    text: "A line a person entered or edited is never overwritten. Claude skips it and says so.",
  },
  {
    title: "Marked until you accept",
    text: "Every line Claude writes shows “Filled by Claude” in the app until a person accepts it there. A version can't be issued while any remain.",
  },
  {
    title: "No guessed prices",
    text: "A line the Hub can't price is marked “Needs a price” and blocks issuing until someone enters it.",
  },
  {
    title: "Undo",
    text: "Every saved change can be reversed in full, unless a person has edited those lines since.",
  },
];

/** A file size a person can read, such as "16 KB". */
export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
