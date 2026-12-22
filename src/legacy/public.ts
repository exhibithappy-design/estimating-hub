// The two public pages: the capacity link and the proposal room. Both are drawn by the
// prototype's own functions (capView, clientPage) from a published copy read by link, with no
// account. Nothing in public/legacy is edited: after its scripts load, a small classic script
// hands them the published copy and a render() that draws only the public page.
import { capacityCheck } from "@/lib/capacity.functions";
import { loadLegacyPublic } from "./loader";
import { publicClient } from "./public-client";
import { tellConfirmed } from "./emails";
import { ESTIMATING_HOST, isRoomSlug, PROPOSAL_HOST } from "./storage-rules";
import { todayIn } from "./today";

type Doc = Record<string, unknown>;

interface PublicWindow {
  __ehPublic?: unknown;
  __ehCapacityTake?: (next: unknown) => void;
  __ehRoom?: () => { concept: string; confirmed: unknown };
  veConfirm: () => void;
  veUnconfirm: (id: string) => void;
  deckGet: (id: string) => Promise<{ buf: ArrayBuffer } | null>;
  toast: (message: string) => void;
}

const page = (): PublicWindow => window as unknown as PublicWindow;

function run(source: string): void {
  const script = document.createElement("script");
  script.textContent = source;
  document.head.appendChild(script);
  script.remove();
}

// Shared by both pages: nothing is saved, and the page keeps its scroll position on a redraw.
const QUIET =
  "scheduleSave = function () {}; saveNow = function () {}; flushSave = function () {};";
const DRAW =
  "var draw = function (html) { document.documentElement.setAttribute('data-eh', UI.theme);" +
  " var L = document.getElementById('layer'), SK = {};" +
  " document.querySelectorAll('[data-sk]').forEach(function (el) { SK[el.dataset.sk] = [el.scrollTop, el.scrollLeft]; });" +
  " L.innerHTML = html + (S.toast ? '<div class=\"toast\" role=\"status\">' + esc(S.toast) + '</div>' : '');" +
  " document.querySelectorAll('[data-sk]').forEach(function (el) { var v = SK[el.dataset.sk]; if (v) { el.scrollTop = v[0]; el.scrollLeft = v[1]; } }); };";

// ---------- capacity ----------

// The published copy holds the rows the prototype's public view lists (dates, status, load),
// the planned hours for each, the team's names and time off without reasons. With no copy,
// or the page switched off, the prototype's own "This page is switched off" page shows.
const CAPACITY =
  "(function () { var D = window.__ehPublic;" +
  QUIET +
  DRAW +
  " PROJ = []; WBK = {}; NOTES = []; ALT = null; DMODE = 'clean'; DIR = null; W = null;" +
  // Called again whenever a newer copy arrives, so an open page follows the Hub without a reload.
  " var take = function (D) { var doc = D.doc, photos = D.photos || {};" +
  " if (doc) { TEAM = doc.team.map(function (t) { return { name: t.name, role: t.role, active: t.active, avatar: photos[t.avatar] || '' }; });" +
  " TCFG = { weekHrs: doc.weekHrs, ooo: doc.ooo.map(function (e) { return { id: e.id, name: e.name, from: e.from, to: e.to, half: e.half, reason: '', src: 'manual', by: '' }; })," +
  " cap: { on: true, names: doc.names } };" +
  " var rows = doc.rows; capRows = function () { return rows; }; qPlan = function (q) { return q.plan; }; }" +
  " else { TEAM = []; TCFG = { weekHrs: 30, ooo: [], cap: { on: false, names: false } }; }" +
  " S.pubAt = D.at || ''; S.pubSample = !!D.sample; }; take(D);" +
  " S.layer = 'home'; S.page = 'queue'; S.pub = true;" +
  " render = function () { document.documentElement.classList.add('pubopen'); draw(capView());" +
  " var g = document.querySelector('.gscroll'); if (g) g.scrollLeft = S.gx != null ? S.gx : Math.max(0, +g.dataset.today - 320); };" +
  " window.__ehCapacityTake = function (D) { take(D); render(); };" +
  " render(); })();";

// How often an open page asks whether the Hub has changed. The server remakes the copy within
// a minute of a change, so the page follows it without a reload.
const CAPACITY_CHECK_MS = 20_000;
const NUDGE_EVERY = 3;

interface CapacityCopy {
  doc?: Doc;
  photos?: Doc;
  /** When the server last made this copy. */
  updated_at?: string;
}

