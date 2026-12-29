import { it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseBrowserPast } from '../legacy/past-jobs';
import { parsePastFile, makePastRecord, pastPreview, derivedProject, pastRole, excelCents, FORMULA_ERROR } from '../lib/past-jobs';
import { createContext, runInContext } from 'node:vm';
import { ME_KEY, STORE_KEY } from '../lib/mcp/engine';
import { startEngine } from '../lib/mcp/engine';
const dir=process.env['V25_FIXTURE_DIR'];
it('only admins and estimators may import history',()=>{expect(pastRole('Admin')).toBe(true);expect(pastRole('Estimator')).toBe(true);expect(pastRole('Team lead')).toBe(false);});
it.skipIf(!dir)('both real revisions parse identically through browser and MCP paths, preserve issued values and reprice with corrected math',async()=>{
 const e=await startEngine('2026-12-29',{});
 for(const [filename,total] of [['10534_ISC_West_-_Pricing_Tool.xlsx',258745.08],['10534_ISC_West_-_Pricing_Tool_-_R1.xlsx',281110.17]] as const){
  const bytes=new Uint8Array(readFileSync(`${dir}/${filename}`));const app=parseBrowserPast(bytes,filename,e),mcp=parsePastFile(bytes,filename,e);expect(app).toEqual(mcp);
  expect(()=>makePastRecord(app,'p','w',undefined as never)).toThrow('Pick Signed');const rec=makePastRecord(app,'p','w','Signed');expect(rec.project['est']).toBe('Estimator not recorded');expect(rec.workbook['frozenCard']['historicalODC']).toEqual({costPercent:0.02,markup:2});expect((e.compute(rec.workbook)['main'] as Record<string,number>)['withTax']).toBeCloseTo(total,2);
  const old=JSON.stringify(rec),preview=pastPreview(rec.workbook,app.card,'test',e);expect(JSON.stringify(rec)).toBe(old);expect(preview.workbook['past']).toBeUndefined();expect(preview.workbook['issuedValues']).toBeUndefined();expect(preview.workbook['items'].map((x:{qty:number})=>x.qty)).toEqual(rec.workbook['items'].map((x:{qty:number})=>x.qty));
  if(app.parsed.revision===0){expect(rec.workbook['issuedValues']).toMatchObject({onsite:2864,odc:3959.43});expect(app.report.formulaFlag).toBe(FORMULA_ERROR);expect(preview.nowTotal).toBeGreaterThan(total);}
  const n=derivedProject(rec.workbook,rec.project,{jobno:'new',show:'New show',showOpen:'2027-04-01',installStart:'2027-03-30',due:'2027-03-01',est:'Liz Tran',client:'Salto Systems',city:'Las Vegas, NV',w:30,d:50},app.card,'current',e,'new','new-w','2026-12-29');expect(n.project['status']).toBe('active');expect(n.workbook['version']['status']).toBe('Draft');expect(n.workbook['frozenCard']).toBeUndefined();expect(n.workbook['basedOn']['workbook']).toBe('w');
 }
},60000);
it('new work requires its own job number, show, dates and estimator',async()=>{const e=await startEngine('2026-12-29',{});expect(()=>derivedProject({}, {}, {}, e.RC0,'current',e,'p','w','2026-12-29')).toThrow('Enter the new job number');});

// Alex, Dec 29 2026: three rules for past jobs. (1) No Deal check, anywhere. (2) Date Created is the priced date;
// a signed date only when one is recorded. (3) Every proposal section, the subtotal and the total as the workbook issued them.
type D=Record<string,any>;
const ALEX=JSON.stringify({key:'alex',name:'Alex Lancuba',email:'alexl@exhibithappy.com',role:'Admin',avatar:''});
const hubWith=async(change:(state:D)=>void)=>{const storage=new Map<string,string>();
 const ctx=createContext({window:{addEventListener(){},innerWidth:1440,location:{hash:''}},document:{readyState:'loading',addEventListener(){}},localStorage:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)},location:{hash:''},setInterval:()=>0,setTimeout:()=>0,clearInterval(){},clearTimeout(){},requestAnimationFrame(){},URL,Uint32Array,crypto:globalThis.crypto});
 runInContext(readFileSync('public/legacy/hub-app.js','utf8'),ctx);
 const state=JSON.parse(runInContext("JSON.stringify({RCS: packRCS(RCS), PROJ, WBK, TEAM, NOTES: [], DIR: null, MARKS: null, mode: 'sample', alt: null, TCFG})",ctx) as string) as D;
 change(state);return startEngine('2026-12-29',{[STORE_KEY]:JSON.stringify(state),[ME_KEY]:ALEX});};
