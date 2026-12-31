// Appended inside the same scope as the prototype's script by engine-plugin.ts. The read half only reads:
// every number here comes from the prototype's own functions (compute, qRows, qPlan, qLoad,
// oooHrs, tlRows, areaSplit, dealWindow, exceptions, psRowLines), never from a formula written
// again. It returns plain values: money to the cent, dates as YYYY-MM-DD, people by name and
// work email. Nothing in it saves: the write half (Step 9, below) only plans a change.
/* eslint-disable */
const __emails = {};
window.EH_clients=JSON.parse(localStorage.getItem('eh-canonical-clients')||'[]');window.EH_filing=JSON.parse(localStorage.getItem('eh-filing')||'{}');
window.EH_pastReviewed = JSON.parse(localStorage.getItem('eh-past-reviews')||'[]');
const __cent = v => (v == null || v === '' || !isFinite(+v)) ? null : Math.round(+v * 100) / 100;
const __num = (v, d = 2) => (v == null || !isFinite(+v)) ? null : +(+v).toFixed(d);
const __day = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) ? v.slice(0, 10) : null;
const __str = v => { const s = String(v == null ? '' : v).trim(); return s || null; };
const __same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
const __person = n => { n = __str(n); if (!n || n === 'Unassigned' || n === 'You') return null;
  const c = ((DIR && DIR.contacts) || []).find(x => x.name === n) || {};
  return {name: n, email: __emails[n] || personEmail(n) || c.email || null}; };
const __admin = () => ME.role === 'Admin';
const __mayKey = pj => __admin() || (!!pj.est && pj.est === ME.name);
const __digits = s => String(s || '').replace(/\D/g, '');
const __tabName = id => { const t = TABS.find(x => x[0] === id); return t ? t[1] : id; };
const __status = p => (STATUS[p.status] || [p.status])[0];
const __vStatus = w => w.past ? __str(w.past.outcome) : w.signedAt ? 'Signed' : w.version.status;

function __findProject(ref) { const r = String(ref || '').trim(); if (!r) return null;
  const d = __digits(r);
  return PROJ.find(p => p.id === r) || PROJ.find(p => __same(p.jobno, r)) || (d ? PROJ.find(p => __digits(p.jobno) === d || (p.efNo && __digits(p.efNo) === d)) : null) || null; }
function __findWorkbook(a) { a = a || {};
  if (a.workbook) { const w = WBK[String(a.workbook).trim()]; if (w) return w; }
  const pj = __findProject(a.project); if (!pj) return null;
  let ids = pj.wbs.filter(id => WBK[id]);
  if (a.concept && conceptsOf(pj)) ids = ids.filter(id => (WBK[id].concept || 'A') === String(a.concept).toUpperCase());
  else if (conceptsOf(pj) && pickedOf(pj)) ids = ids.filter(id => (WBK[id].concept || 'A') === pickedOf(pj));
  if (a.version != null) { const w = ids.map(id => WBK[id]).find(x => +x.vno === +a.version); return w || null; }
  return ids.length ? WBK[ids[ids.length - 1]] : null; }
const __wbHead = w => { const pj = projOf(w); return {workbook_id: w.id, project_id: w.pid, job_no: __str(pj && pj.jobno), client: __str(pj && pj.client), show: __str(pj && pj.show),
  version_no: w.vno, label: vLabel(w), phase: PN(w.version.phase), status: __vStatus(w), concept: (pj && conceptsOf(pj)) ? (w.concept || 'A') : null,
  past_job: !!w.past, rate_card_version: __str(w.rcv), created: __day(w.created), issued: __day(w.issuedAt), signed: __day(w.signedAt), read_only: withW(w, () => lock()),
  ...(w.past ? {priced: __day(w.past.pricedDate) || __str(w.past.pricedMonth), ...(w.past.outcome === 'Signed' ? {signed_date: w.signedAt ? __day(w.signedAt) : 'Signed date not recorded'} : {})} : {}),
  estimator: __person(pj && pj.est)}; };

// ---------- queue and capacity: no prices, ever ----------
function __queueRow(q) { const p = q.p, pl = qPlan(q), base = baseProj(p) || p;
  return {project_id: base.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show), city: __str(p.city), concept: p !== base ? (p.concept || null) : null,
    booth: `${p.w}x${p.d}`, sq_ft: p.w * p.d, show_open: __day(p.showOpen),
    pricing_type: (QSTYLE[q.style] || {}).name || q.style, status: QSTATE[q.state] || q.state,
    p2e: {status: (p.p2e && p.p2e.status) || 'none', date: __day(p.p2e && p.p2e.date)},
    due: __day(q.due), overdue: qWork(q) && q.due < TODAY, start_date: __day(q.start), planned_hours: __num(pl.hrs, 1), planned_hours_is_default: qHrs(q).def,
    source: (base.src && SRC_LBL[base.src.kind]) ? base.src.kind : null, source_ref: __str(base.src && base.src.ref), source_label: srcOn(base) ? SRC_LBL[base.src.kind] : null, notes: __str(base.src && base.src.notes), planned_start: __day(pl.s), planned_end: __day(pl.e), running_late: !!pl.late,
    estimator: __person(q.est), brand_rep: __person(p.brandRep), designer: __person(p.designer),
    current_version: q.cur ? {workbook_id: q.cur.id, version_no: q.cur.vno, label: vLabel(q.cur), status: __vStatus(q.cur)} : null}; }
function __queue(f) { f = f || {};
  const who = f.estimator ? (__same(f.estimator, 'me') ? ME.name : f.estimator) : null;
  const st = f.status ? String(f.status).trim().toLowerCase() : null;
  const rows = qRows().filter(q => (!who || __same(q.est, who) || (who && q.est.toLowerCase().includes(String(who).toLowerCase())))
    && (!st || q.state === st || String(QSTATE[q.state] || '').toLowerCase() === st)
    && (!f.due_from || q.due >= f.due_from) && (!f.due_to || q.due <= f.due_to) && (!f.source || ((baseProj(q.p) || q.p).src || {}).kind === f.source));
  rows.sort((a, b) => String(a.due).localeCompare(String(b.due)));
  const out = {today: TODAY, count: rows.length, statuses: Object.values(QSTATE), shows: rows.map(__queueRow)};
  // Closed through close_queue_projects: out of the queue and of capacity, kept in history. No prices here either.
  if (f.include_closed) { const est = p => p.est && p.est !== 'You' ? p.est : 'Unassigned';
    const L = PROJ.filter(p => __isShut(p) && !(p.src && p.src.undone) && (!who || __same(est(p), who) || est(p).toLowerCase().includes(String(who).toLowerCase())) && (!f.source || (p.src || {}).kind === f.source) && !st)
      .sort((a, b) => String(b.closedAt || '').localeCompare(String(a.closedAt || '')));
    out.closed_count = L.length; out.closed_shows = L.map(p => ({project_id: p.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show), booth: `${p.w}x${p.d}`, outcome: p.status, closed_date: __day(p.closedAt), note: __str(p.closeNote),
      estimator: __person(est(p)), brand_rep: __person(p.brandRep), source: (p.src && SRC_LBL[p.src.kind]) ? p.src.kind : null, source_ref: __str(p.src && p.src.ref), has_version: p.wbs.length > 0})); }
  return out; }
const __isShut = p => p.status === 'delivered' || p.status === 'cancelled';
function __capacity() { const lim = isoOf(addDays(TODAY, 13)), all = qRows();
  const people = activeTeam().map(t => { const L = qLoad(t.name), work = all.filter(q => q.est === t.name && qWork(q));
    return {estimator: __person(t.name), role: __str(t.role), active_shows: L.count, planned_hours: __num(L.hrs, 1), capacity_hours: L.cap,
      percent_booked: L.cap ? Math.round(L.hrs / L.cap * 100) : null, next_due: __day(work.map(q => q.due).sort()[0]),
      time_off: oooNext(t.name, 13).map(e => ({from: __day(e.from), to: __day(e.to), half_day: !!e.half}))}; });
  const hrs = people.reduce((a, x) => a + (x.planned_hours || 0), 0), cap = people.reduce((a, x) => a + (x.capacity_hours || 0), 0);
  return {today: TODAY, window: {from: TODAY, to: lim}, hours_per_week: TCFG.weekHrs, estimators: people,
    team: {active_shows: people.reduce((a, x) => a + x.active_shows, 0), planned_hours: __num(hrs, 1), capacity_hours: cap, percent_booked: cap ? Math.round(hrs / cap * 100) : null,
      unassigned_shows: all.filter(q => q.est === 'Unassigned' && (qWork(q) || q.state === 'design')).length}}; }
// The public capacity page's published copy: named fields only, no prices, no planned hours
// (no qPlan data at all: the page draws from each job's start and due dates) and no time-off
// reasons. `saved` is everyone's saved profile photo by name, shown in place of a team photo.
// `sample` (the sample set's page) carries the live team's standby status by name, as the app
// shows it; its made-up names always show. Nothing here is saved.
function __capSnap(saved, sample) { saved = saved || {};
  if (sample) { if (DMODE === 'clean') return null; TCFG.cap = {on: true, names: true};
    TEAM.forEach(t => { const s = (sample.status || {})[t.name]; if (s) { t.active = s.active; t.standby = s.standby; } }); }
  else if (DMODE !== 'clean' || !TCFG.cap) return null;
  const c = TCFG.cap, keys = {}, photos = {}; let n = 0;
  const face = name => { const s = saved[name] || avSrc(name); if (!s) return ''; if (!keys[s]) { keys[s] = 'f' + (n++); photos[keys[s]] = s; } return keys[s]; };
  const rows = capRows().map(q => { const p = q.p, v = q.cur, r = q.req; return {
    p: {id: p.id, client: p.client, show: p.show, w: p.w, d: p.d, city: p.city || '', jobno: c.names ? p.jobno || '' : '', efNo: c.names ? p.efNo || '' : '',
      due: p.due, est: p.est, status: p.status, p2e: {date: p.p2e.date || '', status: p.p2e.status || ''},
      // The rep the show belongs to: name, role, team and photo only, never an email or a phone number.
      pubRep: (r => r ? {name: r.name, role: r.role, team: r.team, avatar: face(r.name)} : null)(capRep(p))},
    style: q.style, state: q.state, start: q.start, due: q.due, est: q.est,
    cur: v ? {id: v.id, vno: v.vno, created: v.created || '', issuedAt: v.issuedAt || null, version: {status: v.version.status, phase: v.version.phase}} : null,
    req: r ? {style: r.style, n: r.n, at: r.at} : null}; });
  const team = TEAM.filter(t => t.standby !== true).map(t => ({name: t.name, role: t.role || '', active: t.active !== false, avatar: face(t.name)}));
  const ooo = oooShown().map(e => ({id: e.id, name: e.name, from: e.from, to: e.to, half: !!e.half}));
  const repOrder = capRepOrder([...new Set(rows.map(r => r.p.pubRep && r.p.pubRep.name).filter(Boolean))]);
  return {doc: {today: TODAY, names: !!c.names, weekHrs: TCFG.weekHrs, team, ooo, rows, repOrder, capOpen: capOpenCfg(), holidays: capHols(), queueAt: sample ? '' : capQAt(),
    faces: Object.keys(photos).map(k => photos[k].length).join('.')}, photos}; }
// Likely openings: the page's own calculation (capOpenings, capQueue), dates and a count only.
// An estimator is open on a working day with no job running (start date through due date) and no time off.
// No prices, client or show names, planned hours or time-off reasons.
function __openings(f) { f = f || {}; const Q = capQueue(DMODE !== 'clean'), weeks = Math.max(1, Math.min(12, Math.round(+f.weeks || 8)));
  const from = f.from && f.from > TODAY ? f.from : TODAY, cfg = capOpenCfg();
  const base = {today: TODAY, window: {from, to: isoOf(addDays(from, weeks * 7 - 1))}, rules: {estimators_needed: cfg.n, working_days_in_a_row: cfg.run, company_holidays: capHols().map(h => ({date: __day(h.d), name: h.name})).filter(h => h.date >= from)},
    queue_last_updated: Q.at || null, status: Q.ok ? 'ok' : 'queue_not_current'};
  if (!Q.ok) return {...base, openings: [], next_opening: null,
    note: "Estimating's queue isn't up to date, so openings can't be shown yet. Ask in the P2E channel."};
  const L = capOpenings(from, weeks).openings.map(o => ({from: __day(o.from), to: __day(o.to), estimators_with_room: o.n}));
  return {...base, openings: L, next_opening: L[0] || null,
    note: L.length ? 'A forecast, not a promise. Estimating confirms the date in the P2E channel.' : `No likely opening in the next ${weeks} weeks. Check with estimating before you promise a date.`}; }
// For the tests: which show each hover card on the page just drawn belongs to (null for a card with no show).
const __qtJobs = () => QT.map(x => x.q ? {id: x.q.p.id, kind: x.kind || 'work'} : null);
// For the tests: one of the app's own setters, without its save and redraw (there is no page here).
function __quiet(fn) { const c = commit, t = toast; commit = function () {}; toast = function () {}; try { return fn(); } finally { commit = c; toast = t; } }
// For the tests: the public page drawn from a published copy, as a visitor's browser does it (capTake), then everything put back.
function __asPublic(D, fn) { const keep = {TEAM, TCFG, capRows, qPlan, av: {...AVATARS}, S: {pub: S.pub, pubQAt: S.pubQAt, pubReps: S.pubReps, pubAt: S.pubAt, pubSample: S.pubSample, capv: S.capv, capmode: S.capmode, capgrp: S.capgrp, qweeks: S.qweeks, qfrom: S.qfrom, qm: S.qm, qday: S.qday, qstyles: S.qstyles}};
  try { capTake(D); S.pub = true; return fn(); }
  finally { TEAM = keep.TEAM; TCFG = keep.TCFG; capRows = keep.capRows; qPlan = keep.qPlan; Object.keys(AVATARS).forEach(k => { if (!(k in keep.av)) delete AVATARS[k]; }); Object.assign(S, keep.S); } }
function __timeOff(f) { f = f || {}; const from = f.from || TODAY, to = f.to || isoOf(addDays(from, 60));
  const who = f.person ? (__same(f.person, 'me') ? ME.name : f.person) : null;
  const L = oooShown().filter(e => e.to >= from && e.from <= to && (!who || e.name.toLowerCase().includes(String(who).toLowerCase()))).sort((a, b) => a.from.localeCompare(b.from));
  return {from, to, count: L.length, entries: L.map(e => { const see = ME.name === e.name || e.by === ME.name || can('team.output');
    const o = {id: e.id, person: __person(e.name), from: __day(e.from), to: __day(e.to), half_day: !!e.half, source: e.src === 'bamboo' ? 'BambooHR' : 'Added in the Hub'};
    if (see) o.reason = __str(e.reason); return o; })}; }