async function readCapacity(sample: boolean): Promise<CapacityCopy | null> {
  const { data, error } = await publicClient().rpc(
    sample ? "public_capacity_sample" : "public_capacity_page",
  );
  if (error) {
    console.error(error.message);
    return null;
  }
  return data as CapacityCopy | null;
}

// One permanent address, /capacity: no code, and always the live set's published copy.
// /capacity?sample=true is the same page drawn from the sample set's copy, marked "Sample data".
export async function showCapacity(sample = false): Promise<void> {
  // If the Hub changed since the copy was made, the server makes it again before it is read.
  await capacityCheck({ data: { sample } }).catch(() => undefined);
  const found = await readCapacity(sample);
  const doc = found?.doc ?? null;
  const today = typeof doc?.["today"] === "string" ? doc["today"] : todayIn(new Date());
  await loadLegacyPublic(today, () => {
    page().__ehPublic = { doc, photos: found?.photos ?? {}, at: found?.updated_at ?? "", sample };
    run(CAPACITY);
  });
  followCapacity(sample, found?.updated_at ?? "", today);
}

// Keeps an open page current: asks for the copy while the tab is showing, and redraws in place
// (same view, same scroll) when it is a newer one or the page was switched on or off. A new day
// reloads, because the prototype's date is set once at load.
function followCapacity(sample: boolean, at: string, today: string): void {
  let shown = at;
  let busy = false;
  let asked = 0;
  const check = async (): Promise<void> => {
    if (busy || document.visibilityState !== "visible") return;
    busy = true;
    try {
      // About once a minute the server is asked to catch up with the Hub, if anything changed.
      if (++asked % NUDGE_EVERY === 0) await capacityCheck({ data: { sample } }).catch(() => undefined);
      const { data, error } = await publicClient().rpc(
        sample ? "public_capacity_sample" : "public_capacity_page",
      );
      if (error) return; // offline or a blip: keep what is on screen and ask again later
      const copy = data as CapacityCopy | null;
      const stamp = copy?.updated_at ?? "";
      if (stamp === shown) return;
      const day = copy?.doc?.["today"];
      if (typeof day === "string" && day !== today) {
        window.location.reload();
        return;
      }
      shown = stamp;
      const next = { doc: copy?.doc ?? null, photos: copy?.photos ?? {}, at: stamp, sample };
      page().__ehPublic = next;
      page().__ehCapacityTake?.(next);
    } finally {
      busy = false;
    }
  };
  window.setInterval(() => void check(), CAPACITY_CHECK_MS);
  document.addEventListener("visibilitychange", () => void check());
}

// ---------- proposal room ----------

interface RoomPart {
  concept: string;
  valid_until: string;
  head: Doc;
  body: Doc | null;
  confirmed: Doc | null;
}

