import {existsSync,readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {expect,it,describe} from 'vitest';
import * as XLSX from 'xlsx';
import {startEngine} from '../lib/mcp/engine';
import {derivedProject,parsePastFile,pastPreview,pastStartCarry,repriceWorkbook} from '../lib/past-jobs';
const root=process.env['V25_FIXTURE_DIR']||'/mnt/user-uploads/project';
const file='10942_Pricing_Tool_Estimate_R3.xlsx';
const details={jobno:'test-new',show:'Test',showOpen:'2027-01-20',installStart:'2027-01-18',est:'Test estimator'};
it('nonmultiple typed area stays flagged on a dimensional row; no dimensions retain editable typed area',()=>{
 const a=pastStartCarry({hanging:[{l:30,w:0,hgt:5,sides:2,sourceSqft:275}]}).hanging;
 expect(a).toHaveLength(1);expect(a[0]).toMatchObject({l:30,signReview:{typed:275,area:150}});expect(a[0]).not.toHaveProperty('sourceSqft');
 const b=pastStartCarry({hanging:[{l:0,w:0,hgt:0,sides:2,sourceSqft:275}]}).hanging;
 expect(b[0]).toMatchObject({typedSqft:275,signReview:{typed:275,area:0}});
});
it('only new-work carry enumerates lowered categories, without changing the source',()=>{
 const w={hanging:[],lowmu:{AV:true,Flooring:false},muVal:{AV:1.3}};const before=JSON.stringify(w);
 expect(pastStartCarry(w).lowered).toEqual([{category:'AV',value:1.3}]);expect(JSON.stringify(w)).toBe(before);
});
it('typed area yields to usable edited dimensions and flags can be cleared only on editable versions by estimators/admins',()=>{
 const ctx=createContext({console,window:{addEventListener(){}},document:{readyState:'loading',addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},location:{hash:''},setTimeout:()=>0,setInterval:()=>0,clearInterval(){},clearTimeout(){},URL,Uint32Array,crypto:globalThis.crypto});
 runInContext(readFileSync('public/legacy/hub-app.js','utf8'),ctx);
 const r=(s:string)=>runInContext(s,ctx);r("PROJ=[{id:'p',status:'active'}];W={pid:'p',version:{status:'Draft'},hanging:[{l:0,w:0,hgt:0,typedSqft:275,signReview:{typed:275,area:0}}]};commit=()=>{};ME.role='Team lead';pastSignClear(0)");expect(r('!!W.hanging[0].signReview')).toBe(true);
 r("ME.role='Estimator';W.version.status='Issued';pastSignClear(0)");expect(r('!!W.hanging[0].signReview')).toBe(true);
 r("W.version.status='Draft';pastSignClear(0)");expect(r('!!W.hanging[0].signReview')).toBe(false);expect(r('W.hanging[0].typedSqft')).toBe(275);
 r("setW('hanging.0.l',30);setW('hanging.0.hgt',5)");expect(r('W.hanging[0].typedSqft')).toBeUndefined();
});
it('template notes are hidden by text wherever located; custom notes remain and stored evidence is untouched',()=>{
 const ctx=createContext({console,window:{addEventListener(){}},document:{readyState:'loading',addEventListener(){}},localStorage:{getItem:()=>null,setItem(){}},location:{hash:''},setTimeout:()=>0,setInterval:()=>0,clearInterval(){},clearTimeout(){},URL,Uint32Array,crypto:globalThis.crypto});runInContext(readFileSync('public/legacy/hub-app.js','utf8'),ctx);
 for(const text of ['*To include','Design Time','30% GM or over','1.65 m/u range for new salesteam members','*1c adjustment included','1'])expect(runInContext(`pastSourceNote(${JSON.stringify(text)})`,ctx)).toBe(false);
 expect(runInContext(`pastSourceNote('Check the overhead rigging with Amy')`,ctx)).toBe(true);
});
describe.skipIf(!existsSync(root+'/'+file))('real sign and deal regression',()=>{
 it('10942 creates two editable signs: 300 sqft, then 200; historical preview stays $203,784.25',async()=>{
  const e=await startEngine('2026-12-30',{}),f=parsePastFile(new Uint8Array(readFileSync(root+'/'+file)),file,e),source=f.workbook,original=JSON.stringify(source);
  const {workbook:w}=derivedProject(source,{id:'past',jobno:'10942'},details,f.card,f.card['name'],e,'test-p','test-w','2026-12-30');
  expect(w['hanging']).toHaveLength(2);expect(w['hanging'].every((h:any)=>h.l===30&&h.hgt===5&&!('sourceSqft' in h))).toBe(true);
  expect(w['lowmu']).toEqual({});expect(w['muVal']).toEqual({});expect(w['disc']).toEqual(source['disc']);expect(w).not.toHaveProperty('v25Source');
  const a=e.compute(w,f.card)['gfx'] as Record<string,any>;expect(a['hang'].reduce((s:number,h:any)=>s+h.sqft,0)).toBe(300);expect(a['hangP']).toBe(8400);
  w['hanging'][0].l=10;const b=e.compute(w,f.card)['gfx'] as Record<string,any>;expect(b['hang'].reduce((s:number,h:any)=>s+h.sqft,0)).toBe(200);expect(b['hangP']).toBe(5600);
  const repriced=repriceWorkbook(source,f.card,f.card['name'],e);expect(repriced['hanging'][0].sourceSqft).toBe(300);expect(repriced['lowmu']).toEqual(source['lowmu']);expect(repriced['muVal']).toEqual(source['muVal']);expect(pastPreview(source,f.card,f.card['name'],e).thenTotal).toBe(203784.25);expect(JSON.stringify(source)).toBe(original);
 },30000);
 it('finds a custom note below row 23 while keeping template note evidence and handles unparenthesized GC headings',async()=>{
  const e=await startEngine('2026-12-30',{}),x=XLSX.read(readFileSync(root+'/'+file),{type:'buffer',cellDates:true,cellFormula:true});x.Sheets['Main']!['!ref']='A1:W37';x.Sheets['Main']!['T37']={t:'s',v:'Check the overhead rigging with Amy'};
  const pdf=x.Sheets['Proposal PDF']!;for(const a of Object.keys(pdf))if(!a.startsWith('!')&&/GC Services Subtotal/i.test(String(pdf[a].v)))pdf[a].v='Subtotal';
  pdf['B132']={t:'s',v:'8.0 GC Services - Guaranteed'};pdf['B141']={t:'s',v:'Subtotal'};pdf['F141']={t:'n',v:123};
  const f=parsePastFile(new Uint8Array(XLSX.write(x,{type:'array',bookType:'xlsx'})),file,e);
  expect(f.parsed.details['notes']).toContainEqual({sheet:'Main',cell:'T37',text:'Check the overhead rigging with Amy'});expect(f.parsed.details['notes'].some((n:any)=>n.text==='Design Time')).toBe(true);expect(f.parsed.targets['GC']).toBe(123);
 },30000);
});
