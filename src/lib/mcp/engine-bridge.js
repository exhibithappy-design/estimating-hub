// Appended inside the same scope as the prototype's script by engine-plugin.ts. It only reads:
// every number here comes from the prototype's own functions (compute, qRows, qPlan, qLoad,
// oooHrs, tlRows, areaSplit, dealWindow, exceptions, psRowLines), never from a formula written
// again. It returns plain values: money to the cent, dates as YYYY-MM-DD, people by name and
// work email. Nothing in it saves.
/* eslint-disable */
const __emails = {};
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
const __vStatus = w => w.signedAt ? 'Signed' : w.version.status;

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
  rate_card_version: __str(w.rcv), created: __day(w.created), issued: __day(w.issuedAt), signed: __day(w.signedAt), read_only: withW(w, () => lock()),
  estimator: __person(pj && pj.est)}; };

// ---------- queue and capacity: no prices, ever ----------
function __queueRow(q) { const p = q.p, pl = qPlan(q), base = baseProj(p) || p;
  return {project_id: base.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show), city: __str(p.city), concept: p !== base ? (p.concept || null) : null,
    booth: `${p.w}x${p.d}`, sq_ft: p.w * p.d, show_open: __day(p.showOpen),
    pricing_type: (QSTYLE[q.style] || {}).name || q.style, status: QSTATE[q.state] || q.state,
    p2e: {status: (p.p2e && p.p2e.status) || 'none', date: __day(p.p2e && p.p2e.date)},
    due: __day(q.due), overdue: qWork(q) && q.due < TODAY, planned_hours: __num(pl.hrs, 1), planned_start: __day(pl.s), planned_end: __day(pl.e), running_late: !!pl.late,
    estimator: __person(q.est), brand_rep: __person(p.brandRep), designer: __person(p.designer),
    current_version: q.cur ? {workbook_id: q.cur.id, version_no: q.cur.vno, label: vLabel(q.cur), status: __vStatus(q.cur)} : null}; }
function __queue(f) { f = f || {};
  const who = f.estimator ? (__same(f.estimator, 'me') ? ME.name : f.estimator) : null;
  const st = f.status ? String(f.status).trim().toLowerCase() : null;
  const rows = qRows().filter(q => (!who || __same(q.est, who) || (who && q.est.toLowerCase().includes(String(who).toLowerCase())))
    && (!st || q.state === st || String(QSTATE[q.state] || '').toLowerCase() === st)
    && (!f.due_from || q.due >= f.due_from) && (!f.due_to || q.due <= f.due_to));
  rows.sort((a, b) => String(a.due).localeCompare(String(b.due)));
  return {today: TODAY, count: rows.length, statuses: Object.values(QSTATE), shows: rows.map(__queueRow)}; }
function __capacity() { const lim = isoOf(addDays(TODAY, 13)), all = qRows();
  const people = activeTeam().map(t => { const L = qLoad(t.name), work = all.filter(q => q.est === t.name && qWork(q));
    return {estimator: __person(t.name), role: __str(t.role), active_shows: L.count, planned_hours: __num(L.hrs, 1), capacity_hours: L.cap,
      percent_booked: L.cap ? Math.round(L.hrs / L.cap * 100) : null, next_due: __day(work.map(q => q.due).sort()[0]),
      time_off: oooNext(t.name, 13).map(e => ({from: __day(e.from), to: __day(e.to), half_day: !!e.half}))}; });
  const hrs = people.reduce((a, x) => a + (x.planned_hours || 0), 0), cap = people.reduce((a, x) => a + (x.capacity_hours || 0), 0);
  return {today: TODAY, window: {from: TODAY, to: lim}, hours_per_week: TCFG.weekHrs, estimators: people,
    team: {active_shows: people.reduce((a, x) => a + x.active_shows, 0), planned_hours: __num(hrs, 1), capacity_hours: cap, percent_booked: cap ? Math.round(hrs / cap * 100) : null,
      unassigned_shows: all.filter(q => q.est === 'Unassigned' && (qWork(q) || q.state === 'design')).length}}; }
function __timeOff(f) { f = f || {}; const from = f.from || TODAY, to = f.to || isoOf(addDays(from, 60));
  const who = f.person ? (__same(f.person, 'me') ? ME.name : f.person) : null;
  const L = oooAll().filter(e => e.to >= from && e.from <= to && (!who || e.name.toLowerCase().includes(String(who).toLowerCase()))).sort((a, b) => a.from.localeCompare(b.from));
  return {from, to, count: L.length, entries: L.map(e => { const see = ME.name === e.name || e.by === ME.name || can('team.output');
    const o = {id: e.id, person: __person(e.name), from: __day(e.from), to: __day(e.to), half_day: !!e.half, source: e.src === 'bamboo' ? 'BambooHR' : 'Added in the Hub'};
    if (see) o.reason = __str(e.reason); return o; })}; }