// A practice version priced far under the margin floor: a live job needs a manager; the same numbers on a past job do not.
const underFloor=(state:D,past:boolean)=>{const w=Object.values(state['WBK'] as D).find((x:D)=>x['version'].status==='Draft'&&(x['items']||[]).length>3) as D,p=(state['PROJ'] as D[]).find(x=>x['id']===w['pid'])!;
 w['disc']={rental:95,graphics:95,cp:95,av:95,floor:95,furn:95};
 if(past){w['version'].status='Issued';p['status']='archived';p['past']={pricedMonth:'2026-01'};w['past']={revision:0,filename:'x.xlsx',pricedMonth:'2026-01',pricedDate:'2026-01-15',signedDate:'',formulaFlag:'',outcome:'Signed'};}
 return w['id'] as string;};
it('a past job gets no Deal check: no manager OK and no lowest-price warning in the summary, the flags or the engine',async()=>{
 let id='';const live=await hubWith(s=>{id=underFloor(s,false);}),liveDeal=(live.summary({workbook:id}) as D)['deal'];
 expect(liveDeal.manager_ok_needed).toBe(true);expect(JSON.stringify(live.flags({workbook:id}))).toContain('Below margin floor');
 const past=await hubWith(s=>{id=underFloor(s,true);}),sum=past.summary({workbook:id}) as D,text=JSON.stringify([sum,past.flags({workbook:id})]);
 expect(sum['deal'].status).toBe('Past job, priced January 2026. No Deal check.');expect(sum['deal'].manager_ok_needed).toBe(false);
 for(const banned of ['Below the lowest price','Needs manager approval','Below margin floor','manager approval'])expect(text).not.toContain(banned);
 expect(sum['priced']).toBe('2026-01-15');expect(sum['signed']).toBeNull();expect(sum['signed_date']).toBe('Signed date not recorded');expect(sum['status']).toBe('Signed');
},60000);
it('rounds cents the way the workbook shows them',()=>{expect(excelCents(37396.515)).toBe(37396.52);expect(excelCents(45198.975000000006)).toBe(45198.98);expect(excelCents(271802.9651712)).toBe(271802.97);expect(excelCents(250004.37001120005)).toBe(250004.37);});
it.skipIf(!dir)('both real versions: sections, subtotal and total to the cent as issued, no signed date from Date Created',async()=>{
 const e=await startEngine('2026-12-29',{});
 for(const [filename,sub,total,sections] of [['10534_ISC_West_-_Pricing_Tool.xlsx',250004.37,258745.08,{Rental:94335.97,'Client Purchase':3916.53,Graphics:33708.6,AV:45198.98,Flooring:15731.6,Furniture:5811,Transportation:5302.5,'I&D':45999.2}],['10534_ISC_West_-_Pricing_Tool_-_R1.xlsx',271802.97,281110.17,{Rental:106081.43,'Client Purchase':7918.67,Graphics:37396.52,AV:47416.05,Flooring:15731.6,Furniture:2668,Transportation:5302.5,'I&D':49288.2}]] as const){
  const file=parsePastFile(new Uint8Array(readFileSync(`${dir}/${filename}`)),filename,e),rec=makePastRecord(file,'p','w','Signed');
  expect(rec.workbook['issuedValues'].sections).toEqual(sections);
  const main=e.compute(rec.workbook)['main'] as D;expect(main['sub']).toBe(sub);expect(main['withTax']).toBe(total);expect(main['floor']).toBe(0);
  const by:Record<string,number>={};const names:Record<string,string>={cp:'Client Purchase',rental:'Rental',graphics:'Graphics',av:'AV',floor:'Flooring',furn:'Furniture',freight:'Transportation',id:'I&D'};
  for(const r of main['rows'] as D[]){const n=names[r['gr']];if(n)by[n]=(by[n]??0)+r['disc'];}
  for(const [k,v] of Object.entries(sections))expect(Math.round(by[k]!*100)/100).toBe(v);
  expect(file.report.categories.filter(c=>['Subtotal','Investment',...Object.keys(sections)].includes(c.category)).every(c=>c.difference===0)).toBe(true);
  // Date Created prices the job; it never signs it.
  expect(rec.workbook['past'].pricedDate).toBe('2026-01-15');expect(rec.workbook['signedAt']).toBeUndefined();expect(rec.project['signed']).toEqual({wid:'w',date:null});
  const dated=makePastRecord(file,'p','w','Signed','','','2026-02-03');expect(dated.workbook['signedAt']).toBe('2026-02-03');expect(dated.project['signed']).toEqual({wid:'w',date:'2026-02-03'});
  expect(makePastRecord(file,'p','w','Lost','','','2026-02-03').workbook['signedAt']).toBeUndefined();
  expect(()=>makePastRecord(file,'p','w','Signed','','','Feb 3')).toThrow('signed date');
  // Repricing still uses the Hub's own math, on today's card.
  expect(pastPreview(rec.workbook,file.card,'test',e).thenTotal).toBe(total);
 }
},60000);
