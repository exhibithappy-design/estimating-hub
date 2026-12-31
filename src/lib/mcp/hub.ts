import {allPages,loadLightWorkbooks,pagedQuery} from '../past-summary';
// Opens the Hub for one tool call: reads what the signed-in person may read (the database's
// access rules apply to every query), puts it in the shape the prototype's script loads, and
// starts a private copy of that script over it. The same steps the app takes in the browser.
import { queueSavedAt } from "../capacity-rules";
import { ToolError, type ToolContext } from "@lovable.dev/mcp-js";

import { buildState, mergeMe, type DbRole, type HubUser } from "../../legacy/auth-rules";
import {
  visibleProject,
  buildBlob,
  buildRCS,
  buildTimeOff,
  modeOf,
  sampleShift,
  shiftDates,
  withViewTime,
  type Dataset,
  type RateCardRow,
} from "../../legacy/storage-rules";
import { todayIn } from "../../legacy/today";
import { ME_KEY, STORE_KEY, startEngine, type HubEngine } from "./engine";
import { supabaseForUser } from "./supabase";

type Doc = Record<string, unknown>;
const asDoc = (v: unknown): Doc => (v && typeof v === "object" ? (v as Doc) : {});

export interface Hub {
  engine: HubEngine;
  dataset: Dataset;
  me: HubUser;
  db: ReturnType<typeof supabaseForUser>;
  /** Days the sample set is shown moved forward; 0 for live data. */
  days: number;
  /** When each show and version was last saved, as read for this call. */
  savedAt: { projects: Map<string, string>; workbooks: Map<string, string> };
}