// ---------- project ----------
function __timelineOf(w) { return withW(w, () => { const pj = projOf(W), T = tlPj(pj), rows = tlRows(W);
  const NG = kitNotes(T.kit, W.job.showOpen), NGS = {rental: 'On-site supervision', ind: 'Installation & Dismantle', transportation: 'Transportation'};
  return {status: tlStatus(pj) === 'confirmed' ? 'Confirmed' : 'Preliminary',
    show_kit: T.kit === 'prev' ? "Dates from a previous year's show kit" : T.kit === 'none' ? 'Show kit not available' : 'This year\'s show kit',
    not_guaranteed_notes: Object.keys(NG).map(k => ({section: NGS[k], note: NG[k]})),
    approved: T.approved ? {by: __person(T.approved.by), on: __day(T.approved.at), still_matches: T.approved.sig === tlSig()} : null,
    milestones: rows.map(r => ({id: r.id, title: r.title, from: __day(r.from), to: __day(r.to), owner: ({client: 'Client', sh: 'Steelhead', together: 'Together'})[r.owner] || __str(r.owner), shown_to_client: !!r.client, done: !!r.done, done_on: __day(r.doneAt),
      date_source: ({calc: 'Worked out from the show dates', job: 'From the job', hand: 'Set by hand', rule: 'Follows another step'})[r.src] || null, rule: __str(r.rule), out_of_order: !!r.ooo}))}; }); }
function __project(ref) { const p = __findProject(ref); if (!p) return null;
  const ws = p.wbs.map(id => WBK[id]).filter(Boolean), cur = ws.length ? (__findWorkbook({project: p.id}) || ws[ws.length - 1]) : null, fl = flOf(p);
  const versions = ws.map(w => { const s = wsum(w); return {workbook_id: w.id, version_no: w.vno, label: vLabel(w), phase: PN(w.version.phase), status: __vStatus(w), concept: conceptsOf(p) ? (w.concept || 'A') : null,
    created: __day(w.created), issued: __day(w.issuedAt), signed: __day(w.signedAt), rate_card_version: __str(w.rcv), price: w.summaryUnavailable ? null : __cent(s.sub), margin: w.summaryUnavailable ? null : __num(s.margin, 4), has_design_deck: !!w.deck, ...(w.summaryUnavailable ? {summary_unavailable: true} : {}),
      ...(w.past ? (PI => ({past_job: true, revision: pastRevLabel(w), issued_values_captured: PI.issued_values_captured, issued: PI.issued, hub_recalculation: PI.hub_recalculation, ...(PI.note ? {note: PI.note} : {})}))(__pastIssued(w)) : {})}; });
  let sections = [];
  if (cur && !cur._summary) sections = withW(cur, () => { let st = {}; try { st = bsStats(compute(W)).st; } catch (e) {} return secList(W).map(s => ({id: s.id, name: s.name || 'Section', lines: (st[s.id] || {}).n || 0, price: __cent((st[s.id] || {}).v || 0)})); });
  const pubs = (conceptsOf(p) || [null]).map(c => ({concept: c, published: !!pubOf(p, c)}));
  return {project_id: p.id, job_no: __str(p.jobno), exhibitforce_no: __str(p.efNo), client: __str(p.client), show: __str(p.show), city: __str(p.city), venue: __str(p.venue),
    booth: {width: p.w, depth: p.d, sq_ft: p.w * p.d}, show_open: __day(p.showOpen), status: __status(p), status_note: __str(p.statusNote), due: __day(p.due),
    p2e: {status: (p.p2e && p.p2e.status) || 'none', date: __day(p.p2e && p.p2e.date), notes: __str(p.p2e && p.p2e.notes)},
    big_idea: fl ? {kind: 'Fast Lane ballpark', low: __cent(fl.low), high: __cent(fl.high), date: __day(fl.date), note: __str(fl.note)} : {kind: (p.bigIdea && p.bigIdea.kind) || 'pending'},
    concepts: conceptsOf(p), picked_concept: pickedOf(p),
    job_team: {estimator: __person(p.est), designer: __person(p.designer), brand_rep: __person(p.brandRep), account_manager: __person(p.am), client_contact: __str(p.contact)},
    versions, current_workbook_id: cur ? cur.id : null, booth_sections: sections,
    timeline: cur && !cur._summary ? __timelineOf(cur) : null,
    design_deck: cur && cur.deck ? {workbook_id: cur.id, file_name: __str(cur.deck)} : null,
    proposal_room: pubs, signed: p.signed ? {workbook_id: p.signed.wid, on: __day(p.signed.at || p.signed.date)} : null}; }

// ---------- workbook lines ----------
const __LINE_SRC = {'Rental: SH Items': 'items', 'Rental: New Build': 'nb', 'Client Purchase': 'cp', 'Furniture': 'furn', 'Graphics': 'gfx', 'Random Item': 'rand'};
function __rowLines(R, row) { const L = psRowLines(R, row);
  // Sections: areaLines lists every source line in order; psDetail keeps the priced ones, in the same order.
  let secs = []; try { secs = areaLines(R, row.n).filter(x => !x.labor && x.p > 0.004).map(x => x.sec); } catch (e) {}
  const plain = L.filter(x => !x.calc), tails = {'Rental: Misc': R.misc.odcP > 0.5 ? 1 : 0, 'Furniture': R.furn.fee > 0.5 ? 1 : 0, 'Graphics': (R.gfx.fees || []).filter(f => f.price > 0.5).length}[row.n] || 0;
  const ok = row.n !== 'Rental: Labor' && secs.length === plain.length - tails;
  return L.map((x, i) => ({line_id: row.n + '#' + i, name: x.n, qty: x.q == null ? null : __num(x.q, 2), cost: __cent(x.c), markup: x.mu === 'List' ? 'List' : __num(x.mu, 3), price: __cent(x.p), price_after_discount: __cent(x.adjp),
    section: ok && !x.calc && i < secs.length && secs[i] ? secName(secs[i]) : null, source: x.calc ? 'Calculated in the step' : null})); }
function __workbook(w, steps) { return withW(w, () => { const R = compute(W), J = W.job || {};
  const want = (steps || []).map(s => String(s).trim().toLowerCase()).filter(Boolean);
  const has = id => !want.length || want.includes(id) || want.includes(__tabName(id).toLowerCase());
  const out = [];
  const tabs = []; R.main.rows.forEach(r => { if (!tabs.includes(r.tab)) tabs.push(r.tab); });
  tabs.filter(has).forEach(tab => { const rows = R.main.rows.filter(r => r.tab === tab);
    out.push({step: tab, name: __tabName(tab), in_total: true, cost: __cent(rows.reduce((a, r) => a + r.c, 0)), price: __cent(rows.reduce((a, r) => a + r.disc, 0)),
      rows: rows.map(r => ({row: r.n, cost: __cent(r.c), list_price: __cent(r.adj), discount_percent: __num(n0(W.disc[r.gr]), 2), price: __cent(r.disc), taxed: !!r.tax, price_with_tax: __cent(r.taxed), lines: __rowLines(R, r)}))}); });
  if (has('gc')) out.push({step: 'gc', name: 'GC', in_total: false, cost: null, price: __cent(R.gc.total),
    rows: [{row: 'GC', price: __cent(R.gc.total), lines: (R.gc.rows || []).filter(x => n0(x.total) > 0.004).map(x => ({name: x.cat, qty: __num(x.qty, 2), cost: __cent(x.rate), markup: __num(x.mu == null || x.mu === '' ? 1 : x.mu, 3), price: __cent(x.total), section: __str(x.group), source: null}))}]});
  if (has('creative') && R.creative && R.creative.fee > 0) out.push({step: 'creative', name: 'Creative Services', in_total: false, cost: null, price: __cent(R.creative.fee), rows: []});
  const quotes = [['av', 'avCx'], ['flooring', 'floorCx']].filter(([id]) => has(id)).flatMap(([id, path]) => (W[path] || []).filter(x => n0(x.qty) || n0(x.cost)).map(x => ({step: id, name: __str(x.desc) || 'Custom item', vendor_quote: path === 'avCx' ? !!x.quote : null, includes: __str(x.inc)})));
  const res = {...__wbHead(W), steps: out, quote_and_custom_lines: quotes, steps_available: tabs.concat(['gc', 'creative', 'client-info']), filled_by_claude: __stampsOf(W).filter(s => has(s.step))};
  if (has('client-info')) res.job = {client: __str(J.client), show: __str(J.show), city: __str(J.city), venue: __str(J.venue), hall: __str(J.hall), booth_no: __str(J.boothNo), width: J.w, depth: J.d, sq_ft: n0(J.w) * n0(J.d),
    install_start: __day(J.installStart), show_open: __day(J.showOpen), show_close: __day(J.showClose), budget: __cent(J.budget), deposit_percent: __num(J.deposit, 2), las_vegas_tax: !!R.lv,
    booth_sections: secList(W).map(s => s.name || 'Section')};
  return res; }); }

// ---------- summary and deal ----------
// A past job's totals are the workbook's issued values. The Hub's own recalculation is reported apart, with the difference, and a job
// whose issued values were never captured says so instead of passing the Hub's math off as issued (Alex, Dec 30 2026).
function __pastIssued(w) { if (!w || !w.past) return null;
  // A version whose summary could not be read or rebuilt: said so, with no figures. Never a $0 total.
  if (w.summaryUnavailable) return {issued_values_captured: null, summary_unavailable: true, note: 'Summary unavailable. This version is left out of totals until its summary can be read.', issued: null, hub_recalculation: null};
  const R = pastResult(w), M = R.main, gc = R.gc ? n0(R.gc.total) : 0;
  if (M.notCaptured) { const hs = {}; M.rows.forEach(x => { const nm = PAST_SECTIONS[x.gr]; if (nm) hs[nm] = (hs[nm] || 0) + x.disc; });
    return {issued_values_captured: false, note: PAST_NOT_CAPTURED + '. Re-import this workbook to capture them.', issued: null,
      hub_recalculation: {by_section: Object.keys(hs).map(k => ({section: k, price: __cent(hs[k])})), subtotal: __cent(M.sub + gc), tax: __cent(M.tax), total_investment: __cent(M.withTax + gc), margin: __num(M.margin, 4), difference: null, difference_percent: null, matches_issued: null}}; }
  const IS = w.issuedValues, H = M.hub;
  return {issued_values_captured: true,
    issued: {by_section: Object.keys(IS.sections).map(k => ({section: k, price: __cent(IS.sections[k])})), subtotal: __cent(IS.subtotal), discounts: IS.discounts != null ? __cent(IS.discounts) : null, tax: __cent(IS.tax), total_investment: __cent(IS.investment), margin: __num(M.margin, 4)},
    hub_recalculation: H ? {by_section: H.sections.map(x => ({section: x.name, price: __cent(x.hub), difference: __cent(x.diff)})), subtotal: __cent(H.subtotal), tax: __cent(H.tax), total_investment: __cent(H.investment),
      difference: __cent(H.diff), difference_percent: __num(H.pct * 100, 2), matches_issued: Math.abs(H.diff) < 0.005,
      note: Math.abs(H.diff) < 0.005 ? 'Matches the workbook to the cent.' : 'The issued total is kept. The recalculation is for checking only.'} : null}; }
function __summary(w) { return withW(w, () => { const R = compute(W), M = R.main, list = M.rows.reduce((a, x) => a + (+x.adj || 0), 0);
  let P = null; try { P = buildProposal(R); } catch (e) {}
  const res = {...__wbHead(W),
    totals: {cost: __cent(M.cost), list_price: __cent(list), discount: __cent(Math.max(0, list - M.sub)), price: __cent(M.sub), margin: __num(M.margin, 4), markup: __num(M.mu, 4), tax: __cent(M.tax), price_with_tax: __cent(M.withTax), margin_floor: __num(M.floor, 4),
      gc_estimate_not_in_total: __cent(R.gc ? R.gc.total : 0)},
    by_section: M.rows.filter(x => Math.abs(x.c) > 0.004 || Math.abs(x.disc) > 0.004).map(x => ({section: x.n, step: x.tab, cost: __cent(x.c), list_price: __cent(x.adj), price: __cent(x.disc),
      margin: x.disc ? __num((x.disc - x.c) / x.disc, 4) : null, markup: x.c ? __num(x.disc / x.c, 4) : null, taxed: !!x.tax, price_with_tax: __cent(x.taxed)})),
    by_booth_area: null, deal: null};
  if (P) res.proposal_sections = P.sections.map(s => ({section: s.title, list_price: __cent(s.list_price), discount: __cent(s.discount), price: __cent(s.price), taxable: !!s.taxable, not_guaranteed_note: (s.notices || [])[0] || null}));
  try { if (secList(W).length) { const A = areaSplit(R, P || undefined);
    res.by_booth_area = {adds_up_to_subtotal: !!A.exact, lines_in_no_area: A.loose, areas: A.sections.map(s => ({area: s.title, kind: ({area: 'Booth area', cat: 'Category', shared: 'Shared'})[s.kind] || s.kind, price: __cent(s.total), parts: Object.entries(s.cells || {}).map(([t, v]) => ({part: AT_NAME[t] || t, price: __cent(v)}))}))}; } } catch (e) {}
  if (W.version.phase === 'Big Idea') res.note = 'Big Idea round. The client sees a ballpark, not this price.';
  // A past job is history: the discounts as issued, and no Deal check of any kind.
  if (W.past) { res.totals.margin_floor = null; if (M.issued && W.issuedValues.discounts != null) res.totals.discount = __cent(W.issuedValues.discounts);
    res.deal = {status: pastDealStatus(W), deal_check: false, manager_ok_needed: false, priced_month: __str(W.past.pricedMonth), list_price_before_discounts: __cent(list), discount: __cent(M.issued && W.issuedValues.discounts != null ? W.issuedValues.discounts : list - M.sub), quoted_price: __cent(M.sub), quoted_margin: __num(M.margin, 4),
      discounts_percent: Object.fromEntries(Object.entries(W.disc || {}).filter(([, v]) => n0(v)).map(([k, v]) => [k, __num(v, 2)]))};
    const PI = __pastIssued(W); res.past_job = true; res.issued_values_captured = PI.issued_values_captured; res.issued = PI.issued; res.hub_recalculation = PI.hub_recalculation; if (PI.note) res.note = PI.note;
    return res; }
  let D = null; try { D = dealWindow(R, dealQuote(R)); } catch (e) {}
  if (D) { const cost = M.cost, mg = v => v ? 1 - cost / v : 0, sub = M.sub;
    // The same checks, in the same order, as the Deal step's status line.
    const st = sub < D.floor - 0.5 ? 'Below the lowest price' : mg(sub) < M.floor ? 'Needs manager approval' : Math.abs(sub - D.rec) < 25 ? 'On target' : sub < D.rec ? 'Inside the range' : 'Above target';
    res.deal = {month: D.q && D.q.mKey || null, lowest_price_for_month: __cent(D.floor), target_price: __cent(D.rec), list_price_before_discounts: __cent(list), discount: __cent(list - sub), quoted_price: __cent(sub), quoted_margin: __num(mg(sub), 4),
      status: st, manager_ok_needed: st === 'Below the lowest price' || st === 'Needs manager approval', existing_client: !!D.existing,
      discounts_percent: Object.fromEntries(Object.entries(W.disc || {}).filter(([, v]) => n0(v)).map(([k, v]) => [k, __num(v, 2)])),
      set_by: __person((W.deal || {}).by), set_on: __day((W.deal || {}).at), note: __str((W.deal || {}).note)}; }
  return res; }); }
function __flags(w) { return withW(w, () => { const R = compute(W), EX = exceptions(R, W), by = {};
  EX.forEach(e => { (by[e.tab] = by[e.tab] || []).push({flag: e.kind, detail: e.detail}); });
  const AI = __stampsOf(W).filter(s => !s.accepted);
  // The Proposal step's warning: lines whose client-facing name nobody has reviewed. It warns only and never blocks issuing.
  const NW = nameWarn(R, W), names = NW.length ? {warning: `${NW.length} item${NW.length === 1 ? ' uses' : 's use'} a name that hasn't been reviewed for clients.`, blocks_issuing: false, items: NW.map(x => ({sku: x.sku, name_on_proposal: x.name}))} : null;
  return {...__wbHead(W), open_flags: EX.length, names_not_reviewed: names, filled_by_claude_to_accept: AI.length, filled_by_claude: AI, steps: Object.entries(by).map(([tab, flags]) => ({step: tab, name: __tabName(tab), flags}))}; }); }

