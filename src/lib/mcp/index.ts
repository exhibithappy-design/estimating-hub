// The Estimating Hub's MCP server: read tools, and write tools that preview before they save.
// Each call runs as the signed-in person.
import { auth, defineMcp } from "@lovable.dev/mcp-js";

import importPastJobs from './tools/import-past-jobs';
import listPastJobs from './tools/list-past-jobs';
import repricePreview from './tools/reprice-preview';
import startPastProject from './tools/start-project-from-past-job';
import checkAvailability from "./tools/check-availability";
import closeQueueProjects from "./tools/close-queue-projects";
import compareToBallpark from "./tools/compare-to-ballpark";
import diffVersions from "./tools/diff-versions";
import findComparables from "./tools/find-comparables";
import getCapacity from "./tools/get-capacity";
import getOpenings from "./tools/get-openings";
import getDataHealth from "./tools/get-data-health";
import getFlags from "./tools/get-flags";
import getProject from "./tools/get-project";
import getProposalRoom from "./tools/get-proposal-room";
import getRateCard from "./tools/get-rate-card";
import getSummary from "./tools/get-summary";
import getTime from "./tools/get-time";
import getTimeline from "./tools/get-timeline";
import getWorkbook from "./tools/get-workbook";
import importFastLane from "./tools/import-fast-lane";
import importPreEstimator from "./tools/import-pre-estimator";
import listQueue from "./tools/list-queue";
import listTimeOff from "./tools/list-time-off";
import matchItems from "./tools/match-items";
import saveMeetingNotes from "./tools/save-meeting-notes";
import searchInventory from "./tools/search-inventory";
import setBoothSections from "./tools/set-booth-sections";
import setJobDetails from "./tools/set-job-details";
import suggestDataFixes from "./tools/suggest-data-fixes";
import tracePrice from "./tools/trace-price";
import undoBatch from "./tools/undo-batch";
import upsertLines from "./tools/upsert-lines";
import upsertQueueProjects from "./tools/upsert-queue-projects";

// Vite inlines the project ref at build time; the sentinel only lets the tool list be read
// without it and can never validate a real token.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "exhibit-happy-estimating-hub",
  title: "Exhibit Happy | Estimating Hub",
  version: "0.5.0",
  instructions:
    'Tools for the Exhibit Happy Estimating Hub. Every call runs as the signed-in person, with the same permissions as the app. Data is live by default; pass dataset: "sample" only when asked for the sample set. Reading: start with list_queue or get_project to find a show and its version ids, then get_summary for money, get_workbook for lines, get_flags for what needs checking; trace_price explains one line, diff_versions and compare_to_ballpark explain movement, check_availability and match_items help with inventory. get_openings names when estimating could likely take a new show, the same answer as the public capacity page; when its status is queue_not_current it gives no openings, so say the queue is not up to date. Past jobs: import_past_jobs reviews and imports locked V2.5 history with explicit outcomes, list_past_jobs finds revisions, reprice_preview compares today’s rates, and start_project_from_past_job previews then creates a separate live draft. Historical imports never notify. Writing: other write tools change draft versions only, and only for the show\'s estimator or an admin. Each one is two steps: call it first as a dry run (the default), show the person exactly what it would change and what it does to the total, and only when they agree call it again with the same arguments, dry_run false and the preview_id. A preview lasts 15 minutes. Lines a person entered or edited are never overwritten; they come back as skipped. Every line written shows "Filled by Claude" in the app until a person accepts it there; accepting, issuing, publishing and signing are done by people in the app, never here. Each saved change returns a batch_id that undo_batch can reverse. Keeping the queue current from outside the Hub (the P2E channel, a photo of the whiteboard): upsert_queue_projects adds or updates shows that have no version yet, up to 50 in one call, and close_queue_projects moves delivered or cancelled shows out of the queue and capacity. Both are dry run first; show the person every row and wait for their go; show the candidates of a conflict to the person and never pick one yourself. No tool deletes a show. Money is in US dollars to the cent, dates are YYYY-MM-DD, margins and markups are decimals (0.44 is 44%). Queue and capacity tools never return prices. Data health: get_data_health reads the gaps in the published rate card; suggest_data_fixes proposes values and, with dry_run false, files them as reports for an admin to accept in the app. No tool changes the rate card.',
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [
    importPastJobs, listPastJobs, repricePreview, startPastProject,
    listQueue,
    getProject,
    getWorkbook,
    getSummary,
    getFlags,
    getCapacity,
    getOpenings,
    listTimeOff,
    getTimeline,
    getProposalRoom,
    searchInventory,
    getRateCard,
    findComparables,
    getTime,
    checkAvailability,
    matchItems,
    tracePrice,
    compareToBallpark,
    diffVersions,
    importPreEstimator,
    upsertLines,
    setJobDetails,
    setBoothSections,
    importFastLane,
    saveMeetingNotes,
    undoBatch,
    upsertQueueProjects,
    closeQueueProjects,
    getDataHealth,
    suggestDataFixes,
  ],
});