// Each published concept becomes the one project and version the prototype's proposal room
// reads: the frozen snapshot, the render, and nothing else of the workbook. A room past its
// valid-until day arrives without its contents and shows the prototype's expired page.
const ROOM =
  "(function () { var D = window.__ehPublic, RW = {}, keep = null, drawn = false, head = D.rooms[0].head;" +
  QUIET +
  DRAW +
  " var pj = { id: 'room', client: head.client, jobno: head.jobno, show: head.show || '', status: 'active', est: '', wbs: [] };" +
  " if (head.concepts) pj.concepts = head.concepts; if (head.picked) pj.picked = head.picked;" +
  " WBK = {}; D.rooms.forEach(function (r) { var b = r.body, h = r.head, big = h.kind === 'ballpark';" +
  " var snap = b ? b.pub.snap : { kind: h.kind, wbId: h.wbId, vno: 0, round: '', client: h.client, show: h.show, title: h.title, venue: h.venue, booth: h.booth," +
  " boothNo: h.boothNo, expires: r.valid_until, rep: h.rep || {}, buckets: [], subtotal: 0, tax: 0, taxLabel: '', gc: { mode: 'none', ready: false, amount: 0, note: '', rows: [], groups: [] }," +
  " total: 0, grand: 0, P: null, areas: null, tl: null, deck: null, ve: null };" +
  " var wb = b ? b.wb : { id: h.wbId, vno: 0, concept: r.concept || null, version: { phase: big ? 'Big Idea' : 'C&C', status: 'Issued' }, job: {} };" +
  " wb = Object.assign({}, wb, { pid: 'room', img: { kind: 'upload', data: b ? b.img : '' } }); if (!wb.concept) delete wb.concept;" +
  " if (r.confirmed) wb.ve = { on: false, sets: [], confirmed: r.confirmed };" +
  " WBK[wb.id] = wb; pj.wbs.push(wb.id); if (b && b.rw) RW[wb.id] = b.rw;" +
  " var pub = { wbId: wb.id, vno: wb.vno, at: b ? b.pub.at : '', by: '', n: b ? b.pub.n : 1, snap: snap };" +
  " if (r.concept) { pj.pubc = pj.pubc || {}; pj.pubc[r.concept] = pub; } else pj.pub = pub; });" +
  " PROJ = [pj]; NOTES = []; ALT = null; DMODE = 'clean';" +
  " var first = D.rooms.filter(function (r) { return r.body; })[0] || D.rooms[0];" +
  " W = WBK[first.head.wbId]; S.layer = 'wb'; S.wbId = W.id; S.projId = 'room'; S.pub = false;" +
  " S.cp = { src: 'pub', concept: first.concept || null, view: first.head.kind === 'ballpark' ? 'present' : 'proposal', sub: 'full', slide: 0, expired: false };" +
  // The snapshot already carries the timeline and the points as they stood at publish.
  " tlLive = function (s) { return s; }; rwQuote = function (wb) { return (wb && RW[wb.id]) || null; };" +
  " rwSet = function () {}; rwCommit = function () {}; rwSlide = function () {};" +
  " window.__ehRoom = function () { var cur = cpCur(), w = cur.s && WBK[cur.s.wbId]; return { concept: cur.c || '', confirmed: (w && w.ve && w.ve.confirmed) || null }; };" +
  // The room is the whole page: it cannot be closed, and the staff-only bar is not part of it.
  " render = function () { if (!S.cp) S.cp = keep; keep = S.cp; draw(clientPage());" +
  " var L = document.getElementById('layer'), bar = L.querySelector('.cpint'); if (bar) bar.remove();" +
  " var expired = L.querySelector('.cpexp'); if (expired) { var body = expired.closest('.cpbody'); if (body) body.classList.remove('proposal'); }" +
  " var wrap = L.querySelector('.cpwrap'); if (wrap) { wrap.setAttribute('aria-label', 'Proposal room'); if (drawn) wrap.classList.add('noanim'); } drawn = true; };" +
  " render(); })();";

export type RoomResult = "shown" | "none";

export async function showRoom(slug: string): Promise<RoomResult> {
  if (!isRoomSlug(slug)) return "none";
  const cloud = publicClient();
  const { data, error } = await cloud.rpc("public_room", { _slug: slug });
  if (error) throw new Error(error.message);
  const found = data as { today?: string; rooms?: RoomPart[] } | null;
  const rooms = found?.rooms ?? [];
  if (rooms.length === 0) return "none";
  await loadLegacyPublic(found?.today ?? todayIn(new Date()), () => {
    const w = page();
    w.__ehPublic = { rooms };
    run(ROOM);

    // What the client confirms is kept with the room, so it is there when they come back and
    // for the account team.
    const keepConfirmed = (): void => {
      const now = w.__ehRoom?.();
      if (!now) return;
      void cloud
        .rpc("room_confirm", { _slug: slug, _concept: now.concept, _confirmed: now.confirmed })
        .then(({ data: saved, error: failed }) => {
          if (failed || saved !== true)
            w.toast("That could not be saved. Please tell your account team.");
          // The job team hears of a confirmation by email; an undo tells nobody.
          else if (now.confirmed) tellConfirmed(slug, now.concept);
        });
    };
    const veConfirm = w.veConfirm;
    w.veConfirm = () => {
      veConfirm();
      keepConfirmed();
    };
    const veUnconfirm = w.veUnconfirm;
    w.veUnconfirm = (id) => {
      veUnconfirm(id);
      keepConfirmed();
    };

    // The design deck comes from the published room's own file.
    const decks = new Map<string, { buf: ArrayBuffer }>();
    w.deckGet = async (id) => {
      const hit = decks.get(id);
      if (hit) return hit;
      if (!/^[a-z0-9]+$/i.test(id)) return null;
      const file = await cloud.storage.from("decks").download(`live/${id}.pdf`);
      if (file.error) return null;
      const made = { buf: await file.data.arrayBuffer() };
      decks.set(id, made);
      return made;
    };
  });
  return "shown";
}

/** Where a visitor goes when an address on the proposal domain is not a room. */
export function leaveProposalHost(): boolean {
  if (window.location.hostname !== PROPOSAL_HOST) return false;
  window.location.replace(`https://${ESTIMATING_HOST}/`);
  return true;
}