// ---------- proposal room ----------
function __room(ref) { const p = __findProject(ref); if (!p) return null; const key = __mayKey(p);
  const rooms = (conceptsOf(p) || [null]).map(c => { const pb = pubOf(p, c); if (!pb) return {concept: c, published: false};
    const s = pb.snap || {}, docs = cpDocs(s).map(d => d[1]);
    return {concept: c, published: true, published_on: __day(pb.at), published_by: __person(pb.by), times_published: pb.n, workbook_id: pb.wbId, version_no: pb.vno,
      valid_until: __day(s.expires), expired: !!s.expires && s.expires < TODAY,
      client_sees: {kind: s.kind === 'ballpark' ? 'Ballpark' : 'Proposal', title: __str(s.title), booth: __str(s.booth), documents: docs,
        sections: (s.buckets || []).map(b => ({section: b.name, list_price: __cent(b.list), discount: __cent(b.disc), price: __cent(b.price)})),
        subtotal: __cent(s.subtotal), tax: __cent(s.tax), total: __cent(s.total), gc_estimate: s.gc && s.gc.ready ? __cent(s.gc.amount) : null,
        by_booth_area: !!s.areas, timeline: !!s.tl, design_deck: !!s.deck, options_to_compare: !!(s.ve && ((s.ve.sets || s.ve.list || []).length || Object.keys(s.ve).length)),
        contact: s.rep ? {name: __str(s.rep.name), email: __str(s.rep.email)} : null}}; });
  const any = rooms.some(r => r.published);
  const res = {project_id: p.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show), estimator: __person(p.est), published: any, rooms};
  if (any && p.roomKey) { if (key) { res.link = `https://proposal.exhibithappy.com/${slug(p.client)}-${__digits(p.jobno)}-${p.roomKey}`; res.room_key = p.roomKey; }
    else res.link_note = 'The room link carries a private key. Only admins and the show\'s estimator can see it.'; }
  else if (any) res.link_note = 'Published before room keys. The room gets its link at the next publish.';
  return res; }

// ---------- library ----------
function __inventory(f) { f = f || {}; const RC = rcData(f.version), q = String(f.query || '').trim().toLowerCase(), cat = String(f.category || '').trim().toLowerCase(), lim = Math.max(1, Math.min(200, +f.limit || 50));
  const nq = q ? normSku(q) : '';
  // Client-owned property (Client Specific, Client Items) shows only when that category is asked for.
  const PN = pnAll(); const hit = (RC.inventory || []).filter(i => { const g = PN[normSku(i.sku)];
    return (cat ? String(i.cat || '').toLowerCase().includes(cat) : !i.client) && (!q || normSku(i.sku).includes(nq) || String(i.name || '').toLowerCase().includes(q) || (g && String(g.name || '').toLowerCase().includes(q))); });
  return {rate_card_version: (RCS.versions.find(z => z.v === f.version) || latest()).v, matches: hit.length, shown: Math.min(lim, hit.length),
    categories: q || cat ? undefined : Array.from(new Set((RC.inventory || []).map(i => i.cat))).sort(),
    synced_from_exhibitforce: __str(efState().at),
    items: hit.slice(0, lim).map(i => { const pn = propName(RC, i.sku, i); return {sku: i.sku, name: i.name, category: __str(i.cat), sub_category: __str(i.sub), color: __str(i.color), location: __str(i.loc), owned: i.owned == null ? null : +i.owned, cost: __cent(i.cost), retail: __cent(i.retail), install_hours: i.hrs == null ? null : +i.hrs, proposal_name: __str(pn.name), proposal_name_reviewed: pn.reviewed, client_owned: !!i.client, in_exhibitforce: !i.gone}; })}; }
function __rateCard(f) { f = f || {}; const V = RCS.versions.find(z => z.v === f.version) || latest(), D = V.data, t = __str(f.table);
  const head = {version: V.v, published_on: __day(V.date), published_by: __str(V.by), note: __str(V.note), versions: RCS.versions.map(z => z.v), tables: Object.keys(D).map(k => ({table: k, rows: Array.isArray(D[k]) ? D[k].length : null}))};
  if (t) { if (!(t in D)) return {...head, error: `No table named "${t}" in rate card ${V.v}.`}; return {...head, table: t, rows: D[t]}; }
  const data = {}; Object.keys(D).forEach(k => { data[k] = k === 'inventory' ? `${D[k].length} items. Ask for table "inventory", or use search_inventory.` : D[k]; });
  return {...head, data}; }
function __comparables(f) { f = f || {}; const sq = +f.sq_ft || 0, tol = f.tolerance_percent != null ? +f.tolerance_percent / 100 : 0.3, city = String(f.city || '').trim().toLowerCase(), lim = Math.max(1, Math.min(50, +f.limit || 10));
  const past = PROJ.filter(p => (p.past ? pastWon(p) : (p.signed || p.status === 'signed')) && p.wbs.length).map(p => { const w = WBK[(p.signed && p.signed.wid) || p.wbs[p.wbs.length - 1]]; return w && !pastRatesPending(w) && !w.summaryUnavailable ? {p, w} : null; }).filter(Boolean)
    .filter(({p}) => (!sq || Math.abs(p.w * p.d - sq) <= sq * tol) && (!city || String(p.city || '').toLowerCase().includes(city)));
  past.sort((a, b) => Math.abs(a.p.w * a.p.d - sq) - Math.abs(b.p.w * b.p.d - sq));
  return {count: past.length, type_filter_applied: false, jobs: past.slice(0, lim).map(({p, w}) => withW(w, () => { const R = pastResult(W), area = p.w * p.d, days = (W.idd && W.idd.days) || [];
    const crew = k => days.filter(d => d.kind === k).map(d => ({date: __day(d.date), straight_time_people: n0(d.stP), straight_time_hours: n0(d.stH), overtime_people: n0(d.otP), overtime_hours: n0(d.otH), ...(d.dt ? {double_time_hours_not_priced: n0(d.dtH)} : {})}));
    return {project_id: p.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show), city: __str(p.city), show_open: __day(p.showOpen), booth: `${p.w}x${p.d}`, sq_ft: area, past_job: !!p.past,
      price: __cent(R.main.sub), price_per_sq_ft: area ? __cent(R.main.sub / area) : null, install_hours: __num(R.id.inst, 2), dismantle_hours: __num(R.id.dm, 2), install_crew: crew('Install'), dismantle_crew: crew('Dismantle')}; }))}; }

// ---------- time ----------
function __time(f) { f = f || {}; const from = f.from || isoOf(addDays(TODAY, -30)), to = f.to || TODAY, all = can('team.output');
  const who = f.person ? (__same(f.person, 'me') ? ME.name : f.person) : null, pj = f.project ? __findProject(f.project) : null, step = f.step ? String(f.step).trim().toLowerCase() : null;
  if (f.project && !pj) return {error: 'No project matches that id or job number.'};
  const byP = {}, byJ = {}, byS = {}; let total = 0, n = 0;
  PROJ.forEach(p => { if (pj && p.id !== pj.id) return; p.wbs.forEach(id => { const w = WBK[id]; if (!w) return; (w.time || []).forEach(t => { const d = String(t.s || '').slice(0, 10);
    if (d < from || d > to) return; if (!all && t.u !== ME.name) return; if (who && !String(t.u || '').toLowerCase().includes(String(who).toLowerCase())) return;
    const tabs = t.tabs && Object.keys(t.tabs).length ? t.tabs : {'': t.secs}; let secs = 0;
    Object.entries(tabs).forEach(([tab, s]) => { if (step && tab !== step && __tabName(tab).toLowerCase() !== step) return; secs += +s || 0; byS[tab] = (byS[tab] || 0) + (+s || 0); });
    if (!secs) return; n++; total += secs; byP[t.u] = (byP[t.u] || 0) + secs; byJ[p.id] = (byJ[p.id] || 0) + secs; }); }); });
  const h = s => __num(s / 3600, 2);
  return {from, to, scope: all ? 'Everyone' : 'Your own time only', sittings: n, total_hours: h(total),
    by_person: Object.entries(byP).sort((a, b) => b[1] - a[1]).map(([u, s]) => ({person: __person(u) || {name: u, email: null}, hours: h(s)})),
    by_project: Object.entries(byJ).sort((a, b) => b[1] - a[1]).map(([id, s]) => { const p = PROJ.find(x => x.id === id); return {project_id: id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show), hours: h(s)}; }),
    by_step: Object.entries(byS).sort((a, b) => b[1] - a[1]).map(([tab, s]) => ({step: tab || null, name: tab ? __tabName(tab) : 'Not tied to a step', hours: h(s)}))}; }

// =====================================================================
// Step 9. Write tools: these only plan. Each returns what would change and the changed parts
// of the record; the tool decides whether that is shown (dry run) or saved. Marks and line
// lookups are the app's own (aiLine, aiOpen), so the app and the tools agree on every line.
// =====================================================================
const __eq = (a, b) => JSON.stringify(a === undefined ? null : a) === JSON.stringify(b === undefined ? null : b);
const __aid = () => 'a' + Math.random().toString(36).slice(2, 10);
const __strip = o => { const c = clone(o); delete c.aid; return c; };
const __iso = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const WRITE_STEPS = ['steelhead-items', 'rental-misc', 'new-build', 'client-purchase', 'flooring', 'av', 'furniture', 'graphics', 'logos', 'random-item', 'gc'];
function __mayWrite(w) { const pj = projOf(w); if (!pj) return 'That version has no show.';
  if (w.signedAt) return `v${w.vno} is signed. Signed versions are read only.`;
  if (w.version.status !== 'Draft') return `v${w.vno} is issued. Issued versions are read only. Start the next version in the app, then write to that draft.`;
  if (!__admin() && pj.est !== ME.name) return `This show is ${pj.est && pj.est !== 'Unassigned' ? 'assigned to ' + pj.est : 'not assigned to anyone'}. You can change only shows assigned to you.`;
  if (withW(w, () => lock())) return 'This version is read only: its show is closed, or another concept was picked.';
  return null; }
function __asPerson(a, fn) { const w = __findWorkbook(a); if (!w) return; const c0 = commit, t0 = toast; commit = () => {}; toast = () => {}; try { withW(w, fn); } finally { commit = c0; toast = t0; } }
const __needLabel = n => n === 'price' ? 'Needs a price' : n === 'dt' ? 'Double time: needs a rate' : null;
function __stampsOf(w) { const A0 = w.ai || {}; return Object.keys(A0).filter(k => A0[k] && aiLine(k, w)).map(k => ({line_id: k, step: A0[k].tab, name: A0[k].n || null, tool: A0[k].tool, source: A0[k].src || null, filled_on: __day(A0[k].at), batch_id: A0[k].batch, needs: __needLabel(aiNeed({key: k, ...A0[k]}, w)),
  accepted: !!A0[k].ok, accepted_by: A0[k].ok ? __str(A0[k].ok.by) : null, accepted_on: A0[k].ok ? __day(A0[k].ok.at) : null})); }
function __run(w, meta, fn) { return withW(w, () => { const no = __mayWrite(W); if (no) return {ok: false, error: no};
  const t0 = compute(W).main, before = clone(W), ctx = {...meta, changes: [], skipped: [], unchanged: 0, undo: [], notes: [], extra: {}};
  const err = fn(ctx); if (err) return {ok: false, error: err};
  PC.clear(); const t1 = compute(W).main, patch = {}, gone = [];
  new Set(Object.keys(before).concat(Object.keys(W))).forEach(k => { if (__eq(before[k], W[k])) return; if (W[k] === undefined) gone.push(k); else patch[k] = clone(W[k]); });
  if (Object.keys(patch).length && Array.isArray(W.secs)) patch.secs = clone(W.secs);
  return {ok: true, target: {table: 'workbooks', id: W.id}, patch, gone, undo: ctx.undo,
    report: {...__wbHead(W), changes: ctx.changes, skipped: ctx.skipped, unchanged: ctx.unchanged, notes: ctx.notes, ...ctx.extra,
      total: {price_before: __cent(t0.sub), price_after: __cent(t1.sub), change: __cent(t1.sub - t0.sub), price_with_tax_before: __cent(t0.withTax), price_with_tax_after: __cent(t1.withTax)}}}; }); }
function __mark(ctx, key, tab, name, v) { W.ai = W.ai || {}; W.ai[key] = {tab, tool: ctx.tool, at: ctx.at, batch: ctx.batch, src: ctx.src || null, n: name, v: clone(v)}; }
// A line in a list. `find` picks the line this call means; a line a person entered or edited is left alone.
function __putList(ctx, list, tab, name, find, vals, opt) { opt = opt || {}; let L = getPath(W, list); if (!Array.isArray(L)) { setPath(W, list, []); L = getPath(W, list); }
  const o = L.find(x => x && find(x)), keys = Object.keys(vals);
  if (!o) { const n = {...(opt.tpl || {}), ...vals, aid: __aid()}; L.push(n); const key = `l:${list}:${n.aid}`; __mark(ctx, key, tab, name, __strip(n));
    ctx.undo.push({key, name, before: null, after: __strip(n)}); ctx.changes.push({line_id: key, step: tab, action: 'add', name, old: null, new: vals}); return n; }
  const key0 = o.aid ? `l:${list}:${o.aid}` : null, st = key0 && (W.ai || {})[key0];
  if (keys.every(k => __eq(o[k], vals[k]))) { ctx.unchanged++; return o; }
  const mine = st && Object.keys(st.v).every(k => __eq(o[k], st.v[k])), blank = !st && opt.empty && opt.empty(o);
  if (!mine && !blank) { const old = {}; keys.forEach(k => { old[k] = o[k] === undefined ? null : o[k]; });
    ctx.skipped.push({line_id: key0, step: tab, name, reason: st ? 'A person edited this line after Claude wrote it.' : 'A person entered this line.', current: old, wanted: vals}); return null; }
  const was = __strip(o), old = {}; keys.forEach(k => { old[k] = o[k] === undefined ? null : clone(o[k]); });
  const had = !!o.aid; Object.assign(o, clone(vals)); if (!o.aid) o.aid = __aid(); const key = `l:${list}:${o.aid}`;
  ctx.undo.push({key, name, before: {obj: was, aid: had, stamp: st ? clone(st) : null}, after: __strip(o)}); __mark(ctx, key, tab, name, __strip(o));
  ctx.changes.push({line_id: key, step: tab, action: 'change', name, old, new: vals}); return o; }
// A quantity on a rate-card row (Rental Misc, Flooring, AV). A quantity someone typed is left alone.
function __putMap(ctx, map, tab, desc, qty) { const M = W[map] = W[map] || {}, key = `m:${map}:${desc}`, st = (W.ai || {})[key], cur = n0(M[desc]);
  if (cur === qty) { ctx.unchanged++; return; }
  if (cur !== 0 && !(st && n0(st.v) === cur)) { ctx.skipped.push({line_id: key, step: tab, name: desc, reason: st ? 'A person changed this quantity after Claude wrote it.' : 'A person entered this quantity.', current: {qty: cur}, wanted: {qty}}); return; }
  ctx.undo.push({key, name: desc, before: {has: desc in M, v: desc in M ? M[desc] : null, stamp: st ? clone(st) : null}, after: qty}); M[desc] = qty; __mark(ctx, key, tab, desc, qty);
  ctx.changes.push({line_id: key, step: tab, action: st ? 'change' : 'add', name: desc, old: {qty: cur}, new: {qty}}); }
