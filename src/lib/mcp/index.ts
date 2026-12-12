// The Estimating Hub's MCP server: read tools only. Each call runs as the signed-in person.
import { auth, defineMcp } from "@lovable.dev/mcp-js";

import findComparables from "./tools/find-comparables";
import getCapacity from "./tools/get-capacity";
import getFlags from "./tools/get-flags";
import getProject from "./tools/get-project";
import getProposalRoom from "./tools/get-proposal-room";
import getRateCard from "./tools/get-rate-card";
import getSummary from "./tools/get-summary";
import getTime from "./tools/get-time";
import getTimeline from "./tools/get-timeline";
import getWorkbook from "./tools/get-workbook";
import listQueue from "./tools/list-queue";
import listTimeOff from "./tools/list-time-off";
import searchInventory from "./tools/search-inventory";

// Vite inlines the project ref at build time; the sentinel only lets the tool list be read
// without it and can never validate a real token.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "exhibit-happy-estimating-hub",
  title: "Exhibit Happy | Estimating Hub",
  version: "0.1.0",
  instructions:
    'Read-only tools for the Exhibit Happy Estimating Hub. Every call runs as the signed-in person and returns only what they can see in the app. Data is live by default; pass dataset: "sample" only when asked for the sample set. Start with list_queue or get_project to find a show and its version ids, then get_summary for money, get_workbook for lines, get_flags for what needs checking. Money is in US dollars to the cent, dates are YYYY-MM-DD, margins and markups are decimals (0.44 is 44%). Queue and capacity tools never return prices. Nothing here changes data.',
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    listQueue,
    getProject,
    getWorkbook,
    getSummary,
    getFlags,
    getCapacity,
    listTimeOff,
    getTimeline,
    getProposalRoom,
    searchInventory,
    getRateCard,
    findComparables,
    getTime,
  ],
});
