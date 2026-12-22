
// =====================================================================
// Summary dock and Summary card.
// The five numbers in the header scroll away with the header. Once they do, a slim bar
// pins to the top of the canvas with the same numbers, the step, the exceptions, and what
// this step has moved. The Summary card opens from the bar or the workbook tools. It floats,
// drags, and minimizes, and never moves the page. Labels follow Stream's summary so the
// same name means the same number in the ERP.
// =====================================================================
IC.scmin = '<path d="M6 12h12"/>'; IC.scmax = '<rect x="5" y="5" width="14" height="14" rx="3"/>';
const SC = {open:false, min:false, x:null, y:null};
try { Object.assign(SC, JSON.parse(localStorage.getItem('eh-sumcard')||'{}')); } catch(e){}
const scSave = () => { try { localStorage.setItem('eh-sumcard', JSON.stringify({open:SC.open, min:SC.min, x:SC.x, y:SC.y})); } catch(e){} };
let SD_BASE = null; // {key, sub, margin, withTax}

function sdNums(){ if (!W || S.layer!=='wb') return null;
  let R; try { R = compute(W); } catch(e){ return null; }
  let P = null; try { P = buildProposal(R); } catch(e){}
  const secs = P ? P.sections || [] : [];
  // Every discount counts here, including ones priced in quietly. The proposal only prints the ones set to show.
  const list = R.main.rows.reduce((a,x)=>a+(+x.adj||0),0), disc = Math.max(0, list - R.main.sub), shown = secs.reduce((a,x)=>a+(+x.discount||0),0);
  const sub = P ? P.summary.subtotal : R.main.sub, tax = P ? P.summary.tax : R.main.tax, total = P ? P.summary.total : R.main.withTax;
  const rate = P ? +P.summary.tax_rate || 0 : 0, gc = R.gc ? R.gc.total : 0;
  let q = null; try { q = typeof rwQuote==='function' ? rwQuote(W, total) : null; } catch(e){}
  return {R, P, cost:R.main.cost, mu:R.main.mu, margin:R.main.margin, floor:R.main.floor, price:R.main.sub, withTax:R.main.withTax,
    subtotal: list || R.main.sub, sub, disc, shown, tax, rate: rate>1 ? rate/100 : rate, total, profit: R.main.sub - R.main.cost, gc, gcReady: !!(W.gcClient||{}).ready, q};
}
function sdDelta(n){ const key = W.id + '|' + S.tab;
  if (!SD_BASE || SD_BASE.key !== key) SD_BASE = {key, sub:n.price, margin:n.margin, withTax:n.withTax};
  return {price: n.price - SD_BASE.sub, margin: (n.margin - SD_BASE.margin) * 100}; }
const sdTab = () => (TABS.find(t=>t[0]===S.tab) || TABS[0]);
const sdSigned = (v, f) => (v>0?'+':v<0?'-':'') + f(Math.abs(v));
const sdPts = v => sdSigned(v, a => a.toFixed(1)) + ' pts';
function sdDealLine(){ const d = W.deal || {};
  if (W.version.phase==='Big Idea') return 'Big Idea round. The client sees a ballpark, not this price.';
  if (d.target != null) return `Margin held at ${pct(d.target)}. Rental, graphics, and client purchase move to keep it.`;
  if (typeof dealAuto==='function' && dealAuto(W)) return 'Following the advisor.';
  return 'Discounts set by hand on the Deal step.'; }

// Tooltips in the app's style. Any element with a title gets one; the browser's own tooltip never shows.
(function(){ let tip = null, cur = null, timer = 0;
  const hide = () => { clearTimeout(timer); timer = 0; cur = null; if (tip) tip.classList.remove('on'); };
  const show = el => { const t = el.getAttribute('title'); if (t) { el.dataset.tip = t; el.removeAttribute('title'); } const txt = el.dataset.tip; if (!txt || !document.body.contains(el)) return;
    if (!tip) { tip = document.createElement('div'); tip.className = 'ehtip'; tip.setAttribute('role','tooltip'); document.body.appendChild(tip); }
    tip.textContent = txt; tip.classList.add('on'); const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let x = r.left + r.width/2 - w/2; x = Math.max(8, Math.min(x, innerWidth - w - 8)); let y = r.top - h - 8; if (y < 8) y = r.bottom + 8;
    tip.style.left = Math.round(x) + 'px'; tip.style.top = Math.round(y) + 'px'; };
  document.addEventListener('pointerover', e => { const el = e.target && e.target.closest ? e.target.closest('[title],[data-tip]') : null; if (el === cur) return; hide(); if (!el || el.closest('svg') && !el.matches('svg')) return;
    const t = el.getAttribute('title'); if (t) { el.dataset.tip = t; el.removeAttribute('title'); } cur = el; timer = setTimeout(()=>{ if (cur === el) show(el); }, 280); }, true);
  document.addEventListener('pointerout', e => { if (cur && !(e.relatedTarget && cur.contains(e.relatedTarget))) hide(); }, true);
  ['scroll','pointerdown','keydown'].forEach(ev => document.addEventListener(ev, hide, true));
  document.addEventListener('focusin', e => { const el = e.target && e.target.closest ? e.target.closest('[title],[data-tip]') : null; if (el && e.target.matches(':focus-visible')) { hide(); cur = el; show(el); } });
  document.addEventListener('focusout', hide); })();