export async function openHub(ctx: ToolContext, dataset: Dataset = "live",fullRefs:import("./engine").WorkbookRef[]=[]): Promise<Hub> {
  if (!ctx.isAuthenticated()) throw new ToolError("Sign in to the Estimating Hub first.");
  const userId = ctx.getUserId();
  const db = supabaseForUser(ctx);
  const [
    profiles,
    roles,
    projects,
    workbooks,
    rates,
    team,
    contacts,
    settings,
    off,
    reasons,
    viewed,
    rooms,
    pastReviews,
    canonicalClients,
    filingRows,
  ] = await Promise.all([
    pagedQuery<any>(db.from("profiles").select("user_id,name,email")),
    pagedQuery<any>(db.from("user_roles").select("user_id,role")),
    allPages(o=>db.from("projects").select("id,doc,updated_at").is("deleted_at",null).eq("dataset",dataset).order("id").range(o,o+199)),
    import('../past-summary.server').then(m=>loadLightWorkbooks(db,[dataset],undefined,m.serverRebuild(db))),
    pagedQuery<any>(db.from("rate_cards").select("version,status,published_at,published_by,note,doc,meta").order("updated_at").order("version")),
    pagedQuery<any>(db.from("team").select("name,doc").eq("dataset", dataset).order("sort_order").order("id")),
    // The cross-department people are one live list, shown with both data sets.
    pagedQuery<any>(db.from("contacts").select("id,doc").eq("dataset", "live").order("seq")),
    db.from("settings").select("key,doc").eq("dataset", dataset).eq("key", "TCFG"),
    pagedQuery<any>(db.from("time_off").select("id,doc").order("created_at").order("id")),
    pagedQuery<any>(db.from("time_off_reasons").select("time_off_id,reason")),
    pagedQuery<any>(db.from("view_time").select("workbook_id,entries").eq("dataset", "live")),
    pagedQuery<any>(db.from("rooms").select("confirmed,version_id:body->pub->>wbId")),
    pagedQuery<any>(db.from("past_job_reviews").select("workbook_id,issue_key").eq("issue_key","rates-to-review")),
    pagedQuery<any>(db.from("clients").select("id,name,combined_into").order("id")),
    pagedQuery<any>(db.from("projects").select("id,client_id,show_id,filing_year").eq("dataset",dataset).is("deleted_at",null).order("id")),
  ]);
  const failed = [
    profiles,
    roles,
    projects,
    workbooks,
    rates,
    team,
    contacts,
    settings,
    off,
    reasons,
    viewed,
    rooms,
    pastReviews,canonicalClients,filingRows,
  ].find((r) => r.error);
  if (failed?.error) {
    console.error("[mcp] read failed", failed.error.message);
    throw new ToolError("The Estimating Hub could not be read just now. Try again.");
  }

  const state = userId
    ? buildState(
        userId,
        (profiles.data ?? []) as { user_id: string; name: string; email: string }[],
        (roles.data ?? []) as { user_id: string; role: DbRole }[],
      )
    : null;
  // The app signs an account without a role straight out again; it gets nothing here either.
  if (!state) throw new ToolError("This account has no access to the Estimating Hub.");

  const today = todayIn(new Date());
  const days = sampleShift(dataset, today);
  const live = dataset === "live";

  const extras = new Map<string, Doc[]>();
  if (live)
    for (const r of (viewed.data ?? []) as { workbook_id: string; entries: unknown }[]) {
      const entries = Array.isArray(r.entries) ? (r.entries as Doc[]) : [];
      extras.set(r.workbook_id, [...(extras.get(r.workbook_id) ?? []), ...entries]);
    }
  const confirmedOn = new Map<string, Doc>();
  if (live)
    for (const r of (rooms.data ?? []) as { confirmed: Doc | null; version_id: string | null }[])
      if (r.version_id && r.confirmed) confirmedOn.set(r.version_id, r.confirmed);

  const PROJ = ((projects.data ?? []) as { id: string; doc: Doc }[]).map((r) =>
    shiftDates(r.doc, days),
  );
  const WBK: Record<string, Doc> = {};
  for (const r of (workbooks.data ?? []) as { id: string; doc: Doc }[]) {
    const shown = shiftDates(r.doc, days);
    const more = extras.get(r.id);
    const doc = more ? withViewTime(shown, more) : shown;
    const confirmed = confirmedOn.get(r.id);
    WBK[r.id] = confirmed ? { ...doc, ve: { ...asDoc(doc["ve"]), confirmed } } : doc;
  }

  PROJ.splice(0,PROJ.length,...PROJ.map(p=>visibleProject(p,WBK)));

  for(const ref of fullRefs){const p=PROJ.find(p=>p['id']===ref.project||p['jobno']===ref.project);const ids=ref.workbook?[ref.workbook]:Array.isArray(p?.['wbs'])?p['wbs'] as string[]:[];for(const id of ids){if(!WBK[id]?.['_summary'])continue;const full=await db.from('workbooks').select('doc').eq('dataset',dataset).eq('id',id).is('deleted_at',null).single();if(full.error)throw new ToolError('The full past job could not be read. Try again.');WBK[id]=full.data.doc;}}
  const built = buildRCS((rates.data ?? []) as RateCardRow[]);
  if (!built) throw new ToolError("No published rate card was found.");
  // The last ExhibitForce sync and the proposal names reviewed in the Hub, as the app loads them.
  // A failed read leaves them out: the tools then answer as before the sync existed.
  const [efState, names] = await Promise.all([
    db.from("sync_state").select("doc").eq("key", "exhibitforce").maybeSingle(),
    pagedQuery<any>(db.from("proposal_names").select("id,doc")),
  ]);
  const ef = asDoc((efState.data as { doc?: unknown } | null)?.doc);
  // One inventory for both data sets: the live ExhibitForce list (Alex, Dec 22 2026).
  const RCS = built;

  const reasonOf = new Map(
    ((reasons.data ?? []) as { time_off_id: string; reason: string }[]).map((r) => [
      r.time_off_id,
      r.reason,
    ]),
  );
  const ooo = buildTimeOff(
    ((off.data ?? []) as { id: string; doc: Doc | null }[])
      .filter((r) => r.doc)
      .map((r) => ({ id: r.id, doc: r.doc })),
    reasonOf,
  );
  const tcfg = ((settings.data ?? []) as { key: string; doc: Doc }[])[0]?.doc;
  const teamRows = (team.data ?? []) as { name: string; doc: Doc }[];
  const contactRows = (contacts.data ?? []) as { id: string; doc: Doc }[];

  const blob = buildBlob({
    RCS,
    mode: modeOf(dataset),
    current: { PROJ, WBK, NOTES: [], MARKS: null },
    alt: null,
    TEAM: teamRows.length ? teamRows.map((r) => r.doc) : null,
    // As in the app: each set has its own team and settings; time off and the people are live
    // data, and the sample set never builds a directory of its own from its shows.
    DIR:
      !live || contactRows.length
        ? { contacts: contactRows.map((r) => r.doc), feedback: [] }
        : null,
    TCFG: live ? { ...(tcfg ?? { weekHrs: 30 }), ooo } : tcfg,
  });

  const engine = await startEngine(today, {
    [STORE_KEY]: JSON.stringify(blob),
    "eh-canonical-clients":JSON.stringify(canonicalClients.data||[]),
    "eh-filing":JSON.stringify(Object.fromEntries((filingRows.data||[]).map((r:any)=>[r.id,r]))),
    [ME_KEY]: JSON.stringify(mergeMe(null, state.self)),
    "eh-ef-sync": JSON.stringify(ef),
    "eh-past-reviews": JSON.stringify(pastReviews.data||[]),
    // When each show and version was last saved: the openings check reads the newest of the queue's.
    "eh-queue-at": JSON.stringify(queueSavedAt(projects.data, workbooks.data)),
    "eh-pnames": JSON.stringify(
      Object.fromEntries(
        ((names.data ?? []) as { id: string; doc: Doc }[]).map((r) => [r.id, r.doc]),
      ),
    ),
  });
  const emails: Record<string, string> = {};
  for (const p of (profiles.data ?? []) as { name: string; email: string }[])
    emails[p.name] = p.email;
  engine.setEmails(emails);
  const savedAt = { projects: new Map<string, string>(), workbooks: new Map<string, string>() };
  for (const r of (projects.data ?? []) as { id: string; updated_at: string }[])
    savedAt.projects.set(r.id, r.updated_at);
  for (const r of (workbooks.data ?? []) as { id: string; updated_at: string }[])
    savedAt.workbooks.set(r.id, r.updated_at);
  return { engine, dataset, me: state.self, db, days, savedAt };
}

/** A link to a version's design deck PDF that works for one hour, or null when there is none. */
export async function deckLink(hub: Hub, workbookId: string): Promise<string | null> {
  const signed = await hub.db.storage
    .from("decks")
    .createSignedUrl(`${hub.dataset}/${workbookId}.pdf`, 3600);
  return signed.error ? null : signed.data.signedUrl;
}