// ---------- project ----------
function __timelineOf(w) { return withW(w, () => { const pj = projOf(W), T = tlPj(pj), rows = tlRows(W);
  return {status: tlStatus(pj) === 'confirmed' ? 'Confirmed' : 'Preliminary',
    approved: T.approved ? {by: __person(T.approved.by), on: __day(T.approved.at), still_matches: T.approved.sig === tlSig()} : null,
    milestones: rows.map(r => ({id: r.id, title: r.title, from: __day(r.from), to: __day(r.to), owner: ({client: 'Client', sh: 'Steelhead', together: 'Together'})[r.owner] || __str(r.owner), shown_to_client: !!r.client, done: !!r.done, done_on: __day(r.doneAt),
      date_source: ({calc: 'Worked out from the show dates', job: 'From the job', hand: 'Set by hand', rule: 'Follows another step'})[r.src] || null, rule: __str(r.rule), out_of_order: !!r.ooo}))}; }); }
function __project(ref) { const p = __findProject(ref); if (!p) return null;
  const ws = p.wbs.map(id => WBK[id]).filter(Boolean), cur = ws.length ? (__findWorkbook({project: p.id}) || ws[ws.length - 1]) : null, fl = flOf(p);
  const versions = ws.map(w => { const s = wsum(w); return {workbook_id: w.id, version_no: w.vno, label: vLabel(w), phase: PN(w.version.phase), status: __vStatus(w), concept: conceptsOf(p) ? (w.concept || 'A') : null,
    created: __day(w.created), issued: __day(w.issuedAt), signed: __day(w.signedAt), rate_card_version: __str(w.rcv), price: __cent(s.sub), margin: __num(s.margin, 4), has_design_deck: !!w.deck}; });
  let sections = [];
  if (cur) sections = withW(cur, () => { let st = {}; try { st = bsStats(compute(W)).st; } catch (e) {} return secList(W).map(s => ({id: s.id, name: s.name || 'Section', lines: (st[s.id] || {}).n || 0, price: __cent((st[s.id] || {}).v || 0)})); });
  const pubs = (conceptsOf(p) || [null]).map(c => ({concept: c, published: !!pubOf(p, c)}));
  return {project_id: p.id, job_no: __str(p.jobno), exhibitforce_no: __str(p.efNo), client: __str(p.client), show: __str(p.show), city: __str(p.city), venue: __str(p.venue),
    booth: {width: p.w, depth: p.d, sq_ft: p.w * p.d}, show_open: __day(p.showOpen), status: __status(p), status_note: __str(p.statusNote), due: __day(p.due),
    p2e: {status: (p.p2e && p.p2e.status) || 'none', date: __day(p.p2e && p.p2e.date), notes: __str(p.p2e && p.p2e.notes)},
    big_idea: fl ? {kind: 'Fast Lane ballpark', low: __cent(fl.low), high: __cent(fl.high), date: __day(fl.date), note: __str(fl.note)} : {kind: (p.bigIdea && p.bigIdea.kind) || 'pending'},
    concepts: conceptsOf(p), picked_concept: pickedOf(p),
    job_team: {estimator: __person(p.est), designer: __person(p.designer), brand_rep: __person(p.brandRep), account_manager: __person(p.am), client_contact: __str(p.contact)},
    versions, current_workbook_id: cur ? cur.id : null, booth_sections: sections,
    timeline: cur ? __timelineOf(cur) : null,
    design_deck: cur && cur.deck ? {workbook_id: cur.id, file_name: __str(cur.deck)} : null,
    proposal_room: pubs, signed: p.signed ? {workbook_id: p.signed.wid, on: __day(p.signed.at || p.signed.date)} : null}; }