// The workbook's actions, in one menu: header and the pinned bar share it.
const DOTS = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/></svg>';
function wbActions(){ if (!W) return []; const pj = projOf(W), closed = pj.status!=='active' && pj.status!=='hold', draft = W.version.status==='Draft' && !W.signedAt, out = [];
  const canNext = !draft && !W.signedAt && isLatest(W) && pj.status==='active';
  out.push({k:'pub', ic:'send', t:'Publish proposal room', d:'Opens the Proposal step, where the proposal room publishes.', run:`go('proposal');setTimeout(()=>{const c=document.querySelector('.cpcard');if(c)c.scrollIntoView({block:'center',behavior:'smooth'})},120)`});
  if (draft && !closed) out.push({k:'issue', ic:'lockic', t:`Lock v${W.vno} as sent`, d:'Locks this pricing and records it in the Hub. Changes after that go in a new version.', run:'issue()'});
  if (canNext) out.push({k:'next', ic:'plus', t:'Start a new version', d:`Copies v${W.vno} into a new draft. v${W.vno} stays as it is.`, run:'nextRound()'});
  if (canReopen(W)) out.push({k:'reopen', ic:'undo', t:`Reopen v${W.vno} as a draft`, d:'Only while no newer version exists.', run:'reopenIssued(W.id)'});
  out.push({k:'ver', ic:'ver', t:'Versions', d:`${chainOf(W).length} on this show.`, run:`openD('ver')`});
  if (canDeleteDraft(W) && !closed) out.push({k:'del', ic:'trash', t:`Delete the v${W.vno} draft`, d:'Removes this draft. Earlier versions stay.', run:'deleteDraft(W.id)', danger:true});
  return out; }
function wbMoreBtn(where){ const on = S.wbm===where;
  return `<span class="wbmore"><button class="${where==='sd'?'sdbtn sdmore':'btn moreb'}${on?' on':''}" aria-label="More actions" aria-haspopup="menu" aria-expanded="${on}" title="More actions" onclick="event.stopPropagation();S.wbm=${on?'null':`'${where}'`};render()">${DOTS}</button>
    </span>`; }
// The menu floats on the page, outside the header and the pinned bar, so nothing clips it and nothing moves.
function wbMenuPlace(){ let m = document.getElementById('wbmenu'); if (m) m.remove(); if (!S.wbm || !W) return;
  const btn = document.querySelector(S.wbm==='sd' ? '#sumdock .sdmore' : '#hdr .moreb'); if (!btn) { S.wbm = null; return; }
  m = document.createElement('div'); m.id = 'wbmenu'; m.className = 'wbmenu'; m.setAttribute('role','menu'); m.onclick = e=>e.stopPropagation();
  m.innerHTML = wbActions().map(a=>`<button role="menuitem" class="${a.danger?'dg':''}" onclick="S.wbm=null;${a.run}">${ico(a.ic)}<span><b>${a.t}</b><small>${a.d}</small></span></button>`).join('');
  document.body.appendChild(m); wbMenuPosition();
  const f = m.querySelector('button'); if (f) f.focus({preventScroll:true}); }
function wbMenuPosition(){ const m = document.getElementById('wbmenu'); if (!m || !S.wbm) return;
  const btn = document.querySelector(S.wbm==='sd' ? '#sumdock .sdmore' : '#hdr .moreb'); if (!btn) { S.wbm=null; m.remove(); return; }
  const r = btn.getBoundingClientRect(), w = m.offsetWidth, h = m.offsetHeight;
  m.style.top = Math.round(Math.max(12, Math.min(r.bottom + 8, innerHeight - h - 12))) + 'px'; m.style.left = Math.round(Math.max(12, Math.min(r.right - w, innerWidth - w - 12))) + 'px'; }
