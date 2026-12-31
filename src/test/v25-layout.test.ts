// The V2.5 template moved columns and rows between jobs. These tests hold the reader to headings and labels,
// and hold the review to its two blocking rules.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseV25, reconcileV25, v25Blocked, v25IsFutureShow, v25ShowDate, v25ScheduleDate, V25_BLOCKED, V25_FUTURE_SHOW } from '../lib/v25';
import { makePastRecord, parsePastFile } from '../lib/past-jobs';
import { startEngine } from '../lib/mcp/engine';

type Cells = Record<string, string | number | boolean>;
const sheet = (cells: Cells) => { const aoa: unknown[][] = []; for (const [a, v] of Object.entries(cells)) { const { r, c } = XLSX.utils.decode_cell(a); (aoa[r] ??= [])[c] = v; } for (let i = 0; i < aoa.length; i++) aoa[i] ??= []; return XLSX.utils.aoa_to_sheet(aoa); };
// One ticked Local Full: $900 one way, 2 shipments, markup 1.5 = $2,700.
const transportOld: Cells = { D1: 'Cost (one way)', E1: 'Calc', F1: 'Trucks', G1: 'Shipments', H1: 'Total Cost RT', I1: 'M/U', J1: 'Total Price', B2: 'Local Freight',
  A3: false, B3: 'Local Half (advanced WHSE)', D3: 620, G3: 1, H3: 0, I3: 1.5, J3: 0, A4: false, B4: 'Local Half', D4: 620, G4: 2, H4: 0, I4: 1.5, J4: 0,
  A5: true, B5: 'Local Full', D5: 900, E5: 900, F5: 1, G5: 2, H5: 1800, I5: 1.5, J5: 2700, B6: 'Other Freight', B21: 'Adv Whse Allowances' };
// The newer template: a fuel surcharge column after Cost, and a fourth local row.
const transportNew: Cells = { D1: 'Cost (one way)', E1: '5% Fuel Surcharge', F1: 'Calc', G1: 'Trucks', H1: 'Shipments', I1: 'Total Cost RT', J1: 'M/U', K1: 'Total Price', B2: 'Local Freight',
  A3: false, B3: 'Steelhead Flatbed / BoxTruck', D3: 155, E3: 155, G3: 1, H3: 2, I3: 0, J3: 1.5, K3: 0, A4: false, B4: 'Local Half (advanced WHSE)', D4: 620, E4: 620, G4: 1, H4: 1, I4: 0, J4: 1.5, K4: 0,
  A5: false, B5: 'Local Half', D5: 620, E5: 620, G5: 1, H5: 2, I5: 0, J5: 1.5, K5: 0, A6: true, B6: 'Local Full', D6: 900, E6: 900, F6: 900, G6: 1, H6: 2, I6: 1800, J6: 1.5, K6: 2700, B7: 'Other Freight', B22: 'Adv Whse Allowances' };
const proposal = (totalRow: number | null, total: number): Cells => ({ B54: 'Exhibit Rental Package — All-Inclusive Subtotal', F54: 0, B65: 'Exhibit Rental Package — All-Inclusive Subtotal', F65: 0, B78: 'Graphics Production Subtotal', F78: 0,
  B90: 'Audio/Visual Package Subtotal', F90: 0, B100: 'Flooring Subtotal', F100: 0, B110: 'Furniture Subtotal', F110: 0, B120: 'Transportation Subtotal', F120: 2700, B131: 'Installation & Dismantle Subtotal', F131: 0,
  B143: 'Subtotal (All Sections)', F143: 2700, B144: 'Tax Rate', E144: 0, ...(totalRow ? { ['B' + totalRow]: 'TOTAL INVESTMENT:', ['E' + totalRow]: total } : {}) });