// One field. `person` says whether a person set the value that is there now.
function __putField(ctx, path, tab, name, val, person) { const cur = getPath(W, path), key = 'f:' + path, st = (W.ai || {})[key];
  if (__eq(cur, val)) { ctx.unchanged++; return; }
  if (!(st && __eq(st.v, cur)) && (st || (person && person(cur)))) { ctx.skipped.push({line_id: key, step: tab, name, reason: st ? 'A person changed this after Claude wrote it.' : 'A person set this.', current: cur === undefined ? null : cur, wanted: val}); return; }
  const job = path.startsWith('job.') ? path.slice(4) : null;
  ctx.undo.push({key, name, before: {v: cur === undefined ? null : clone(cur), undef: cur === undefined, edited: job ? !!(W.job.edited || {})[job] : null, stamp: st ? clone(st) : null}, after: clone(val)});
  setPath(W, path, clone(val)); if (job) { W.job.edited = W.job.edited || {}; W.job.edited[job] = true; } __mark(ctx, key, tab, name, val);
  ctx.changes.push({line_id: key, step: tab, action: 'change', name, old: cur === undefined ? null : cur, new: val}); }
const __rcRow = (rows, f, name) => { const q = String(name || '').trim().toLowerCase(); return (rows || []).find(r => String(r[f]).toLowerCase() === q) || null; };
const __byId = (list, id) => id ? (o => !!o.aid && `l:${list}:${o.aid}` === id) : null;