// ---------- workbook lines ----------
const __LINE_SRC = {'Rental: SH Items': 'items', 'Rental: New Build': 'nb', 'Client Purchase': 'cp', 'Furniture': 'furn', 'Graphics': 'gfx', 'Random Item': 'rand'};
function __rowLines(R, row) { const L = psRowLines(R, row);
  // Sections: areaLines lists every source line in order; psDetail keeps the priced ones, in the same order.
  let secs = []; try { secs = areaLines(R, row.n).filter(x => !x.labor && x.p > 0.004).map(x => x.sec); } catch (e) {}
  const plain = L.filter(x => !x.calc), tails = {'Rental: Misc': R.misc.odcP > 0.5 ? 1 : 0, 'Furniture': R.furn.fee > 0.5 ? 1 : 0, 'Graphics': (R.gfx.fees || []).filter(f => f.price > 0.5).length}[row.n] || 0;
  const ok = row.n !== 'Rental: Labor' && secs.length === plain.length - tails;
  return L.map((x, i) => ({name: x.n, qty: x.q == null ? null : __num(x.q, 2), cost: __cent(x.c), markup: x.mu === 'List' ? 'List' : __num(x.mu, 3), price: __cent(x.p), price_after_discount: __cent(x.adjp),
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
  const res = {...__wbHead(W), steps: out, steps_available: tabs.concat(['gc', 'creative', 'client-info'])};
  if (has('client-info')) res.job = {client: __str(J.client), show: __str(J.show), city: __str(J.city), venue: __str(J.venue), hall: __str(J.hall), booth_no: __str(J.boothNo), width: J.w, depth: J.d, sq_ft: n0(J.w) * n0(J.d),
    install_start: __day(J.installStart), show_open: __day(J.showOpen), show_close: __day(J.showClose), budget: __cent(J.budget), deposit_percent: __num(J.deposit, 2), las_vegas_tax: !!R.lv,
    booth_sections: secList(W).map(s => s.name || 'Section')};
  return res; }); }

// ---------- summary and deal ----------
function __summary(w) { return withW(w, () => { const R = compute(W), M = R.main, list = M.rows.reduce((a, x) => a + (+x.adj || 0), 0);
  let P = null; try { P = buildProposal(R); } catch (e) {}
  const res = {...__wbHead(W),
    totals: {cost: __cent(M.cost), list_price: __cent(list), discount: __cent(Math.max(0, list - M.sub)), price: __cent(M.sub), margin: __num(M.margin, 4), markup: __num(M.mu, 4), tax: __cent(M.tax), price_with_tax: __cent(M.withTax), margin_floor: __num(M.floor, 4),
      gc_estimate_not_in_total: __cent(R.gc ? R.gc.total : 0)},
    by_section: M.rows.filter(x => Math.abs(x.c) > 0.004 || Math.abs(x.disc) > 0.004).map(x => ({section: x.n, step: x.tab, cost: __cent(x.c), list_price: __cent(x.adj), price: __cent(x.disc),
      margin: x.disc ? __num((x.disc - x.c) / x.disc, 4) : null, markup: x.c ? __num(x.disc / x.c, 4) : null, taxed: !!x.tax, price_with_tax: __cent(x.taxed)})),
    by_booth_area: null, deal: null};
  if (P) res.proposal_sections = P.sections.map(s => ({section: s.title, list_price: __cent(s.list_price), discount: __cent(s.discount), price: __cent(s.price), taxable: !!s.taxable}));
  try { if (secList(W).length) { const A = areaSplit(R, P || undefined);
    res.by_booth_area = {adds_up_to_subtotal: !!A.exact, lines_in_no_area: A.loose, areas: A.sections.map(s => ({area: s.title, kind: ({area: 'Booth area', cat: 'Category', shared: 'Shared'})[s.kind] || s.kind, price: __cent(s.total), parts: Object.entries(s.cells || {}).map(([t, v]) => ({part: AT_NAME[t] || t, price: __cent(v)}))}))}; } } catch (e) {}
  if (W.version.phase === 'Big Idea') res.note = 'Big Idea round. The client sees a ballpark, not this price.';
  let D = null; try { D = dealWindow(R, dealQuote(R)); } catch (e) {}
  if (D) { const cost = M.cost, mg = v => v ? 1 - cost / v : 0, sub = M.sub;
    // The same checks, in the same order, as the Deal step's status line.
    const st = sub < D.floor - 0.5 ? 'Below the lowest price' : mg(sub) < M.floor ? 'Needs manager approval' : Math.abs(sub - D.rec) < 25 ? 'On target' : sub < D.rec ? 'Inside the range' : 'Above target';
    res.deal = {month: D.q && D.q.mKey || null, lowest_price_for_month: __cent(D.floor), target_price: __cent(D.rec), workbook_price: __cent(list), quoted_price: __cent(sub), quoted_margin: __num(mg(sub), 4),
      status: st, manager_ok_needed: st === 'Below the lowest price' || st === 'Needs manager approval', existing_client: !!D.existing,
      discounts_percent: Object.fromEntries(Object.entries(W.disc || {}).filter(([, v]) => n0(v)).map(([k, v]) => [k, __num(v, 2)])),
      set_by: __person((W.deal || {}).by), set_on: __day((W.deal || {}).at), note: __str((W.deal || {}).note)}; }
  return res; }); }
function __flags(w) { return withW(w, () => { const R = compute(W), EX = exceptions(R, W), by = {};
  EX.forEach(e => { (by[e.tab] = by[e.tab] || []).push({flag: e.kind, detail: e.detail}); });
  return {...__wbHead(W), open_flags: EX.length, steps: Object.entries(by).map(([tab, flags]) => ({step: tab, name: __tabName(tab), flags}))}; }); }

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
  const hit = (RC.inventory || []).filter(i => { const g = glOf(RC, i.sku);
    return (!cat || String(i.cat || '').toLowerCase().includes(cat)) && (!q || normSku(i.sku).includes(nq) || String(i.name || '').toLowerCase().includes(q) || (g && String(g.name || '').toLowerCase().includes(q))); });
  return {rate_card_version: (RCS.versions.find(z => z.v === f.version) || latest()).v, matches: hit.length, shown: Math.min(lim, hit.length),
    categories: q || cat ? undefined : Array.from(new Set((RC.inventory || []).map(i => i.cat))).sort(),
    items: hit.slice(0, lim).map(i => { const g = glOf(RC, i.sku); return {sku: i.sku, name: i.name, category: __str(i.cat), owned: i.owned == null ? null : +i.owned, cost: __cent(i.cost), retail: __cent(i.retail), install_hours: i.hrs == null ? null : +i.hrs, proposal_name: g ? __str(g.name) : null}; })}; }