const book = (transport: Cells, pdf: Cells, infoExtra: Cells = {}) => { const wb = XLSX.utils.book_new();
  const add = (name: string, cells: Cells) => XLSX.utils.book_append_sheet(wb, sheet(cells), name);
  add('Milestones & Client Info', { A1: 'Milestone', A7: 'Show Start Date', A10: 'Date Created:', B10: '2026-12-17', A11: 'PO#:', B11: '99001', A17: 'Client:', B17: 'Layout Test', A18: 'Show Name:', B18: 'Test Show', A20: 'Booth Size:', B20: "20' x 20'", A21: 'Show Location', B21: 'Las Vegas, NV', ...infoExtra });
  add('Main', { A1: 'x', T10: 'Total Disount Applied', V10: 0, T11: 'Total est. taxes ->', V11: 0, W9: false });
  add('Proposal PDF', pdf); add('SH - Items', { B1: 'QTY' }); add('Rental Labor', { A1: 'Total Labor Cost', G14: 0 }); add('Rental Misc', { B74: 'Rental ODC', F74: 0 }); add('Transportation', transport);
  add('I&D', { A2: 'Day #', A3: 'Type', B3: 'ST 1', A10: 'Hourly Rate', A21: 'M/U', C21: 1.3, A25: 'City', C25: 'ST', D25: 'OT', A26: 'Las Vegas', C26: 139, D26: 212 });
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })); };