// ---------- upsert_lines ----------
function __upsert(ctx, step, l) { const RC = rcData(W.rcv), q = l.qty == null || !isFinite(+l.qty) ? null : +l.qty, nm = __str(l.name) || __str(l.sku), sec = l.section ? secEnsure(l.section) : null, k = l.key ? String(l.key) : null;
  const skip = reason => { ctx.skipped.push({line_id: l.line_id || null, step, name: nm || '(no name)', reason, current: null, wanted: l}); };
  if (!nm) return skip('The line has no name or sku.');
  if (q != null && q < 0) return skip('A quantity cannot be negative.');
  const cost = l.cost == null ? null : +l.cost, mu = l.markup == null ? null : +l.markup;
  const same = (a, b) => __same(a, b), keyed = list => __byId(list, l.line_id) || (k ? (o => o.ik === k) : null);
  const withKey = v => { if (k) v.ik = k; if (sec) v.sec = sec; return v; };
  if (step === 'steelhead-items') { if (q == null) return skip('A Steelhead item needs a quantity.'); const sku = String(l.sku || l.name).trim(), n = normSku(sku);
    const mineK = keyed('items'), hit = mineK && W.items.some(mineK); return void __putList(ctx, 'items', step, sku, hit ? mineK : (o => !o.ik && normSku(o.sku) === n && (!sec || o.sec === sec)), withKey({sku, qty: q, src: ctx.itemSrc || 'typed'})); }
  if (step === 'rental-misc') { const r = __rcRow(RC.misc, 'desc', nm); if (q == null) return skip('A line needs a quantity.');
    if (r) return void __putMap(ctx, 'misc', step, r.desc, q);
    return void __putList(ctx, 'miscCustom', step, nm, keyed('miscCustom') || (o => same(o.desc, nm)), withKey({desc: nm, qty: q, cost: n0(cost), mu: mu == null ? 1.5 : mu})); }
  if (step === 'flooring') { const r = __rcRow(RC.flooring, 'desc', nm), pad = (RC.flooring.find(f => /1\/2" - Pad/.test(f.desc)) || {}).desc; if (q == null) return skip('A line needs a quantity.');
    if (r && r.desc === pad) return void __putField(ctx, 'padOvr', step, 'Pad rolls', q);
    if (r && (r.rate || FLOOR_CALC.has(r.desc) || FLOOR_FLAG[r.desc])) return skip('The Hub works this row out itself; it takes no quantity.');
    if (r) return void __putMap(ctx, 'floor', step, r.desc, q);
    return void __putList(ctx, 'floorCx', step, nm, keyed('floorCx') || (o => same(o.desc, nm)), withKey({desc: nm, qty: q, cost: n0(cost), mu: mu == null ? '' : mu, ...(l.includes != null ? {inc: String(l.includes)} : {})}), {tpl: {id: 'c' + __aid().slice(1, 7)}}); }
  if (step === 'av') { const r = __rcRow(RC.av, 'desc', nm); if (q == null) return skip('A line needs a quantity.');
    if (r && /^(AV Tech|AV Prestage|Delivery Fee)/.test(r.desc)) return skip('The Hub works this row out from the AV tech days; it takes no quantity.');
    if (r) return void __putMap(ctx, 'av', step, r.desc, q);
    return void __putList(ctx, 'avCx', step, nm, keyed('avCx') || (o => same(o.desc, nm)), withKey({desc: nm, qty: q, cost: n0(cost), mu: mu == null ? '' : mu, quote: l.quote !== false, ...(l.includes != null ? {inc: String(l.includes)} : {})}), {tpl: {id: 'c' + __aid().slice(1, 7)}}); }
  if (step === 'furniture') { if (q == null) return skip('A line needs a quantity.'); const prov = __str(l.vendor) || 'AFR';
    return void __putList(ctx, 'furn', step, nm, keyed('furn') || (o => same(o.desc, nm) && same(o.provider, prov)), withKey({desc: nm, provider: prov, qty: q, cost: n0(cost), afr: /afr/i.test(prov)})); }
  if (step === 'random-item') { if (q == null) return skip('A line needs a quantity.');
    return void __putList(ctx, 'rand', step, nm, keyed('rand') || (o => same(o.desc, nm)), withKey({desc: nm, qty: q, cost: n0(cost), mu: mu == null ? 1.5 : mu})); }
  if (step === 'graphics') { if (l.kind === 'hanging') return void __putList(ctx, 'hanging', step, nm, keyed('hanging') || (o => same(o.desc, nm)), withKey({desc: nm, l: n0(l.length_ft), w: n0(l.width_ft), hgt: n0(l.height_ft), sides: n0(l.sides) || 4, double: l.double_sided !== false}));
    const sub = gfxSub(l.substrate); if (!sub) return skip(`No substrate on rate card ${W.rcv} matches "${l.substrate || ''}". Use get_rate_card with table "substrates".`);
    if (!(n0(l.width_in) > 0 && n0(l.height_in) > 0)) return skip('A graphic needs width_in and height_in.');
    return void __putList(ctx, 'gfx', step, nm, keyed('gfx') || (o => same(o.desc, nm) && (!sec || o.sec === sec)), withKey({desc: nm, sub, w: +l.width_in, h: +l.height_in, qty: q == null ? 1 : q, sides: n0(l.sides) || 1})); }
  if (step === 'logos') { const lt = __rcRow(RC.letters, 'name', l.letter_type) || __rcRow(RC.letters, 'name', TPL.logo.letter); if (l.letter_type && !__rcRow(RC.letters, 'name', l.letter_type)) ctx.notes.push(`"${l.letter_type}" is not a letter type on rate card ${W.rcv}; ${lt.name} was used for ${nm}.`);
    const h = n0(l.height_in), band = h > 36 ? 'b48' : h > 18 ? 'b36' : 'b18';
    return void __putList(ctx, 'logos', step, nm, keyed('logos') || (o => same(o.text, nm)), withKey({text: nm, letter: lt.name, band, letters: n0(l.letters), omc: l.omc !== false, ...(l.omc_hold ? {omcHold: true} : {})})); }
  if (step === 'gc') { if (q == null) return skip('A line needs a quantity.'); const grp = __str(l.group), hit = W.gc.find(o => same(o.cat, nm) && (!grp || same(o.group, grp)));
    const v = hit && !hit.custom ? {qty: q} : withKey({group: grp || 'Other', cat: nm, notes: __str(l.notes) || '', qty: q, rate: n0(l.rate), mu: mu == null ? 1 : mu, custom: true});
    if (hit && !hit.custom) { if (l.rate != null) v.rate = n0(l.rate); if (l.notes != null) v.notes = String(l.notes); if (mu != null) v.mu = mu; }
    return void __putList(ctx, 'gc', step, nm, keyed('gc') && W.gc.some(keyed('gc')) ? keyed('gc') : (o => o === hit), v, {empty: o => !n0(o.qty)}); }
  if (step === 'new-build' || step === 'client-purchase') { const list = step === 'new-build' ? 'nb' : 'cp';
    const v = l.kind === 'buyout' && list === 'nb' ? {kind: 'buyout', name: nm, link: __str(l.link) || '', qty: q == null ? 1 : q, cost: n0(cost), mu: mu, src: 'typed'}
      : {name: nm, built: q == null ? 1 : q, L: l.length_in == null ? '' : +l.length_in, W: l.width_in == null ? '' : +l.width_in, H: l.height_in == null ? '' : +l.height_in,
        mats: (l.materials || []).map(m => ({mat: String(m.name || ''), qty: n0(m.qty) || 1})), misc: (l.other_costs || []).map(m => ({desc: String(m.name || ''), cost: n0(m.cost), qty: n0(m.qty) || 1})), prod: n0(l.production_hours), det: n0(l.detailing_hours), src: 'typed'};
    const bad = (v.mats || []).filter(m => !(RC.materials || []).some(x => (x.name || x.mat || x.desc) === m.mat)).map(m => m.mat); if (bad.length) ctx.notes.push(`${nm}: not on the rate card's materials, so they price at zero until fixed: ${bad.join(', ')}.`);
    return void __putList(ctx, list, step, nm, keyed(list) || (o => same(o.name, nm)), withKey(v), {tpl: list === 'nb' ? {id: 'nb' + __aid().slice(1, 7)} : {}}); }
  skip(`upsert_lines does not write to "${step}".`); }
function __upsertLines(w, meta, step, lines) { const id = (TABS.find(t => t[0] === step || t[1].toLowerCase() === String(step).toLowerCase()) || [])[0];
  if (!WRITE_STEPS.includes(id)) return {ok: false, error: `upsert_lines writes to these steps: ${WRITE_STEPS.join(', ')}. For job details use set_job_details; for booth sections use set_booth_sections.`};
  return __run(w, meta, ctx => { (lines || []).forEach(l => __upsert(ctx, id, l || {})); }); }

// ---------- set_job_details, set_booth_sections, save_meeting_notes ----------
const JOB_FIELDS = {width_ft: ['w', 'Booth width', 'n'], depth_ft: ['d', 'Booth depth', 'n'], booth_no: ['boothNo', 'Booth number', 't'], city: ['city', 'Show city', 't'], venue: ['venue', 'Venue', 't'], hall: ['hall', 'Hall', 't'],
  install_start: ['installStart', 'Install starts', 'd'], show_open: ['showOpen', 'Show opens', 'd'], show_close: ['showClose', 'Show closes', 'd']};
function __setJob(w, meta, f) { return __run(w, meta, ctx => { for (const [k, v] of Object.entries(f || {})) { const d = JOB_FIELDS[k]; if (!d || v == null) continue;
    if (d[2] === 'd' && !__iso(v)) return `${d[1]} must be a date as YYYY-MM-DD.`; if (d[2] === 'n' && !(+v > 0)) return `${d[1]} must be a number of feet above zero.`;
    __putField(ctx, 'job.' + d[0], 'client-info', d[1], d[2] === 'n' ? +v : String(v).trim(), () => !!(W.job.edited || {})[d[0]]); } }); }
function __setSections(w, meta, secs) { return __run(w, meta, ctx => { const L = secList(), before = clone(L), out = [], used = new Set();
  for (const s of secs || []) { const n = String((s && s.name) || '').trim(); if (!n) continue; const from = s.rename_from ? String(s.rename_from).trim() : '';
    let hit = L.find(x => __same(x.name, from || n)); if (from && !hit) { ctx.skipped.push({line_id: null, step: 'client-info', name: n, reason: `No booth section is named "${from}".`, current: null, wanted: s}); continue; }
    if (hit && used.has(hit.id)) continue;
    if (!hit) { hit = {id: secNew(), name: n}; ctx.changes.push({line_id: 'sec:' + hit.id, step: 'client-info', action: 'add', name: n, old: null, new: {name: n}}); }
    else if (hit.name !== n) { ctx.changes.push({line_id: 'sec:' + hit.id, step: 'client-info', action: 'rename', name: n, old: {name: hit.name}, new: {name: n}}); hit.name = n; }
    used.add(hit.id); out.push(hit); }
  L.filter(x => !used.has(x.id)).forEach(x => out.push(x));
  const order = a => a.map(x => x.id).join(','); if (before.length && order(out.filter(x => before.some(b => b.id === x.id))) !== order(before)) ctx.changes.push({line_id: 'sec:order', step: 'client-info', action: 'reorder', name: 'Booth sections', old: before.map(x => x.name), new: out.map(x => x.name)});
  L.splice(0, L.length, ...out); if (ctx.changes.length) ctx.undo.push({key: 's:secs', name: 'Booth sections', before, after: clone(L)}); }); }
function __saveMeeting(w, meta, a) { return __run(w, meta, ctx => { const p = projOf(W); if (!__iso(a.date)) return 'The meeting date must be YYYY-MM-DD.';
  const kt = String(a.kind || ''), kind = /p2e|put/i.test(kt) ? 'P2E' : /design|review/i.test(kt) ? 'Design review' : /client/i.test(kt) ? 'Client call' : 'Internal';
  const bullets = t => Array.isArray(t) ? t.map(x => String(x).trim()).filter(Boolean) : String(t || '').split(/\n+/).map(x => x.replace(/^\s*[-*\u2022]\s*/, '').trim()).filter(Boolean);
  const lines = parseTranscript(a.transcript || ''), last = lines[lines.length - 1], title = __str(a.title) || `${p.client} | ${p.show} | ${mkName(kind)}`;
  const people = (a.attendees || []).map(x => String(x).trim()).filter(Boolean), ik = 'meet:' + (__str(a.meeting_id) || `${kind}:${a.date}:${title}`.toLowerCase());
  const v = {ik, kind, title, date: a.date, mins: last && last.t ? Math.max(1, Math.round(last.t / 60)) : 0, source: 'claude', file: '', link: __str(a.source_link) || '', attendees: people.length ? people : [...new Set(lines.map(l => l.who).filter(Boolean))].slice(0, 12),
    by: 'Claude', summary: bullets(a.summary), decisions: bullets(a.decisions), actions: bullets(a.actions), lines};
  if (!v.summary.length) return 'A meeting note needs a summary.';
  __putList(ctx, 'meetings', 'p2e', `${mkName(kind)}, ${a.date}`, o => o.ik === ik, v, {tpl: {id: 'm' + __aid().slice(1)}}); }); }

// ---------- import_pre_estimator ----------
// Export names to rate-card rows. `ask` marks a match the estimator should confirm.
const PRE_MISC = {'acrylic panels': ['#Clear - 1/4" - 4x8 - Acrylic', 1], 'wood backers': ['Backers - Plywood - Shop Maple - 1/2" - 4x8', 0], 'vinyl end caps': ['2.44 ENDCAPS (linear ft)', 1], 'lit end caps': ['2.55 Lit Endcaps - Aluvision (linear ft)', 1],
  'constru': ['Constru (linear ft)', 0], 'constru connectors': ['Constru Connectors (QTY)', 0], 'constru lighting strip': ['Constru Lighting premium strip', 0], 'constru misc': ['Constu Misc', 0], 'ceiling panels': ['# of Ceiling Panels', 0], 'wood cladding': ['Per sqft of cladding', 0]};
const PRE_GFX = [[/^blseg|backlit/i, 'Dye Sublimation - Backlit Fabric', 0], [/^stkseg|stock/i, 'Blank - Stock Color - Blank Block Out Fabric', 1], [/#ff|hanging fabric/i, 'Dye Sublimation - Opaque (SEG)', 1], [/^seg/i, 'Dye Sublimation - Opaque (SEG)', 0], [/vinyl/i, 'PMS Match - Vinyl - Adhesive', 1], [/sintra|pvc/i, 'Direct Print - 1/4" PVC', 0]];
const PRE_FLOOR = [[/carpet/i, FLOOR.carpet], [/turf/i, FLOOR.turf], [/vinyl/i, FLOOR.vinyl]];
const PRE_CATS = {'Steelhead Items': ['Rental: SH Items'], 'New Build Items': ['Rental: New Build'], 'Rental Labor - Total': ['Rental: Labor'], 'Rental MISC': ['Rental: Misc'], 'Flooring': ['Flooring'], 'AV': ['AV'], 'Furniture': ['Furniture'], 'Transportation': ['Transportation'], 'I&D': ['I&D'], 'Random Item': ['Random Item']};
function __preAv(RC, name) { const t = String(name).replace(/_/g, ' ').toLowerCase(), size = (t.match(/(\d{2,3})\s*("|inch|in\b)/) || [])[1], touch = /touch/.test(t);
  if (/media player/.test(t)) return __rcRow(RC.av, 'desc', '4K Media Player');
  if (!size) return RC.av.find(r => t.startsWith(String(r.desc).toLowerCase())) || null;
  return RC.av.find(r => new RegExp('(^|\\D)' + size + '"').test(r.desc) && /touch/i.test(r.desc) === touch && /TV|Monitor|Touchscreen/i.test(r.desc)) || null; }
function __importPre(w, meta, P) { return __run(w, {...meta, itemSrc: 'pre'}, ctx => { const RC = rcData(W.rcv), ask = [], needKeys = [], S9 = 'Pre-estimator export';
  const imp = (step, l) => __upsert(ctx, step, l);
  // A line the rate card cannot price: written with no price and flagged, never left as a plain $0 line. One a person already priced from a suggestion is not added again.
  const picked = key => Object.keys(W.ai || {}).some(k => W.ai[k] && W.ai[k].ik === key && aiLine(k));
  // `field` is what a person fills in to clear the flag: a unit cost, a GC rate, a letter count.
  const flag = (list, key, label, field) => { const o = (getPath(W, list) || []).find(x => x && x.ik === key), k = o && o.aid ? `l:${list}:${o.aid}` : null, s = k && (W.ai || {})[k]; if (!s || s.ok || n0(o[field]) > 0) return;
    s.need = 'price'; needKeys.push([k, label]); const c = ctx.changes.find(x => x.line_id === k); if (c) c.new = {...c.new, [field]: null, needs: 'Needs a price'}; };
  const need = (step, list, l, label) => { if (picked(l.key)) { ctx.unchanged++; return; } imp(step, {...l, cost: 0}); flag(list, l.key, label, 'cost'); };
  // Assumptions
  if (P.city) __putField(ctx, 'job.city', 'client-info', 'Show city', P.city, () => !!(W.job.edited || {}).city);
  if (P.complexity) { const cx = !/simple|standard|basic|none/i.test(P.complexity); __putField(ctx, 'idd.complex', 'i-and-d', 'Complex build', cx); ask.push(`Build complexity "${P.complexity}" was read as ${cx ? 'a complex build' : 'not a complex build'} on I&D.`); }
  if (P.doubleDeck) ctx.notes.push(`Double deck: ${P.doubleDeck}. The Hub has no double deck field; check I&D complexity and trucks.`);
  if (P.avTechDays != null) { const lv = /las vegas/i.test(W.job.city || ''); __putField(ctx, lv ? 'avTech.lv' : 'avTech.out', 'av', 'AV tech', true); __putField(ctx, lv ? 'avTech.lvDays' : 'avTech.outDays', 'av', 'AV tech days', P.avTechDays); }
  if (P.trucks != null) __putField(ctx, 'freight.trucks', 'transportation', 'Trucks', P.trucks);
  if (P.pickPoints) { imp('gc', {key: 'pre:gc:pick-points', name: 'Pick points', group: 'Hanging Sign/Rigging', qty: P.pickPoints, rate: 0, notes: 'From the pre-estimator. Rate from the show kit.'}); flag('gc', 'pre:gc:pick-points', 'Pick points', 'rate'); }
  // Lines
  P.items.forEach(i => imp('steelhead-items', {key: i.key, sku: i.sku, qty: i.qty}));
  P.av.forEach(a => { const r = __preAv(RC, a.name); if (r) return imp('av', {key: a.key, name: r.desc, qty: a.qty}); const n = a.name.replace(/_/g, ' '); need('av', 'avCx', {key: a.key, name: n, qty: a.qty, quote: false}, n); });
  P.misc.forEach(m => { const hit = PRE_MISC[m.name.toLowerCase()]; if (hit && __rcRow(RC.misc, 'desc', hit[0])) { if (hit[1]) ask.push(`Rental Misc "${m.name}" went to "${hit[0]}". Change the row if the profile or sheet differs.`); return imp('rental-misc', {key: m.key, name: hit[0], qty: m.qty}); }
    need('rental-misc', 'miscCustom', {key: m.key, name: m.name, qty: m.qty}, m.name); });
  P.graphics.forEach(g => { const hit = PRE_GFX.find(x => x[0].test(g.type)); if (!hit) { ctx.skipped.push({line_id: null, step: 'graphics', name: g.type, reason: 'No substrate is mapped for this graphic type.', current: null, wanted: g}); return; }
    if (hit[2]) ask.push(`Graphics "${g.type}" went to "${hit[1]}". Check the substrate.`);
    imp('graphics', {key: g.key, name: `${g.type}, ${g.sqFt} sq ft (area only)`, substrate: hit[1], width_in: +(g.sqFt * 12).toFixed(2), height_in: 12, qty: 1, sides: 1}); });
  if (P.graphics.length) ctx.notes.push('Graphics came as square feet by substrate. Each line is one strip of that area (12 in high); replace it with graphic-by-graphic sizes.');
  for (let i = 1; i <= P.letters; i++) { imp('logos', {key: 'pre:logos:' + i, name: `Dimensional letters ${i}`, letters: 0, omc_hold: true}); flag('logos', 'pre:logos:' + i, `Dimensional letters ${i}`, 'letters'); }
  if (P.letters) ctx.notes.push(`${P.letters} dimensional letter object${P.letters === 1 ? '' : 's'} added on 3D Logos with no letter count. They are marked Needs a price until the text, type, height and letter count are set.`);
  P.flooring.forEach(f => { const hit = PRE_FLOOR.find(x => x[0].test(f.material)); if (!hit) { ctx.skipped.push({line_id: null, step: 'flooring', name: f.material, reason: 'No flooring row is mapped for this material.', current: null, wanted: f}); return; }
    imp('flooring', {key: f.key, name: hit[1], qty: f.sqFt}); if (f.padRolls != null && hit[1] === FLOOR.carpet) { const calc = tier(RC.pads, f.sqFt, 'rolls'); if (calc !== f.padRolls) __putField(ctx, 'padOvr', 'flooring', 'Pad rolls', f.padRolls); } });
  P.furniture.forEach(f => need('furniture', 'furn', {key: f.key, name: f.name, vendor: f.vendor, qty: f.qty}, `${f.vendor} ${f.name}`));
  const dtRows = [];
  if (P.days.length) { const days = P.days.map(d => { if (d.rate === 'doubletime') return {kind: d.kind, date: d.date, stP: 0, stH: 0, otP: 0, otH: 0, dt: true, dtH: d.hours, aid: `dt-${d.date}-${String(d.kind).toLowerCase().replace(/[^a-z]/g, '')}`};
      const ppl = Math.max(1, Math.ceil(d.hours / 8)), h = +(d.hours / ppl).toFixed(2), ot = d.rate !== 'standard';
      return {kind: d.kind, date: d.date, stP: ot ? 0 : ppl, stH: ot ? 8 : h, otP: ot ? ppl : 0, otH: ot ? h : 0}; });
    const nc = ctx.changes.length; __putField(ctx, 'idd.days', 'i-and-d', 'I&D days', days, cur => Array.isArray(cur)); const wrote = ctx.changes.length > nc;
    // Double time is never turned into overtime: its hours sit on their own day with no price until the rate card has a rate.
    days.filter(d => d.dt).forEach(d => { const k = 'l:idd.days:' + d.aid; if (!(W.idd.days || []).some(x => x && x.aid === d.aid)) return;
      if (wrote) { __mark(ctx, k, 'i-and-d', `Double time, ${d.kind} ${d.date}`, __strip(d)); W.ai[k].need = 'dt'; ctx.changes.push({line_id: k, step: 'i-and-d', action: 'add', name: 'Double time: needs a rate', old: null, new: {kind: d.kind, date: d.date, double_time_hours: d.dtH, price: null, needs: 'Double time: needs a rate'}}); }
      if (W.ai[k] && aiNeed({key: k, ...W.ai[k]})) dtRows.push({line_id: k, step: 'i-and-d', kind: d.kind, date: d.date, hours: d.dtH, label: 'Double time: needs a rate'}); });
    ctx.notes.push('I&D hours by day were split into crews of up to 8 hours each. Check crew size by day.' + (dtRows.length ? ' Double-time hours are on their own day with no price; the rate card has no double-time rate yet.' : '')); }
  // What the Hub makes of it
  PC.clear(); const R = compute(W), row = n => (R.main.rows.find(x => x.n === n) || {disc: 0}).disc, hubOf = c => c === 'Graphics' ? R.main.rows.filter(x => x.gr === 'graphics').reduce((a, x) => a + x.disc, 0) : (PRE_CATS[c] || []).reduce((a, n) => a + row(n), 0);
  const cats = P.summary.filter(s => s.category === 'Graphics' || PRE_CATS[s.category]).map(s => ({category: s.category, export_planning: __cent(s.price), hub_price: __cent(hubOf(s.category)), gap: __cent(hubOf(s.category) - s.price)})).sort((a, b) => Math.abs(b.gap) - Math.abs(a.gap));
  const exp = n => (P.summary.find(s => s.category === n) || {}).price;
  ctx.extra.gap_report = {note: 'The export numbers are a planning reference only. Nothing from them is written as a price.', by_category: cats,
    subtotal: {export_planning: __cent(exp('Pre-GC Subtotal')), hub_price: __cent(R.main.sub), gap: exp('Pre-GC Subtotal') == null ? null : __cent(R.main.sub - exp('Pre-GC Subtotal'))},
    gc: {export_planning: __cent(exp('GC Services')), hub_estimate_not_in_total: __cent(R.gc.total)}, export_planning_total_with_tax_and_gc: __cent(P.planningTotal), hub_price_with_tax: __cent(R.main.withTax)};
  const mine = new Set(P.items.map(i => normSku(i.sku)));
  ctx.extra.not_in_inventory = R.items.lines.filter(l => !l.hdr && l.missing && mine.has(normSku(l.sku))).map(l => ({sku: l.sku, qty: +l.qty}));
  // Archived in ExhibitForce (no longer in its file): it should not have been designed in. Told apart from an item the Hub never had.
  ctx.extra.archived = R.items.lines.filter(l => mine.has(normSku(l.sku)) && n0(l.qty) > 0 && lnArch(l, W)).map(l => ({sku: l.sku, name: __str(l.i.name), qty: +l.qty, owned: l.i.owned == null ? null : +l.i.owned, note: 'Archived: no longer in the ExhibitForce inventory. It should not be in a design; swap it or find out whether it can be restored.'}));
  const short = {}; R.items.lines.filter(l => !l.hdr && !l.missing && mine.has(normSku(l.sku)) && (l.short || l.ob)).forEach(l => { short[normSku(l.sku)] = {sku: l.sku, need: +l.qty, owned: l.i.owned, held_on_other_shows: l.ob ? l.ob.q : 0, short_in_export: 0}; });
  P.items.filter(i => i.shortage > 0).forEach(i => { const o = short[normSku(i.sku)] = short[normSku(i.sku)] || {sku: i.sku, need: i.qty, owned: (invMap(RC)[normSku(i.sku)] || {}).owned == null ? null : +invMap(RC)[normSku(i.sku)].owned, held_on_other_shows: 0, short_in_export: 0}; o.short_in_export += i.shortage; });
  ctx.extra.shortages = Object.values(short);
  ctx.extra.needs_a_price = needKeys.filter(([k]) => W.ai[k] && aiNeed({key: k, ...W.ai[k]})).map(([k, label]) => { const st = {key: k, ...W.ai[k]}; return {line_id: k, step: st.tab, name: label, qty: n0(aiLine(k).v.qty), label: 'Needs a price',
    suggestions: aiSuggest(st).map(g => ({rate_card_row: g.desc, unit_cost: __cent(g.cost), markup: g.mu}))}; });
  ctx.extra.double_time = dtRows; ctx.extra.blocks_issue = ctx.extra.needs_a_price.length + dtRows.length; ctx.extra.confirm = ask;
  ctx.undo.push({key: 'x:preRef', name: 'Export reference', before: W.preRef ? clone(W.preRef) : null, after: null});
  W.preRef = {at: ctx.at, total: P.planningTotal, cats: Object.fromEntries(P.summary.map(s => [s.category, s.price]))}; }); }

// ---------- import_fast_lane (the project, never workbook lines) ----------
const __flKey = n => /^(rental|cp|graphics|floor|av|furn|freight|id|rand)$/.test(n) ? n : /client purchase/i.test(n) ? 'cp' : /graphic|logo|hanging/i.test(n) ? 'graphics' : /floor/i.test(n) ? 'floor' : /\bav\b|audio/i.test(n) ? 'av' : /furn/i.test(n) ? 'furn' : /transport|freight|ship/i.test(n) ? 'freight' : /i&d|install|dismantle/i.test(n) ? 'id' : /\bgc\b|tax/i.test(n) ? null : /random|other/i.test(n) ? 'rand' : 'rental';
function __mayWriteProject(p) { if (!__admin() && p.est !== ME.name) return `This show is ${p.est && p.est !== 'Unassigned' ? 'assigned to ' + p.est : 'not assigned to anyone'}. You can change only shows assigned to you.`; if (!isOpen(p)) return 'This show is closed.'; return null; }
function __fastLane(ref, meta, a) { const p = __findProject(ref); if (!p) return {ok: false, error: 'No project matches that id or job number in this data set.'}; const no = __mayWriteProject(p); if (no) return {ok: false, error: no};
  const lo = +a.low, hi = +a.high; if (!(lo > 0) || !(hi >= lo)) return {ok: false, error: 'The ballpark needs a low above zero and a high at or above the low.'};
  const cats = {}, left = []; Object.entries(a.by_category || {}).forEach(([n, v]) => { const k = __flKey(n); if (k && +v) cats[k] = (cats[k] || 0) + +v; else if (+v) left.push(n); });
  const sum = Object.values(cats).reduce((x, y) => x + y, 0), was = p.bigIdea ? clone(p.bigIdea) : null, req = p.req ? clone(p.req) : null;
  p.bigIdea = {kind: 'fastlane', low: lo, high: hi, total: +a.total || Math.round(sum) || Math.round((lo + hi) / 2), cats: sum ? cats : null, date: TODAY, note: __str(a.note) || 'Fast Lane ballpark.', mins: +a.minutes || null, pdf: __str(a.pdf_name), by: 'Claude', tool: meta.tool, batch: meta.batch};
  if (p.req && p.req.style === 'fastlane') delete p.req;
  const patch = {bigIdea: clone(p.bigIdea)}, gone = req && !p.req ? ['req'] : [];
  return {ok: true, target: {table: 'projects', id: p.id}, patch, gone, undo: [{key: 'p:bigIdea', name: 'Fast Lane ballpark', before: {bigIdea: was, req}, after: clone(p.bigIdea)}],
    report: {project_id: p.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show),
      changes: [{line_id: 'p:bigIdea', step: 'project', action: was && was.kind === 'fastlane' ? 'change' : 'add', name: 'Fast Lane ballpark', old: was && was.kind === 'fastlane' ? {low: __cent(was.low), high: __cent(was.high), total: __cent(was.total)} : null, new: {low: __cent(lo), high: __cent(hi), total: __cent(p.bigIdea.total), by_category: p.bigIdea.cats}}],
      skipped: [], unchanged: 0, notes: ['The ballpark shows on the queue, the project page and the Compare step. No workbook lines were made.'].concat(left.length ? [`Left out of the split (the Hub's total has no GC or tax): ${left.join(', ')}.`] : []), total: null}}; }

// ---------- upsert_queue_projects, close_queue_projects: shows in the queue, never a version, never a delete ----------
// One row per show. A value is written only where nothing a person typed is there: the field is empty, or it still holds what
// this tool wrote last time (p.src.f). Anything else is left alone and reported as skipped.
const __STYLE_OF = {'fast lane': 'fastlane', 'fastlane': 'fastlane', 'guaranteed': 'guaranteed', 'revision': 'revision'};
const __noJob = p => !p.jobno || /^NEW-\d+$/.test(p.jobno);
const __reqOf = p => p.req && p.req.n === p.wbs.length ? p.req : null;
const __natural = p => { const q = qOf(Object.create(p, {qov: {value: null}})); return q ? q.state : null; };
// [field, label, current value, nothing typed there?, write (returns other fields it also set)]
const __QF = [
  ['client', 'Client', p => p.client, p => !p.client, (p, v) => { p.client = v; }],
  ['show_name', 'Show', p => p.show, p => !p.show, (p, v) => { p.show = v; }],
  ['job_number', 'Job number', p => __noJob(p) ? '' : p.jobno, __noJob, (p, v) => { p.jobno = v; }],
  ['width_ft', 'Booth width', p => p.w, p => !p.w, (p, v) => { p.w = v; }],
  ['depth_ft', 'Booth depth', p => p.d, p => !p.d, (p, v) => { p.d = v; }],
  ['city', 'Show city', p => p.city, p => !p.city, (p, v) => { p.city = v; }],
  ['venue', 'Venue', p => p.venue, p => !p.venue, (p, v) => { p.venue = v; }],
  ['show_open', 'Show opens', p => p.showOpen, p => !p.showOpen, (p, v) => { const was = p.showOpen; if (!p.installStart || (was && p.installStart === isoOf(addDays(was, -5)))) p.installStart = isoOf(addDays(v, -5)); p.showOpen = v; }],
  ['show_close', 'Show closes', p => p.showClose, p => !p.showClose, (p, v) => { p.showClose = v; }],
  ['estimator', 'Estimator', p => p.est && p.est !== 'You' ? p.est : 'Unassigned', p => !p.est || p.est === 'Unassigned' || p.est === 'You', (p, v) => { p.est = v; }],
  ['brand_rep', 'Brand rep', p => p.brandRep, p => !p.brandRep, (p, v) => { p.brandRep = v; }],
  ['p2e_date', 'P2E', p => p.p2e.date, p => !p.p2e.date, (p, v) => { p.p2e.date = v; if (p.p2e.status === 'open') p.p2e.status = 'scheduled'; }],
  ['due_date', 'Due', p => p.due, p => !p.due, (p, v) => { p.due = v; }],
  ['pricing_type', 'Pricing', p => (__reqOf(p) || {}).style || '', p => !__reqOf(p), (p, v) => { const r = __reqOf(p); p.req = {style: v, n: p.wbs.length, at: r ? r.at : TODAY}; return r ? null : {start_date: TODAY}; }],
  ['start_date', 'Start', p => (__reqOf(p) || {}).at || '', p => !__reqOf(p), (p, v) => { const r = __reqOf(p), st = r ? r.style : (qOf(p) || {}).style || 'fastlane'; p.req = {style: st, n: p.wbs.length, at: v}; return r ? null : {pricing_type: st}; }],
  ['status', 'Status', p => (qOf(p) || {}).state || '', p => !(p.qov && p.qov.n === p.wbs.length) && p.status !== 'hold', (p, v) => { if (v === 'hold') { p.status = 'hold'; return; } if (p.status === 'hold') p.status = 'active'; if (__natural(p) === v) delete p.qov; else p.qov = {state: v, n: p.wbs.length, at: TODAY}; }],
  ['planned_hours', 'Planned hours', p => +p.planHrs || 0, p => !(+p.planHrs > 0), (p, v) => { p.planHrs = v; }],
];
const __qSame = (a, b) => typeof a === 'number' || typeof b === 'number' ? +a === +b : __same(a, b);
const __qShow = (k, v) => v == null || v === '' || v === 0 ? null : k === 'pricing_type' ? (QSTYLE[v] || {}).name || v : k === 'status' ? QSTATE[v] || v : v;
const __qHead = p => ({project_id: p.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show)});
const __qCand = p => ({...__qHead(p), booth: `${p.w}x${p.d}`, estimator: __person(p.est), status: isOpen(p) ? QSTATE[(qOf(p) || {}).state] || __status(p) : __status(p), has_version: p.wbs.length > 0});
function __teamName(v) { const s = __str(v); if (!s) return null; if (__same(s, 'Unassigned')) return 'Unassigned';
  const T = activeTeam().map(t => t.name), hit = T.filter(n => __same(n, s) || __same(__emails[n] || personEmail(n), s)); if (hit.length === 1) return hit[0];
  const first = T.filter(n => __same(firstName(n), s)); return first.length === 1 ? first[0] : undefined; }
function __contactName(v) { const s = __str(v); if (!s) return null; const L = ((DIR && DIR.contacts) || []).filter(c => c.active !== false && (__same(c.name, s) || (c.email && __same(c.email, s))));
  const names = [...new Set(L.map(c => c.name))]; return names.length === 1 ? names[0] : undefined; }
function __loads() { const m = {}; activeTeam().forEach(t => { const L = qLoad(t.name); m[t.name] = {shows: L.count, hrs: L.hrs, cap: L.cap}; }); return m; }
function __capEffect(a, b) { const lim = isoOf(addDays(TODAY, 13));
  return {window: {from: TODAY, to: lim}, note: 'Planned hours against the hours each estimator has in the next two weeks, time off already taken out. No prices.',
    estimators: Object.keys(b).map(n => { const x = a[n] || {shows: 0, hrs: 0, cap: b[n].cap}, y = b[n], pc = v => v.cap ? Math.round(v.hrs / v.cap * 100) : null;
      return {estimator: __person(n), shows_before: x.shows, shows_after: y.shows, planned_hours_before: __num(x.hrs, 1), planned_hours_after: __num(y.hrs, 1), capacity_hours: y.cap, percent_booked_before: pc(x), percent_booked_after: pc(y), changed: x.shows !== y.shows || Math.abs(x.hrs - y.hrs) > 0.05}; })}; }
// What changed at the top level of a show, for the stored change and for its undo.
function __qDiff(was, p) { const patch = {}, gone = [], keys = [];
  [...new Set([...Object.keys(was), ...Object.keys(p)])].forEach(k => { const a = k in was, z = k in p; if (a && z && __eq(was[k], p[k])) return;
    if (z) patch[k] = clone(p[k]); else gone.push(k); keys.push({k, had: a, before: a ? was[k] : null, has: z, after: z ? clone(p[k]) : null}); });
  return {patch, gone, keys}; }
function __qFind(r, used) { const live = p => !(p.src && p.src.undone), same = (p, k, v) => __same(p[k], v);
  if (r.project_id) { const p = PROJ.find(x => x.id === String(r.project_id).trim()); return p ? {p} : {none: `No project has the id ${r.project_id}.`}; }
  let L = [];
  if (__str(r.job_number)) { const d = __digits(r.job_number); L = PROJ.filter(p => live(p) && !__noJob(p) && (__same(p.jobno, r.job_number) || (d.length >= 4 && __digits(p.jobno) === d))); }
  // A show that carries a different job number is a different show.
  if (!L.length) { L = PROJ.filter(p => live(p) && same(p, 'client', r.client) && same(p, 'show', r.show_name) && (!__str(r.job_number) || __noJob(p)));
    // The booth size narrows it only where a person, or an earlier sync, gave the show a size.
    if (L.length > 1 && r.width_ft && r.depth_ft) { const S2 = L.filter(p => +p.w === +r.width_ft && +p.d === +r.depth_ft); if (S2.length) L = S2; }
    const open = L.filter(isOpen); if (open.length) L = open; }
  if (L.length > 1) return {many: L};
  return L.length ? {p: L[0]} : {}; }
function __upsertQueue(meta, rows) { rows = rows || [];
  // People first: one wrong name stops the whole call, with the names that would work.
  const team = activeTeam().map(t => t.name), people = [];
  for (let i = 0; i < rows.length; i++) { const r = rows[i]; let est = null, rep = null, repNo = null;
    if (__str(r.estimator)) { est = __teamName(r.estimator); if (est === undefined) return {ok: false, error: `Row ${i + 1}: "${r.estimator}" is not on the estimating team. Valid estimators: ${team.join(', ')}, or Unassigned. Nothing was planned.`}; }
    if (__str(r.brand_rep)) { rep = __contactName(r.brand_rep); if (rep === undefined) { rep = null; repNo = r.brand_rep; } }
    people.push({est, rep, repNo}); }
  const before = __loads(), items = [], undo = [], out = [], used = {}; let nextId = +projNextId().slice(1);
  rows.forEach((r, i) => { const row = {row: i + 1}, P = people[i], style = r.pricing_type ? __STYLE_OF[String(r.pricing_type).trim().toLowerCase()] : null;
    const vals = {client: __str(r.client), show_name: __str(r.show_name), job_number: __str(r.job_number), width_ft: +r.width_ft || null, depth_ft: +r.depth_ft || null, city: __str(r.city), venue: __str(r.venue), show_open: __day(r.show_open), show_close: __day(r.show_close),
      estimator: P.est, brand_rep: P.rep, p2e_date: __day(r.p2e_date), due_date: __day(r.due_date), pricing_type: style, start_date: __day(r.start_date), status: __str(r.status), planned_hours: +r.planned_hours > 0 ? +r.planned_hours : null};
    const skip = (why, p, extra) => { out.push({...row, action: 'skip', ...(p ? __qHead(p) : {client: vals.client, show: vals.show_name}), reason: why, ...(extra || {})}); };
    if (!vals.client || !vals.show_name) return skip('A row needs a client and a show name.');
    const m = __qFind(r, used);
    if (m.none) return skip(m.none);
    if (m.many) { out.push({...row, action: 'conflict', client: vals.client, show: vals.show_name, reason: 'More than one show could be this one. Show the person these candidates, and send the row again with the project_id they pick. Do not guess.', candidates: m.many.map(__qCand)}); return; }
    let p = m.p || null;
    if (p && used[p.id]) return skip(`Row ${used[p.id]} is the same show. Send one row per show.`, p);
    if (p) used[p.id] = i + 1;
    if (p && p.wbs.length) return skip('This show already has a version in the Hub. It is the match, so nothing new is added; change it in the app or with the workbook tools.', p, {matched: __qCand(p)});
    if (p && !isOpen(p)) return skip(`This show is closed (${__status(p)}). Reopen it in the app before changing it.`, p, {matched: __qCand(p)});
    const due = vals.due_date || (p ? p.due : null), p2e = vals.p2e_date || (p ? p.p2e.date : null);
    if (due && p2e && due < p2e) return skip(`The due date ${due} is before the P2E ${p2e}. Fix one of them and send the row again.`, p);
    if (vals.start_date && due && vals.start_date > due) return skip(`The start date ${vals.start_date} is after the due date ${due}.`, p);
    // No start given: the show occupies its estimator from the day after the P2E.
    if (!vals.start_date && vals.p2e_date && !(p && __reqOf(p) && !((p.src || {}).f || {}).start_date)) vals.start_date = isoOf(addDays(vals.p2e_date, 1));
    const fields = [], kept = [], defaults = [], made = !p; let was = null, f;
    if (made) { const id = 'p' + (nextId++), d0 = qBiz(vals.p2e_date && vals.p2e_date > TODAY ? vals.p2e_date : TODAY, 7);
      p = projNew(id, {client: vals.client, show: vals.show_name, city: vals.city || '', venue: vals.venue || '', w: vals.width_ft || 20, d: vals.depth_ft || 20, showOpen: vals.show_open || '', est: vals.estimator || 'Unassigned', due: vals.due_date || d0, brandRep: vals.brand_rep || '', jobno: vals.job_number || ''});
      f = {width_ft: p.w, depth_ft: p.d, due_date: p.due, estimator: p.est};
      if (!vals.width_ft || !vals.depth_ft) defaults.push('Booth size not given: 20x20 until someone sets it.');
      if (!vals.due_date) defaults.push(`Due date not given: ${p.due}, 7 business days out, as New project does in the app.`);
      if (!vals.estimator) defaults.push('No estimator given: Unassigned.');
      p.src = {kind: r.source, ref: __str(r.source_ref), notes: __str(r.notes), made: true, by: 'Claude', tool: meta.tool, batch: meta.batch, at: meta.at, f};
      PROJ.push(p); used[p.id] = i + 1; }
    else { was = clone(p); f = {...((p.src || {}).f || {})}; }
    __QF.forEach(([k, label, get, blank, set]) => { const v = vals[k]; if (v == null) return; const cur = get(p);
      if (__qSame(cur, v)) { if (made || blank(p) || k in f) f[k] = v; return; }
      if (!made && !blank(p) && !(k in f && __qSame(f[k], cur))) { kept.push({field: k, kept: __qShow(k, cur), offered: __qShow(k, v), reason: 'A person set this in the app, so it is left alone.'}); return; }
      const more = set(p, v); f[k] = v; if (more) Object.keys(more).forEach(x => { if (!(x in f)) f[x] = more[x]; });
      if (!made) fields.push({field: k, name: label, before: __qShow(k, cur), after: __qShow(k, v)}); });
    if (P.repNo) kept.push({field: 'brand_rep', kept: __str(p.brandRep), offered: P.repNo, reason: 'Nobody on the cross-department list has that name or email, so the brand rep was not set.'});
    if (!made) { const notes = __str(r.notes), ref = __str(r.source_ref), s0 = p.src || {};
      if (notes && !__same(s0.notes, notes)) fields.push({field: 'notes', name: 'Notes', before: __str(s0.notes), after: notes});
      if (fields.length) p.src = {...s0, kind: r.source, ref: ref || s0.ref || null, notes: notes || s0.notes || null, made: !!s0.made, by: 'Claude', tool: meta.tool, batch: meta.batch, at: meta.at, f}; }
    else p.src.f = f;
    if (made) { items.push({op: 'insert', id: p.id, patch: clone(p), gone: []}); undo.push({id: p.id, op: 'insert', doc: clone(p)});
      out.push({...row, action: 'create', ...__qHead(p), label_in_queue: SRC_LBL[r.source], new: Object.fromEntries(Object.keys(vals).filter(k => vals[k] != null).map(k => [k, __qShow(k, vals[k])])), ...(defaults.length ? {defaults_used: defaults} : {}), ...(kept.length ? {skipped_fields: kept} : {})}); return; }
    if (!fields.length) return skip(kept.length ? 'Nothing to change: every field that differs was set by a person in the app.' : 'Already up to date.', p, kept.length ? {skipped_fields: kept} : null);
    const d = __qDiff(was, p); items.push({op: 'update', id: p.id, patch: d.patch, gone: d.gone}); undo.push({id: p.id, op: 'update', keys: d.keys});
    out.push({...row, action: 'update', ...__qHead(p), fields, ...(kept.length ? {skipped_fields: kept} : {})}); });
  const n = a => out.filter(x => x.action === a).length;
  return {ok: true, batch: true, items, undo, report: {summary: {create: n('create'), update: n('update'), skip: n('skip'), conflict: n('conflict')}, rows: out, capacity_effect: __capEffect(before, __loads()),
    notes: ['Each new show carries its source label in the queue until a person links it to a project or starts its first version.', 'Nothing is ever deleted. Rows marked conflict or skip were not changed.']}}; }
function __closeQueue(meta, rows) { rows = rows || []; const before = __loads(), items = [], undo = [], out = [], used = {};
  rows.forEach((r, i) => { const row = {row: i + 1}, p = __findProject(r.project), base = p ? baseProj(p) || p : null;
    const skip = why => { out.push({...row, action: 'skip', ...(base ? __qHead(base) : {project: __str(r.project)}), reason: why}); };
    if (!base) return skip('No project matches that id or job number in this data set.');
    if (used[base.id]) return skip(`Row ${used[base.id]} is the same show.`); used[base.id] = i + 1;
    if (!isOpen(base)) return skip(`This show is already closed (${__status(base)}).`);
    if (!__admin() && base.wbs.length && base.est !== ME.name) return skip(`This show has a version and is ${base.est && base.est !== 'Unassigned' ? 'assigned to ' + base.est : 'not assigned to anyone'}. Only its estimator or an admin can close it.`);
    const q = qOf(base), was = clone(base), state = q ? QSTATE[q.state] : __status(base);
    base.status = r.outcome; base.outcome = r.outcome; base.closedAt = r.closed_date; if (__str(r.note)) base.closeNote = __str(r.note); else delete base.closeNote;
    base.closedBy = {by: 'Claude', tool: meta.tool, batch: meta.batch, at: meta.at, was: was.status};
    const d = __qDiff(was, base); items.push({op: 'update', id: base.id, patch: d.patch, gone: d.gone}); undo.push({id: base.id, op: 'update', keys: d.keys});
    out.push({...row, action: 'close', ...__qHead(base), estimator: __person(base.est), was: state, outcome: r.outcome, closed_date: r.closed_date, note: __str(r.note), has_version: base.wbs.length > 0}); });
  const n = a => out.filter(x => x.action === a).length;
  return {ok: true, batch: true, items, undo, report: {summary: {close: n('close'), skip: n('skip')}, rows: out, capacity_effect: __capEffect(before, __loads()),
    notes: ['Closed shows leave the queue and the capacity views and stay in the client\'s history and in reporting. Nothing is deleted; a person can reopen one from its status badge in the app.']}}; }
// undo_batch for the two tools above. A show the batch added is never deleted: it is closed as cancelled and hidden from matching.
function __undoQueue(meta, recs) { const bad = [], items = [], out = [];
  (recs || []).forEach(r => { const p = PROJ.find(x => x.id === r.id); if (!p) { bad.push(`${r.id} (no longer there)`); return; } const was = clone(p), name = `${p.client}, ${p.show}`;
    if (r.op === 'insert') { if (p.wbs.length) { bad.push(`${name} (a version was started on it)`); return; } if (p.src && p.src.linked) { bad.push(`${name} (a person linked it to a project)`); return; } if (!__eq(p, r.doc)) { bad.push(`${name} (changed since)`); return; }
      p.status = 'cancelled'; p.outcome = 'undone'; p.closedAt = TODAY; p.src = {...p.src, undone: true};
      out.push({action: 'remove from the queue', ...__qHead(p), note: 'Kept as a cancelled show, never deleted. An admin can delete it in the app.'}); }
    else { let n = 0; for (const x of r.keys) { const cur = p[x.k], isAfter = x.has ? (x.k in p && __eq(cur, x.after)) : !(x.k in p), isBefore = x.had ? (x.k in p && __eq(cur, x.before)) : !(x.k in p);
        if (isAfter) { if (x.had) p[x.k] = clone(x.before); else delete p[x.k]; n++; } else if (!isBefore) { bad.push(`${name} (${x.k} changed since)`); return; } }
      if (!n) return; out.push({action: 'restore', ...__qHead(p), restored: r.keys.map(x => x.k)}); }
    const d = __qDiff(was, p); items.push({op: 'update', id: p.id, patch: d.patch, gone: d.gone}); });
  if (bad.length) return {ok: false, error: `Nothing was undone. These were changed after the batch: ${bad.join('; ')}. Fix them by hand, or leave the batch as it is.`};
  return {ok: true, batch: true, items, undo: [], report: {summary: {undone: out.length}, rows: out, notes: ['Nothing was deleted.']}}; }

// ---------- undo_batch ----------
function __undoWorkbook(w, meta, recs) { return __run(w, meta, ctx => { const bad = [];
  recs.forEach(r => { if (r.key.startsWith('x:')) return; if (r.key === 's:secs') { if (!__eq(secList(), r.after)) bad.push('Booth sections'); return; }
    const ln = aiLine(r.key); if (!ln) { bad.push(`${r.name || r.key} (no longer there)`); return; }
    const ok = r.key[0] === 'l' ? Object.keys(r.after).every(k => __eq(ln.v[k], r.after[k])) : r.key[0] === 'm' ? n0(ln.v) === n0(r.after) : __eq(ln.v, r.after);
    if (!ok) bad.push(r.name || r.key); });
  if (bad.length) return `Nothing was undone. These were changed after the batch: ${bad.join('; ')}. Fix them by hand, or leave the batch as it is.`;
  recs.slice().reverse().forEach(r => { const p = r.key.split(':'), b = r.before;
    if (p[0] === 'x') { if (b == null) delete W[p[1]]; else W[p[1]] = clone(b); return; }
    if (r.key === 's:secs') { const L = secList(); L.splice(0, L.length, ...clone(b)); ctx.changes.push({line_id: r.key, step: 'client-info', action: 'restore', name: 'Booth sections', old: r.after.map(x => x.name), new: b.map(x => x.name)}); return; }
    const ln = aiLine(r.key), tab = ((W.ai || {})[r.key] || {}).tab || null;
    if (p[0] === 'l') { const L = getPath(W, p[1]); if (!b) L.splice(ln.i, 1); else { const o = L[ln.i], aid = o.aid; Object.keys(o).forEach(k => delete o[k]); Object.assign(o, clone(b.obj)); if (b.aid) o.aid = aid; }
      ctx.changes.push({line_id: r.key, step: tab, action: b ? 'restore' : 'remove', name: r.name, old: r.after, new: b ? b.obj : null}); }
    else if (p[0] === 'm') { const M = W[p[1]], d = p.slice(2).join(':'); if (b.has) M[d] = b.v; else delete M[d]; ctx.changes.push({line_id: r.key, step: tab, action: 'restore', name: r.name, old: {qty: r.after}, new: {qty: n0(b.v)}}); }
    else { const path = p.slice(1).join(':'); if (b.undef) { const ks = path.split('.'), last = ks.pop(), host = ks.length ? getPath(W, ks.join('.')) : W; if (host) delete host[last]; } else setPath(W, path, clone(b.v));
      if (b.edited != null) { if (b.edited) W.job.edited[path.slice(4)] = true; else delete W.job.edited[path.slice(4)]; }
      ctx.changes.push({line_id: r.key, step: tab, action: 'restore', name: r.name, old: r.after, new: b.undef ? null : b.v}); }
    if (b && b.stamp) W.ai[r.key] = clone(b.stamp); else if (W.ai) delete W.ai[r.key]; });
  Object.keys(W.ai || {}).forEach(k => { if (k.startsWith('l:idd.days:') && !aiLine(k)) delete W.ai[k]; });
  if (W.ai && !Object.keys(W.ai).length) delete W.ai; }); }
function __undoProject(id, meta, recs) { const p = PROJ.find(x => x.id === id); if (!p) return {ok: false, error: 'That show is no longer there.'}; const no = __mayWriteProject(p); if (no) return {ok: false, error: no};
  const r = recs.find(x => x.key === 'p:bigIdea'); if (!r) return {ok: false, error: 'That batch has nothing to undo.'};
  if (!__eq(p.bigIdea, r.after)) return {ok: false, error: 'Nothing was undone. The ballpark was changed after the batch.'};
  const patch = {}, gone = []; if (r.before.bigIdea) patch.bigIdea = r.before.bigIdea; else gone.push('bigIdea'); if (r.before.req) patch.req = r.before.req;
  return {ok: true, target: {table: 'projects', id: p.id}, patch, gone, undo: [], report: {project_id: p.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show),
    changes: [{line_id: 'p:bigIdea', step: 'project', action: r.before.bigIdea ? 'restore' : 'remove', name: 'Fast Lane ballpark', old: {low: __cent(r.after.low), high: __cent(r.after.high)}, new: r.before.bigIdea && r.before.bigIdea.low ? {low: __cent(r.before.bigIdea.low), high: __cent(r.before.bigIdea.high)} : null}], skipped: [], unchanged: 0, notes: ['An attached PDF stays in storage; it is no longer linked.'], total: null}}; }

// =====================================================================
// Step 9. New read tools.
// =====================================================================
function __availability(a) { a = a || {}; const w = a.workbook || a.project ? __findWorkbook(a) : null, RC = rcData(w ? w.rcv : undefined), inv = invMap(RC), show = __iso(a.show_open) ? a.show_open : (w && w.job.showOpen) || null;
  if (!show) return {error: 'Give show_open (YYYY-MM-DD), or a version whose show date is set.'};
  const OB = bookedElsewhere({pid: w ? w.pid : '', job: {showOpen: show}}), held = {}; Object.keys(OB).forEach(k => { const n = normSku(k); held[n] = held[n] || {q: 0, jobs: []}; held[n].q += OB[k].q; held[n].jobs.push(...OB[k].jobs); });
  return {show_open: show, window_days: OB_DAYS, note: `Held means on an issued or signed version of another show opening within ${OB_DAYS} days of this date.`, excluded_project_id: w ? w.pid : null,
    items: (a.items || []).map(x => { const n = normSku(x.sku), i = inv[n], h = held[n] || {q: 0, jobs: []}, need = n0(x.qty), owned = i && i.owned != null ? +i.owned : null, free = owned == null ? null : Math.max(0, owned - h.q);
      return {sku: x.sku, in_inventory: !!i, name: i ? i.name : null, need, owned, held_on_other_shows: h.q, held_by: [...new Set(h.jobs)], free, short: free == null ? null : Math.max(0, need - free)}; })}; }
function __matchItems(a) { a = a || {}; const RC = rcData(a.version), inv = RC.inventory || [], lim = Math.max(1, Math.min(20, +a.limit || 5)), raw = String(a.sku || a.description || '').trim(); if (!raw) return {error: 'Give a sku or a description.'};
  const exact = a.sku ? invMap(RC)[normSku(a.sku)] : null, item = i => ({sku: i.sku, name: i.name, category: __str(i.cat), owned: i.owned == null ? null : +i.owned, retail: __cent(i.retail), install_hours: i.hrs == null ? null : +i.hrs});
  if (exact) return {query: raw, in_inventory: true, item: item(exact), matches: []};
  const nums = s => (String(s).match(/\d+(\.\d+)?/g) || []).map(Number), fam = s => (normSku(s).match(/^#?[A-Z]+(-[A-Z]+)*/) || [''])[0], words = s => String(s).toLowerCase().split(/[^a-z0-9.]+/).filter(x => x.length > 1);
  const qn = nums(raw), qf = a.sku ? fam(raw) : '', qw = new Set(words(a.description || raw.replace(/[#_-]/g, ' ')));
  const scored = inv.filter(i => !i.gone && !i.client).map(i => { let s = 0; const why = []; const f = fam(i.sku);
    if (qf && f === qf) { s += 6; why.push(`same item family ${qf}`); } else if (qf && f && (f.startsWith(qf.split('-')[0]) )) { s += 2; why.push(`same prefix ${qf.split('-')[0]}`); }
    const inums = nums(i.sku), hit = qn.filter(n => inums.includes(n)); if (hit.length) { s += 2 * hit.length; why.push(`same size ${hit.join(' x ')}`); }
    const near = qn.filter(n => !inums.includes(n)).map(n => { const c = inums.slice().sort((x, y) => Math.abs(x - n) - Math.abs(y - n))[0]; return c != null && n && Math.abs(c - n) / n <= 0.15 ? `${c} for ${n}` : null; }).filter(Boolean); if (near.length && hit.length + near.length === qn.length) { s += near.length; why.push(`close size ${near.join(', ')}`); }
    const iw = words(`${i.name} ${i.cat || ''}`), common = iw.filter(x => qw.has(x)); if (common.length) { s += Math.min(4, common.length * 1.5); why.push(`name has ${[...new Set(common)].slice(0, 4).join(', ')}`); }
    return {i, s, why}; }).filter(x => x.s >= 2).sort((x, y) => y.s - x.s).slice(0, lim);
  return {query: raw, in_inventory: false, item: null, matches: scored.map(x => ({...item(x.i), reason: x.why.join('; ')}))}; }
const __TRACE_RC = {'Rental: SH Items': ['inventory', 'name'], 'Rental: Misc': ['misc', 'desc'], 'Flooring': ['flooring', 'desc'], 'AV': ['av', 'desc'], 'Rental: Labor': ['labor', 'role']};
function __trace(w, id) { return withW(w, () => { const R = compute(W), m = /^(.*)#(\d+)$/.exec(String(id || '')), row = m && R.main.rows.find(r => r.n === m[1]); if (!row) return {error: 'No line has that id. Take line_id from get_workbook.'};
  const L = psRowLines(R, row), x = L[+m[2]]; if (!x) return {error: 'No line has that id. Take line_id from get_workbook.'};
  const RC = R.RC, t = __TRACE_RC[row.n], rc = t ? (RC[t[0]] || []).find(r => r[t[1]] === x.n) : null, dp = n0(W.disc[row.gr]), q = x.q == null ? null : +x.q;
  const edits = Object.entries(W.edits || {}).filter(([k]) => k.slice(k.indexOf(':') + 1) === x.n).map(([k, v]) => ({key: k, value: v}));
  const jobRates = Object.entries(W.gOv || {}).filter(([, v]) => v != null && v !== '').map(([k, v]) => ({rate: k, value: +v, rate_card_value: gv(rcData(W.rcv), k)}));
  return {...__wbHead(W), line_id: id, step: row.tab, row: row.n, name: x.n, calculated_in_step: !!x.calc,
    quantity: q == null ? null : __num(q, 2), unit_cost: q ? __cent(x.c / q) : null, cost: __cent(x.c), markup: x.mu === 'List' ? 'List' : __num(x.mu, 3), list_price: __cent(x.p),
    discount_percent: __num(dp, 2), discount_group: row.gr, price_after_discount: __cent(x.adjp), taxed: !!row.tax, tax_rate: row.tax && row.disc ? __num((row.taxed - row.disc) / row.disc, 4) : 0, price_with_tax: row.tax && row.disc ? __cent(x.adjp * row.taxed / row.disc) : __cent(x.adjp),
    rate_card: {version: W.rcv, table: t ? t[0] : null, row: rc ? (t[0] === 'inventory' ? {sku: rc.sku, name: rc.name, cost: __cent(rc.cost), retail: __cent(rc.retail), owned: rc.owned == null ? null : +rc.owned, install_hours: rc.hrs == null ? null : +rc.hrs} : rc) : null,
      note: rc ? null : t ? 'No rate-card row has this exact name: the line is typed, a quote, or worked out in the step.' : 'This step prices from typed costs or its own worksheet, not one rate-card row.'},
    manual_overrides: {line_edits: edits, rates_changed_on_this_job: jobRates, tax_set_by_hand: (W.taxOv || {})[row.n] != null},
    how: x.mu === 'List' ? 'Price is the inventory retail (list) times quantity.' : 'Price = cost x markup; the discount is the Deal step\'s percent for this group; tax applies to the whole row when it is taxed.'}; }); }
function __vsBallpark(a) { const w = __findWorkbook(a || {}); if (!w) return null; return withW(w, () => { const pj = projOf(W), fl = flOf(pj); if (!fl) return {...__wbHead(W), has_ballpark: false, note: 'No Fast Lane ballpark is logged on this show.'};
  const R = compute(W), c = catsOf(R), sub = R.main.sub;
  const rows = FLG.filter(([k]) => (fl.cats && fl.cats[k]) || c[k]).map(([k, l]) => { const x = fl.cats ? (fl.cats[k] || 0) : null, b = c[k] || 0; return {category: l, ballpark: x == null ? null : __cent(x), priced: __cent(b), gap: x == null ? null : __cent(b - x), gap_percent: x ? __num((b - x) / x * 100, 1) : null, flagged: x != null && Math.abs(b - x) > 2000 && Math.abs(pctCh(b, x)) > 10}; })
    .sort((p, q) => Math.abs(q.gap || 0) - Math.abs(p.gap || 0));
  return {...__wbHead(W), has_ballpark: true, ballpark: {low: __cent(fl.low), high: __cent(fl.high), total: __cent(fl.total), date: __day(fl.date), note: __str(fl.note), split_by_category: !!fl.cats},
    priced: __cent(sub), gap: __cent(sub - fl.total), gap_percent: fl.total ? __num((sub - fl.total) / fl.total * 100, 1) : null, landed: sub < fl.low ? 'Under the low' : sub > fl.high ? 'Over the high' : 'Inside the range',
    by_category: rows, flag_rule: 'Flagged when a category moved more than 10% and $2,000.'}; }); }
function __diff(a, b) { const A = __findWorkbook(a || {}), B = __findWorkbook(b || {}); if (!A || !B) return null;
  const read = w => withW(w, () => { const R = compute(W), m = {}; R.main.rows.forEach(r => psRowLines(R, r).forEach(x => { const k = r.n + '|' + x.n, o = m[k] = m[k] || {row: r.n, step: r.tab, name: x.n, qty: 0, price: 0}; o.qty += n0(x.q); o.price += n0(x.adjp); })); return {R, m, head: __wbHead(W)}; });
  const X = read(A), Y = read(B), added = [], removed = [], repriced = [];
  Object.keys(Y.m).forEach(k => { const y = Y.m[k], x = X.m[k]; if (!x) added.push({step: y.step, row: y.row, name: y.name, qty: __num(y.qty, 2), price: __cent(y.price)});
    else if (Math.abs(y.price - x.price) > 0.005 || Math.abs(y.qty - x.qty) > 0.005) repriced.push({step: y.step, row: y.row, name: y.name, qty_a: __num(x.qty, 2), qty_b: __num(y.qty, 2), price_a: __cent(x.price), price_b: __cent(y.price), change: __cent(y.price - x.price)}); });
  Object.keys(X.m).forEach(k => { if (!Y.m[k]) { const x = X.m[k]; removed.push({step: x.step, row: x.row, name: x.name, qty: __num(x.qty, 2), price: __cent(x.price)}); } });
  const big = (p, q) => Math.abs(q.change != null ? q.change : q.price) - Math.abs(p.change != null ? p.change : p.price);
  return {version_a: X.head, version_b: Y.head, same_project: A.pid === B.pid,
    total: {price_a: __cent(X.R.main.sub), price_b: __cent(Y.R.main.sub), change: __cent(Y.R.main.sub - X.R.main.sub), margin_a: __num(X.R.main.margin, 4), margin_b: __num(Y.R.main.margin, 4)},
    by_row: Y.R.main.rows.map(r => { const o = (X.R.main.rows.find(z => z.n === r.n) || {disc: 0}).disc; return {row: r.n, step: r.tab, price_a: __cent(o), price_b: __cent(r.disc), change: __cent(r.disc - o)}; }).filter(r => Math.abs(r.change) > 0.005),
    added: added.sort(big), removed: removed.sort(big), repriced: repriced.sort(big)}; }

// ---------- data health (the app's own counts: dhLists, dhHits, dhSuggest) ----------
const __DH_KEY = {hrs: 'no_install_hours', price: 'no_cost_or_retail', freight: 'stale_freight_lanes', letters: 'letters_to_verify', noname: 'no_proposal_name', orphan: 'glossary_without_item'};
function __dataHealth(a) { a = a || {}; const L = dhLists(), H = dhHits(L), lim = Math.max(1, Math.min(50, +a.limit || 10));
  const counts = DH_COUNTS.map(([k, area, label, note]) => { const o = {key: __DH_KEY[k], label, what_it_counts: note, owner_area: area, count: L[k].length, job_lines_hit: Object.values(H[k]).reduce((x, y) => x + y, 0)};
    if (k === 'hrs') { o.by_category = {}; L.hrs.forEach(x => { const c = x.cat || 'No category'; o.by_category[c] = (o.by_category[c] || 0) + 1; }); } return o; });
  const top = DH_COUNTS.flatMap(([k, , label]) => L[k].map(x => ({gap: __DH_KEY[k], label, item: __str(x.id), name: __str(x.name), category: __str(x.cat), missing: __str(x.detail), job_lines_hit: dhHit(H, k, x.id)}))).filter(t => t.job_lines_hit > 0).sort((x, y) => y.job_lines_hit - x.job_lines_hit).slice(0, lim);
  const EL = efLists(), st = efState();
  const from_exhibitforce = {synced: __str(st.at), file_exported: __day(st.exported), last_sync_ok: st.ok !== false, counts: EF_LISTS.map(([k, label, note]) => ({key: k, label, what_it_counts: note, count: EL[k].length, examples: EL[k].slice(0, lim).map(x => ({item: __str(x.id), name: __str(x.name), category: __str(x.cat), detail: __str(x.detail)}))}))};
  return {rate_card: latest().v, published: __day(latest().date), window_days: DH_STALE, counts, top_gaps: top, from_exhibitforce}; }

return {
  today: TODAY, me: () => ({name: ME.name, email: ME.email, role: ME.role}), setEmails: m => { Object.assign(__emails, m || {}); },
  counts: () => ({projects: PROJ.length, workbooks: Object.keys(WBK).length}),
  compute, makeW, clone, RC0, GFX_CUSTOM, gv, rcReminders,
  findProject: r => { const p = __findProject(r); return p ? {id: p.id} : null; }, findWorkbook: a => { const w = __findWorkbook(a); return w ? {id: w.id, pid: w.pid, deck: w.deck || ''} : null; },
  queue: __queue, capacity: __capacity, openings: __openings, capSnap: __capSnap,
  // Openings and the public page (for the tests; no tool calls these).
  openCalc: I => capOpenCalc(I), holSet: list => { if (list === null) delete TCFG.holidays; else TCFG.holidays = list; }, holidays: () => capHols(), holAdd: (d, name) => __quiet(() => { S.caphol = {d, name}; capHolAdd(); }), holDel: d => __quiet(() => capHolDel(d)), holSaved: () => Array.isArray(TCFG.holidays),
  queueGantt: view => { const keep = {qweeks: S.qweeks, qfrom: S.qfrom}; try { Object.assign(S, {qweeks: undefined, qfrom: undefined}, view || {}); const html = qGantt(qRows()); return {html, tips: QT.filter(x => x.o).map(x => x.o), cards: QT.filter(x => x.q).map(x => qTipHtml(x)), jobs: __qtJobs()}; } finally { Object.assign(S, keep); } },
  // The signed-in queue's calendar, for the tests. `jobs` names the show behind each hover card, in data-qt order.
  queueCal: view => { const keep = {qm: S.qm, qday: S.qday, qstyles: S.qstyles}; try { Object.assign(S, {qm: undefined, qday: undefined, qstyles: undefined}, view || {}); const html = qCal(qRows()); return {html, cards: QT.filter(x => x.q).map(x => qTipHtml(x)), jobs: __qtJobs()}; } finally { Object.assign(S, keep); } },
  dueIn: (iso, n) => qBizAdd(iso, n), settingsPage: () => setCapDef(), queueCheck: at => capQueue(false, at), openSet: (k, v) => { TCFG.capOpen = {...capOpenCfg(), [k]: v}; },
  pubOpenings: (D, from, weeks) => __asPublic(D, () => capOpenings(from, weeks).openings),
  pubPage: (D, view) => __asPublic(D, () => { Object.assign(S, {capv: undefined, capmode: undefined, capgrp: undefined, qweeks: undefined, qfrom: undefined, qm: undefined, qday: undefined, qstyles: undefined}, view || {}); const html = capView(); return {html, tips: QT.filter(x => x.o).map(x => x.o), cards: QT.filter(x => x.q).map(x => qTipHtml(x)), jobs: __qtJobs()}; }),
  queuePage: () => qList(qRows()),
  setRep: (pid, brandRep, am) => { const p = PROJ.find(x => x.id === pid); if (p) { p.brandRep = brandRep || ''; p.am = am || ''; } return !!p; },
  shut: pid => { const p = PROJ.find(x => x.id === pid); if (p) p.status = 'cancelled'; return !!p; },
  planHrs: (pid, h) => { const p = PROJ.find(x => x.id === pid); if (p) p.planHrs = h; return !!p; },
  halfDay: (name, day) => { oooAll().push({id: 'h' + oooAll().length, name, from: day, to: day, half: true, reason: ''}); },
  openRows: () => capRows().filter(q => qWork(q) || q.state === 'design').map(q => ({id: q.p.id, est: q.est, state: q.state, client: q.p.client, show: q.p.show, start: q.start, due: q.due, plan: qPlan(q)})), timeOff: __timeOff, project: __project,
  workbook: (a, steps) => { const w = __findWorkbook(a); return w ? __workbook(w, steps) : null; },
  summary: a => { const w = __findWorkbook(a); return w ? __summary(w) : null; },
  flags: a => { const w = __findWorkbook(a); return w ? __flags(w) : null; },
  timeline: a => { const w = __findWorkbook(a); return w ? {...__wbHead(w), ...__timelineOf(w)} : null; },
  room: __room, inventory: __inventory, rateCard: __rateCard, comparables: __comparables, time: __time,
  // Step 9
  availability: __availability, matchItems: __matchItems, vsBallpark: __vsBallpark, diff: __diff,
  trace: (a, id) => { const w = __findWorkbook(a); return w ? __trace(w, id) : null; },
  mayWrite: a => { const w = __findWorkbook(a); return w ? __mayWrite(w) : 'none'; },
  planLines: (a, meta, step, lines) => { const w = __findWorkbook(a); return w ? __upsertLines(w, meta, step, lines) : null; },
  planJob: (a, meta, f) => { const w = __findWorkbook(a); return w ? __setJob(w, meta, f) : null; },
  planSections: (a, meta, secs) => { const w = __findWorkbook(a); return w ? __setSections(w, meta, secs) : null; },
  planMeeting: (a, meta, m) => { const w = __findWorkbook(a); return w ? __saveMeeting(w, meta, m) : null; },
  planPre: (a, meta, P) => { const w = __findWorkbook(a); return w ? __importPre(w, meta, P) : null; },
  planFastLane: __fastLane,
  planQueue: __upsertQueue, planClose: __closeQueue, planQueueUndo: __undoQueue,
  planUndo: (table, id, meta, recs) => table === 'projects' ? __undoProject(id, meta, recs) : (WBK[id] ? __undoWorkbook(WBK[id], meta, recs) : {ok: false, error: 'That version is no longer there.'}),
  aiOpen: a => { const w = __findWorkbook(a); return w ? aiOpen(w).map(s => s.key) : []; },
  // What a person does in the app, run through the app's own functions (for the tests; no tool calls these).
  acceptStep: (a, tab) => __asPerson(a, () => aiAcceptStep(tab)),
  pickSuggestion: (a, key, i) => __asPerson(a, () => aiPick(key, i)),
  needs: a => { const w = __findWorkbook(a); return w ? aiOpen(w).filter(s => aiNeed(s, w)).map(s => ({line_id: s.key, step: s.tab, needs: aiNeed(s, w), suggestions: aiSuggest(s, w).map(g => g.desc)})) : []; },
  issueBlock: a => { const w = __findWorkbook(a); return w ? withW(w, () => aiBlock()) : ''; },
  doc: id => WBK[id] || null,
  pastIssued: doc => __pastIssued(doc),
  // Standby (for the tests; no tool calls these): who the app lists, and bringing someone in or standing them down as the app does without an account behind it.
  people: () => ({team: TEAM.map(t => ({name: t.name, active: t.active !== false, standby: t.standby})), estimators: activeTeam().map(t => t.name), pickers: qPeople(), off: oooShown().map(e => e.name)}),
  standby: (name, down) => { const t = TEAM.find(x => x.name === name); if (!t) return {ok: false}; const open = sbOpen(name); if (down && open.length) return {ok: false, shows: open.map(x => x.id)}; t.active = !down; t.standby = down; return {ok: true}; },
  assign: (pid, name) => { const p = PROJ.find(x => x.id === pid); if (p) p.est = name; return !!p; },
  addTimeOff: (name, from, to) => { oooAll().push({id: 't' + oooAll().length, name, from, to, half: false, reason: ''}); },
  // Data health
  dataHealth: __dataHealth, suggestFixes: (kinds, limit) => dhSuggest(kinds, Math.max(1, Math.min(25, +limit || 10))),
  dhLists: (rc, today) => dhLists(rc || latest().data, today || TODAY), dhPlan, draft: () => RCS.draft, published: () => latest().data,
};