function __rateCard(f) { f = f || {}; const V = RCS.versions.find(z => z.v === f.version) || latest(), D = V.data, t = __str(f.table);
  const head = {version: V.v, published_on: __day(V.date), published_by: __str(V.by), note: __str(V.note), versions: RCS.versions.map(z => z.v), tables: Object.keys(D).map(k => ({table: k, rows: Array.isArray(D[k]) ? D[k].length : null}))};
  if (t) { if (!(t in D)) return {...head, error: `No table named "${t}" in rate card ${V.v}.`}; return {...head, table: t, rows: D[t]}; }
  const data = {}; Object.keys(D).forEach(k => { data[k] = k === 'inventory' ? `${D[k].length} items. Ask for table "inventory", or use search_inventory.` : D[k]; });
  return {...head, data}; }
function __comparables(f) { f = f || {}; const sq = +f.sq_ft || 0, tol = f.tolerance_percent != null ? +f.tolerance_percent / 100 : 0.3, city = String(f.city || '').trim().toLowerCase(), lim = Math.max(1, Math.min(50, +f.limit || 10));
  const past = PROJ.filter(p => (p.signed || p.status === 'signed') && p.wbs.length).map(p => { const w = WBK[(p.signed && p.signed.wid) || p.wbs[p.wbs.length - 1]]; return w ? {p, w} : null; }).filter(Boolean)
    .filter(({p}) => (!sq || Math.abs(p.w * p.d - sq) <= sq * tol) && (!city || String(p.city || '').toLowerCase().includes(city)));
  past.sort((a, b) => Math.abs(a.p.w * a.p.d - sq) - Math.abs(b.p.w * b.p.d - sq));
  return {count: past.length, type_filter_applied: false, jobs: past.slice(0, lim).map(({p, w}) => withW(w, () => { const R = compute(W), area = p.w * p.d, days = (W.idd && W.idd.days) || [];
    const crew = k => days.filter(d => d.kind === k).map(d => ({date: __day(d.date), straight_time_people: n0(d.stP), straight_time_hours: n0(d.stH), overtime_people: n0(d.otP), overtime_hours: n0(d.otH)}));
    return {project_id: p.id, job_no: __str(p.jobno), client: __str(p.client), show: __str(p.show), city: __str(p.city), show_open: __day(p.showOpen), booth: `${p.w}x${p.d}`, sq_ft: area,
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

return {
  today: TODAY, me: () => ({name: ME.name, email: ME.email, role: ME.role}), setEmails: m => { Object.assign(__emails, m || {}); },
  counts: () => ({projects: PROJ.length, workbooks: Object.keys(WBK).length}),
  compute, makeW, clone, RC0, gv, rcReminders,
  findProject: r => { const p = __findProject(r); return p ? {id: p.id} : null; }, findWorkbook: a => { const w = __findWorkbook(a); return w ? {id: w.id, pid: w.pid, deck: w.deck || ''} : null; },
  queue: __queue, capacity: __capacity, timeOff: __timeOff, project: __project,
  workbook: (a, steps) => { const w = __findWorkbook(a); return w ? __workbook(w, steps) : null; },
  summary: a => { const w = __findWorkbook(a); return w ? __summary(w) : null; },
  flags: a => { const w = __findWorkbook(a); return w ? __flags(w) : null; },
  timeline: a => { const w = __findWorkbook(a); return w ? {...__wbHead(w), ...__timelineOf(w)} : null; },
  room: __room, inventory: __inventory, rateCard: __rateCard, comparables: __comparables, time: __time,
};