describe('reader follows headings and labels, not fixed cells', () => {
  it('reads named schedule dates in the show year, rolls across January, and rejects unknown/impossible dates', () => {
    expect(v25ScheduleDate('Mon. Nov. 30 @ 8 am','2026-12-02')).toBe('2026-11-30');
    expect(v25ScheduleDate('Fri. Dec. 4 @ 3 pm (Show Break)','2026-12-02')).toBe('2026-12-04');
    expect(v25ScheduleDate('Jan. 2 @ 8 am','2026-12-30')).toBe('2027-01-02');
    expect(v25ScheduleDate('Dec. 30 @ 8 am','2027-01-02')).toBe('2026-12-30');
    expect(v25ScheduleDate('1/2 @ 8 am','2026-12-30')).toBe('2027-01-02');
    expect(v25ScheduleDate('Feb. 30 @ 8 am','2026-02-20')).toBe('');
    expect(v25ScheduleDate('After show break','2026-12-02')).toBe('');
    expect(v25ScheduleDate('Nov. 30 @ 8 am','')).toBe('');
  });
  it('informational notes do not require price review, but genuine source or price gaps do', async () => {
    const engine=await startEngine('2026-12-29',{});
    const parsed=parseV25(book(transportNew,proposal(150,2700)), 'notes.xlsx',engine);
    expect(reconcileV25(parsed,engine).status,JSON.stringify(reconcileV25(parsed,engine))).toBe('Ready');
    expect(reconcileV25(parsed,engine).notes.some(n=>n.line==='Estimator')).toBe(true);
    parsed.issues.push({sheet:'Rental Item Price',cell:'F2',line:'Unpriced item',reason:'No usable rental price'});
    expect(reconcileV25(parsed,engine).status).toBe('Needs review');
    parsed.issues.pop();parsed.workbook['freight']['lv']['Local Full']=3;
    expect(reconcileV25(parsed,engine).status).not.toBe('Ready');
  });
  it('keeps an unreadable schedule time and note without treating it as a pricing warning', async () => {
    const engine=await startEngine('2026-12-29',{});
    const x=XLSX.read(book(transportNew,proposal(150,2700),{B7:'2026-12-02'}),{type:'array'});
    XLSX.utils.sheet_add_aoa(x.Sheets['I&D']!,[['After show break @ 3 pm (Confirm date)']],{origin:'B2'});
    XLSX.utils.sheet_add_aoa(x.Sheets['I&D']!,[[1]],{origin:'B4'});
    const parsed=parseV25(new Uint8Array(XLSX.write(x,{type:'array',bookType:'xlsx'})),'unknown-schedule.xlsx',engine);
    expect(parsed.workbook['idd']['days'][0]).toMatchObject({date:'',note:'After show break @ 3 pm (Confirm date)'});
    expect(reconcileV25(parsed,engine).notes.find(n=>n.cell==='B2')).toMatchObject({sheet:'I&D',affectsPrice:false});
    expect(reconcileV25(parsed,engine).unmapped.some(n=>n.cell==='B2')).toBe(false);
  });
  it('prices Transportation the same whether or not the fuel surcharge column is there', async () => {
    const engine = await startEngine('2026-12-29', {});
    for (const [transport, totalRow] of [[transportOld, 146], [transportNew, 150]] as const) {
      const parsed = parseV25(book(transport, proposal(totalRow, 2700)), 'layout.xlsx', engine), report = reconcileV25(parsed, engine);
      const line = report.categories.find(c => c.category === 'Transportation');
      // The fault this guards: reading M/U one column early returns Total Cost RT (1,800) and prices this line at $1,620,000.
      expect(line).toMatchObject({ workbook: 2700, hub: 2700, difference: 0 });
      expect(parsed.card['global'].find((r: { k: string }) => r.k === 'mu_local').v).toBe(1.5);
      expect(parsed.targets['Investment']).toBe(2700);
      expect(report.blocked).toBe('');
    }
  });
  it('no issued total is refused; more than 5% imports locked at its issued total with a review tag', async () => {
    const engine = await startEngine('2026-12-29', {});
    const zero = parsePastFile(book(transportNew, proposal(150, 0)), 'zero.xlsx', engine);
    expect(zero.report.status).toBe(V25_BLOCKED); expect(zero.report.blocked).toContain('Not a finished V2.5 workbook');
    expect(() => makePastRecord(zero, 'p', 'w', 'Signed', '', '2026-12')).toThrow(V25_BLOCKED);
    const none = parsePastFile(book(transportNew, proposal(null, 0)), 'none.xlsx', engine);
    expect(none.report.blocked).toContain('No Total investment line');
    const far = parsePastFile(book(transportNew, proposal(150, 2500)), 'far.xlsx', engine);
    expect(far.report.blocked).toBe('');const rec=makePastRecord(far, 'p', 'w', 'Signed', '', '2026-12');expect(rec.workbook['past']['ratesToReview']).toBe(true);expect(rec.workbook['issuedValues']['investment']).toBe(2500);expect(rec.workbook['version']['status']).toBe('Issued');
    const near = parsePastFile(book(transportNew, proposal(150, 2600)), 'near.xlsx', engine);
    expect(near.report.blocked).toBe(''); expect(near.report.status).toBe('Needs review');
  });
  it('blocking rules: $0 or missing total only; any math variance stays importable', () => {
    expect(v25Blocked(0, 3442685.37)).toContain('Not a finished V2.5 workbook');
    expect(v25Blocked(0, 0, false)).toContain('No Total investment line');
    expect(v25Blocked(100000, 105000.01)).toBe('');
    expect(v25Blocked(100000, 94999.99)).toBe('');
    expect(v25Blocked(100000, 105000)).toBe('');
    expect(v25Blocked(281110.17, 281110.17)).toBe('');
  });
  it('future show dates come from Show Start Date or Show Date text; unknown dates stay normal and future shows can be Signed', async () => {
    expect(v25ShowDate('2027-04-07', 'March 25 - 27, 2026')).toBe('2027-04-07');
    expect(v25ShowDate('', 'March 25 - 27, 2026')).toBe('2026-03-25');
    expect(v25ShowDate(undefined, 'April 7-9, 2027')).toBe('2027-04-07');
    expect(v25ShowDate(null, 'Dec. 2-4, 2026')).toBe('2026-12-02');
    expect(v25ShowDate('', 'May 30 - June 2, 2027')).toBe('2027-05-30');
    expect(v25ShowDate('', 'TBD')).toBe('');
    expect(v25ShowDate('', '')).toBe('');
    expect(v25IsFutureShow('2027-04-07', '2026-12-29')).toBe(true);
    expect(v25IsFutureShow('2026-12-29', '2026-12-29')).toBe(false);
    expect(v25IsFutureShow('2026-03-25', '2026-12-29')).toBe(false);
    expect(v25IsFutureShow('', '2026-12-29')).toBe(false);
    const engine = await startEngine('2026-12-29', {});
    // Show Start Date blank -> falls back to Show Date text
    const futureText = parsePastFile(book(transportNew, proposal(150, 2700), { A19: 'Show Date:', B19: 'April 7-9, 2027' }), 'future-text.xlsx', engine, '2026-12-29');
    expect(futureText.parsed.details['showOpen']).toBe('2027-04-07');
    expect(futureText.report.futureShow).toBe(true);
    expect(futureText.report.futureNotice).toBe(V25_FUTURE_SHOW);
    expect(makePastRecord(futureText, 'p', 'w', 'Signed', '', '2026-12', '', '2026-12-29').workbook['past'].outcome).toBe('Signed');
    expect(makePastRecord(futureText, 'p', 'w', 'Lost', '', '2026-12', '', '2026-12-29').workbook['past'].outcome).toBe('Lost');
    expect(makePastRecord(futureText, 'p', 'w', 'Archived', '', '2026-12', '', '2026-12-29').workbook['past'].outcome).toBe('Archived');
    // Neither date present -> unknown, no notice, Signed allowed
    const unknown = parsePastFile(book(transportNew, proposal(150, 2700), { A19: 'Show Date:', B19: 'TBD' }), 'unknown.xlsx', engine, '2026-12-29');
    expect(unknown.parsed.details['showOpen']).toBe('');
    expect(unknown.report.futureShow).toBe(false);
    expect(makePastRecord(unknown, 'p', 'w', 'Signed', '', '2026-12', '', '2026-12-29').workbook['past'].outcome).toBe('Signed');
  });
});