window.addEventListener('scroll', wbMenuPosition, {passive:true, capture:true});
window.addEventListener('resize', wbMenuPosition);
document.addEventListener('click', ()=>{ if (S.wbm) { S.wbm = null; render(); } });
document.addEventListener('keydown', e=>{ if (e.key==='Escape' && S.wbm) { S.wbm = null; render(); } });
document.addEventListener('click', ()=>{ if (S.tcMenu || S.tcRowMenu) { S.tcMenu = false; S.tcRowMenu = null; render(); } });
function sdPaint(){
  let dock = document.getElementById('sumdock'); if (!dock) { dock = document.createElement('div'); dock.id = 'sumdock'; dock.setAttribute('role','region'); dock.setAttribute('aria-label','Estimate summary'); document.body.appendChild(dock); }
  let card = document.getElementById('sumcard'); if (!card) { card = document.createElement('section'); card.id = 'sumcard'; card.setAttribute('role','dialog'); card.setAttribute('aria-label','Summary'); document.body.appendChild(card); }
  const n = sdNums();
  if (!n) { dock.classList.remove('on'); dock.innerHTML = ''; card.classList.remove('on'); card.innerHTML = ''; return; }
  const d = sdDelta(n), T = sdTab(), ix = TABS.indexOf(T), ok = n.margin >= n.floor, moved = Math.abs(d.price) >= 1 || Math.abs(d.margin) >= 0.05;
  let exN = 0; try { exN = exceptions(n.R).length; } catch(e){}
  dock.innerHTML = `<div class="sdk cost"><span>Cost</span><b>${money(n.cost)}</b></div><div class="sdk"><span>Price</span><b>${money(n.price)}</b></div>
    <div class="sdk ${ok?'ok':'low'}"><span>Margin</span><b>${pct(n.margin)}</b></div><div class="sdk mu"><span>Markup</span><b>${n.mu.toFixed(2)}x</b></div>
    <div class="sdk tax"><span>With tax</span><b>${money(n.withTax)}</b></div><span class="sdsp"></span>
    ${moved ? `<span class="sdd ${d.price<0?'dn':''}" title="What ${esc(T[1])} has moved since you opened it">${esc(T[1])} <b>${sdSigned(d.price, money)}</b></span>` : ''}
    <span class="sdstep">Step ${ix+1} of ${TABS.length} &#183; <b>${esc(T[1])}</b></span>
    <button class="sdbtn${exN?' hot':''}" onclick="openD('ex')" title="Flags to check on this version">${ico('ex')}<span>Flags</span><b>${exN}</b></button>
    ${wbMoreBtn('sd')}<button class="sdbtn sdsum${SC.open?' on':''}" onclick="scToggle()" aria-pressed="${SC.open}">${ico('chart')}<span>Summary</span></button>`;
  sdPlace();
  if (!SC.open) { card.classList.remove('on'); card.innerHTML = ''; return; }
  const row = (k, v, cls='', sub='') => `<div class="scr ${cls}"><span>${k}${sub?`<small>${sub}</small>`:''}</span><b>${v}</b></div>`;
  const q = n.q && n.q.use ? n.q : null;
  const head = `<div class="sch" onpointerdown="scDrag(event)"><span class="grip">${ico('grip')}</span><div>${SC.min ? `<b>${money(n.total)}<i>${pct(n.margin)}</i></b>` : `<b>Summary</b><small>${esc(W.job.client)} &#183; ${cpre(W)}v${W.vno} &#183; ${esc(vLabel(W))}</small>`}</div>
    <button class="scib" onclick="scMin()" aria-label="${SC.min?'Expand the summary':'Minimize the summary'}" title="${SC.min?'Expand':'Minimize'}">${ico(SC.min?'scmax':'scmin')}</button>
    <button class="scib" onclick="scToggle(false)" aria-label="Close the summary" title="Close">${ico('x')}</button></div>`;
  const tabBox = moved
    ? `<div class="sctab"><b>${esc(T[1])}</b> since you opened it<div class="scdl"><span>Price <b class="num">${sdSigned(d.price, money)}</b></span><span>Margin <b class="num">${sdPts(d.margin)}</b></span></div></div>`
    : `<div class="sctab zero"><b>${esc(T[1])}</b> has not moved the price since you opened it.</div>`;
  const body = `<div class="scb">
    ${row('Costs', money(n.cost))}${row('Markup', n.mu.toFixed(2)+'x')}${row('Margin', pct(n.margin), ok?'ok':'low', ok?`Floor ${pct(n.floor)}`:`Under the ${pct(n.floor)} floor`)}${row('Subtotal', money(n.subtotal), '', 'Before discounts and tax')}
    <div class="schero"><span>Price</span><b>${money(n.total)}</b><em>After tax and discounts</em></div>
    ${n.disc <= -0.5 ? row('Price raised to hold margin', '+'+money(-n.disc), '', 'Priced in. Never shown as a discount.') : ''}${row('Total discount applied', n.disc >= 0.5 ? '-'+money(n.disc) : money(0), n.disc>=0.5?'neg':'', n.disc < 0.5 ? '' : n.shown < 0.5 ? 'Priced in. The proposal does not show it.' : Math.abs(n.shown - n.disc) < 1 ? 'All of it shows on the proposal.' : `${money(n.shown)} shows on the proposal.`)}
    ${row('Total est. taxes', money(n.tax), '', n.rate ? `${(n.rate*100).toFixed(2).replace(/\.?0+$/,'')}% on taxable items` : '')}
    ${row('Total est. profit', money(n.profit))}
    ${q ? row('Rewards points applied', '-'+money(n.total - q.due), 'neg', `${pts(q.use)} points`) + row('Cash due', money(q.due)) : ''}
    <div class="scrule"></div>
    ${row('Est. GC costs', n.gc ? money(n.gc) : 'Not estimated', '', n.gcReady ? 'Paid to the GC. Shown to the client, not in the price.' : 'Paid to the GC. Not in the price.')}
    ${row('All in total', money(n.total + n.gc), 'all')}
    <div class="scmode">${ico('deal')}<span>${sdDealLine()}</span></div>
    ${tabBox}</div>`;
  card.className = 'on' + (SC.min ? ' min' : '');
  card.innerHTML = head + (SC.min ? '' : body);
  scPlace(card);
}
// The bar sits over the canvas, not the sidebar, and only once the header numbers are out of view
function sdPlace(){ const dock = document.getElementById('sumdock'), sb = document.getElementById('sumbar'), mw = document.querySelector('.mainwrap');
  if (!dock || !dock.innerHTML || !sb || !mw) { if (dock) dock.classList.remove('on'); return; }
  const r = mw.getBoundingClientRect(), cs = getComputedStyle(mw), pl = parseFloat(cs.paddingLeft)||0, pr = parseFloat(cs.paddingRight)||0;
  let top = 8; const side = document.querySelector('.side'); if (side) { const s = side.getBoundingClientRect(); if (s.width > window.innerWidth*0.8 && s.top <= 0.5 && s.bottom > 0) top = s.bottom + 6; }
  dock.style.left = Math.round(r.left + pl) + 'px'; dock.style.width = Math.max(0, Math.round(r.width - pl - pr)) + 'px'; dock.style.top = top + 'px';
  const blocked = document.querySelector('.mscrim,.cpwrap');
  dock.classList.toggle('on', sb.getBoundingClientRect().bottom < top && !blocked); }
function scPlace(card){ card = card || document.getElementById('sumcard'); if (!card || !card.classList.contains('on')) return;
  const w = card.offsetWidth || 340, h = card.offsetHeight || 200;
  if (SC.x == null || SC.y == null) { SC.x = window.innerWidth - w - 24; SC.y = 64; }
  const x = Math.max(8, Math.min(SC.x, window.innerWidth - w - 8)), y = Math.max(8, Math.min(SC.y, window.innerHeight - Math.min(h, 60) - 8));
  card.style.left = x + 'px'; card.style.top = y + 'px'; }
function scToggle(on){ SC.open = on==null ? !SC.open : !!on; if (SC.open) SC.min = false; scSave(); render(); }
function scMin(){ SC.min = !SC.min; scSave(); sdPaint(); }
function scDrag(e){ if (e.button!=null && e.button!==0) return; if (e.target.closest('button')) return;
  const card = document.getElementById('sumcard'); if (!card) return; e.preventDefault();
  const r = card.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top; card.classList.add('drag');
  const mv = ev => { SC.x = ev.clientX - ox; SC.y = ev.clientY - oy; scPlace(card); };
  const up = () => { card.classList.remove('drag'); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); SC.x = parseFloat(card.style.left); SC.y = parseFloat(card.style.top); scSave(); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up); }
{ const _render = render; render = function(){ _render(); popPlace(); document.documentElement.classList.toggle('rcopen', (!!S.rcm || S.modal==='allow' || S.modal==='advwhy') && !S.pub); sdPaint(); wbMenuPlace(); document.querySelectorAll('textarea[oninput*="growTa"]').forEach(t=>{ if (t.offsetParent) growTa(t); }); }; }
window.addEventListener('scroll', sdPlace, {passive:true});
window.addEventListener('resize', ()=>{ sdPlace(); scPlace(); });
// A collapsed or expanded sidebar changes the canvas width without a scroll
if (window.ResizeObserver) { const ro = new ResizeObserver(()=>sdPlace()); const mw = document.querySelector('.mainwrap'); if (mw) ro.observe(mw); }
sdPaint();