describe('Import past jobs window', () => {
  const hub = () => { const store = new Map<string, string>(), node = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, appendChild() {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, insertAdjacentHTML() {} });
    const ctx = createContext({ console, setTimeout, clearTimeout, setInterval() { return 0; }, clearInterval() {}, navigator: { userAgent: '' }, location: { hash: '', href: '', search: '' }, matchMedia: () => ({ matches: false, addEventListener() {} }),
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
      document: { readyState: 'loading', addEventListener() {}, getElementById: node, querySelector: node, querySelectorAll: () => [], createElement: node, body: node(), documentElement: node() }, addEventListener() {}, removeEventListener() {} });
    (ctx as Record<string, unknown>)['window'] = ctx; runInContext(readFileSync('public/legacy/hub-app.js', 'utf8'), ctx); return (src: string) => runInContext(src, ctx); };
  it('forgets its review table once it is closed, and only readable new rows can be ticked or imported', () => {
    const run = hub();
    run("S.drawer='new';S.newStep='past';S.past={rows:[{filename:'11370.xlsx',selected:false}]};pastTidy()");
    expect(run('S.past.rows.length')).toBe(1);
    run('S.drawer=null;pastTidy()');
    expect(run('S.past')).toBe(null); expect(run('S.newStep')).toBe(null);
    // The Reprice preview is not the review table and stays.
    run("S.past={kind:'preview',wid:'w'};pastTidy()"); expect(run('S.past.kind')).toBe('preview');
    expect(run("pastCan({status:'Needs review'})")).toBe(true);
    expect(run("pastCan({status:'Already in the Hub'})")).toBe(false);
    expect(run("pastCan({status:\"Couldn't read this workbook\",blocked:'Not a finished V2.5 workbook'})")).toBe(false);
    expect(run("pastCan({error:'Not a V2.5 workbook'})")).toBe(false);
  });
  it('every row the browser reads starts unticked', () => {
    const src = readFileSync('src/legacy/past-jobs.ts', 'utf8');
    expect(src).not.toMatch(/selected:\s*true/); expect(src.match(/selected:\s*false/g)?.length).toBe(2);
  });
  it('readable new revisions are ready without selection or an outcome', () => {
    const run=hub();
    expect(run("pastImportReady({details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',selected:false,outcome:'Signed',pricedMonth:'2026-12'})")).toBe(true);
    expect(run("pastImportReady({details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',selected:true,outcome:'Signed',pricedMonth:'2026-12'})")).toBe(true);
    expect(run("pastImportReady({details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',selected:true,outcome:'Signed',pricedMonth:'2026-12',futureShow:true})")).toBe(true);
    expect(run("pastImportReady({details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',selected:true,outcome:'Lost',pricedMonth:'2026-12',futureShow:true})")).toBe(true);
    expect(run("pastImportReady({details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',selected:true,outcome:'Lost',pricedMonth:'2026-12',error:'Unreadable'})")).toBe(false);
    expect(run("pastImportHint({rows:[{details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',pricedMonth:'2026-12',outcome:''}]})")).toBe('');
  });
  it('keeps added files, and a read finishing after close cannot repopulate a new window', async () => {
    const run=hub();
    run("DMODE='live';render=()=>{};S.drawer='new';S.newStep='past';S.past={rows:[{filename:'first.xlsx'}]};window.EH_past={capture:files=>files.map(f=>({filename:f.name,ready:Promise.resolve({bytes:new Uint8Array()})})),read:async(files,progress)=>{progress({filename:files[0].filename,selected:false,status:'Ready'},0)}}");
    await run("pastRead([{name:'second.xlsx'}])");
    expect(run('S.past.rows.map(r=>r.filename)')).toEqual(['first.xlsx','second.xlsx']);
    run("window.EH_past.read=()=>new Promise(resolve=>{window.finishRead=resolve});");
    const pending=run("pastRead([{name:'third.xlsx'}])");
    run("pastClose();S.drawer='new';S.newStep='past';S.past={rows:[]};window.finishRead([])");await pending;
    expect(run('S.past.rows.length')).toBe(0);
  });
  it('retains bytes for Undo on removal and releases them on close and successful import',async()=>{
    const run=hub();run("render=()=>{};S.past={rows:[{bytes:new Uint8Array([1]),filename:'one.xlsx'}]};window.row=S.past.rows[0];pastRemove(0)");
    expect(run('Array.from(window.row.bytes)')).toEqual([1]);expect(run('S.past.rows.length')).toBe(0);run('pastUndoGo()');expect(run('S.past.rows[0]===window.row')).toBe(true);run('pastClose()');expect(run('window.row.bytes')).toBeUndefined();
    run("S.past={rows:[{bytes:new Uint8Array([2])}]};window.row=S.past.rows[0];pastClose()");expect(run('window.row.bytes')).toBeUndefined();
    run("S.past={rows:[{bytes:new Uint8Array([3]),filename:'three.xlsx',details:{jobNumber:'3',client:'Test',show:'Show',width:20,depth:20},selected:true,status:'Ready',outcome:'Lost',pricedMonth:'2026-12'}]};window.row=S.past.rows[0];window.EH_past={call:async(input,files)=>{window.upload=files;return {imported:1}}}");
    await run('pastImport()');expect(run('window.upload[0].filename')).toBe('three.xlsx');expect(run('Array.from(window.upload[0].bytes)')).toEqual([3]);expect(run('window.row.bytes')).toBeUndefined();
  });
  it('starts capture before the first render and resets the file input after reading',async()=>{
    const run=hub();run("DMODE='live';window.order=[];render=()=>window.order.push('render');S.past={rows:[]};window.input={value:'picked'};window.EH_past={capture:files=>{window.order.push('capture');return [{filename:'file.xlsx',ready:Promise.resolve({bytes:new Uint8Array()})}]},read:async(files,progress)=>{progress({filename:'file.xlsx',status:'Ready'},0)}}");
    await run("pastRead([],window.input)");expect(run('window.order[0]')).toBe('capture');expect(run('window.input.value')).toBe('');expect(run("'file' in S.past.rows[0]")).toBe(false);
  });
  it('the toolbar uses singular file and states the missing outcome or selection',()=>{
    const run=hub();expect(run("pastCount({rows:[{details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',outcome:'',pricedMonth:'2026-12'}]})")).toBe('1 file · 1 job · 1 ready · 1 without an outcome');
    expect(run("pastCount({rows:[{details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',outcome:'Lost',selected:false,pricedMonth:'2026-12'}]})")).toBe('1 file · 1 job · 1 ready');
    expect(run("pastCount({rows:[{details:{jobNumber:'1',client:'Test',show:'Show',width:20,depth:20},status:'Ready',outcome:'Lost',selected:true,pricedMonth:'2026-12'}]})")).toBe('1 file · 1 job · 1 ready');
  });
});

// Real workbooks stay private (the repository is public): point V25_FIXTURE_DIR at a folder that holds them.
const dir = process.env['V25_FIXTURE_DIR'];
const real = (start: string) => dir && existsSync(dir) ? readdirSync(dir).find(f => f.startsWith(start) && f.endsWith('.xlsx')) : undefined;
describe.skipIf(!real('11370'))('11370 (newer template): the misread that gave $3,442,685.37 against $0.00', () => {
  it('reads every section, the subtotal, tax and total to the cent', async () => {
    const engine = await startEngine('2026-12-29', {}), name = real('11370')!;
    const parsed = parseV25(new Uint8Array(readFileSync(`${dir}/${name}`)), name, engine), report = reconcileV25(parsed, engine);
    expect(parsed.details).toMatchObject({ jobNumber: '11370', client: 'Salto Systems', show: 'ISC West', pricedMonth: '2026-12', showOpen: '2027-04-07' });
    const by = Object.fromEntries(report.categories.map(c => [c.category, c]));
    expect(by['Transportation']).toMatchObject({ workbook: 5490, hub: 5490 });
    expect(by['Investment']).toMatchObject({ workbook: 348882.38, hub: 348882.38 });
    for (const c of report.categories) expect(c.difference, c.category).toBe(0);
    expect(report.lineDifferences).toEqual([]); expect(report.blocked).toBe('');
    expect(parsed.card['historicalODC']).toEqual({ costPercent: 0.04, markup: 1 });
    const file = parsePastFile(new Uint8Array(readFileSync(`${dir}/${name}`)), name, engine, '2026-12-29');
    expect(file.report.futureShow).toBe(true);
    expect(file.report.futureNotice).toBe(V25_FUTURE_SHOW);
    expect(makePastRecord(file, 'p', 'w', 'Signed', '', '2026-12', '', '2026-12-29').workbook['past'].outcome).toBe('Signed');
    expect(makePastRecord(file, 'p', 'w', 'Lost', '', '2026-12', '', '2026-12-29').workbook['past'].outcome).toBe('Lost');
  });
});
describe.skipIf(!real('11334'))('11334 Flowhub R3', () => {
  it('reads $109,140.44 to the cent', async () => {
    const engine = await startEngine('2026-12-29', {}), name = real('11334')!;
    const file = parsePastFile(new Uint8Array(readFileSync(`${dir}/${name}`)), name, engine);
    const total = file.report.hubMath.find(c => c.category === 'Investment');
    expect(total).toMatchObject({ workbook: 109140.44, hub: 109140.44 }); expect(file.report.blocked).toBe('');
    expect(file.report.status).toBe('Ready');
    for(const c of file.report.hubMath)expect(c.difference,c.category).toBe(0);
    expect(file.report.hubMath.find(c=>c.category==='I&D')).toMatchObject({workbook:16728.4,hub:16728.4});
    expect(file.report.hubMath.find(c=>c.category==='Graphics')).toMatchObject({workbook:18224.36,hub:18224.36});
    expect(file.report.unmapped).toEqual([]);expect(file.report.lineDifferences).toEqual([]);
    expect(file.report.notes.map(n=>[n.sheet,n.cell,n.line])).toEqual([
      ['Milestones & Client Info','','Estimator'],
      ['Graphics - Print & Hanging Sign','F34','Pillowcase Fabric Graphic - Banner Header (Double-Sided)'],
      ['Graphics - Print & Hanging Sign','F50','Pillowcase Fabric Graphic - Hanging Sign (Double-Sided)'],
    ]);
    expect(file.workbook['idd']['days'].map((d:{date:string;note:string})=>[d.date,d.note])).toEqual([
      ['2026-11-30','Mon. Nov. 30 @ 8 am'],['2026-12-01','Tue. Dec. 1 @ 8 am'],
      ['2026-12-04','Fri. Dec. 4 @ 3 pm (Show Break)'],['2026-12-05','Sat. Dec. 5 @ 8 am'],
    ]);
    const record=makePastRecord(file,'test-p','test-w','Signed');
    expect(record.workbook['importDifferences']).toEqual([]);
    expect(record.workbook['importNotes']).toEqual(file.report.notes);
  });
});
