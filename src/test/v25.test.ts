import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { parseV25, reconcileV25, v25Revision, v25Groups, v25Date, v25IsDuplicate, reviewV25Batch } from '../lib/v25';
import { startEngine } from '../lib/mcp/engine';

it('orders original and marked revisions as versions of the same job',()=>{
  expect(v25Revision('10534_ISC_West_-_Pricing_Tool.xlsx')).toBe(0);
  expect(v25Revision('10534_ISC_West_-_Pricing_Tool_-_R1.xlsx')).toBe(1);
  expect(v25Groups([{filename:'job_R2.xlsx',jobNumber:'10534'},{filename:'job.xlsx',jobNumber:'10534'},{filename:'job_R1.xlsx',jobNumber:'10534'}])[0]?.versions.map(x=>v25Revision(x.filename))).toEqual([0,1,2]);
});
it('only the already imported exact revision is a duplicate, not the job itself',()=>{
  expect(v25IsDuplicate('10534',1,[{jobNumber:'10534',revision:0}])).toBe(false);
  expect(v25IsDuplicate('10534',1,[{jobNumber:'10534',revision:1}])).toBe(true);
  expect(v25IsDuplicate('999',1,[{jobNumber:'10534',revision:1}])).toBe(false);
});
it('dates preserve the created day and do not interpret arbitrary text',()=>{
  expect(v25Date(new Date('2026-01-15T00:00:00Z'))).toBe('2026-01-15');
  expect(v25Date('unknown')).toBe('');
});
it('rejects unrelated Excel workbooks and oversized files',async()=>{
  const engine=await startEngine('2026-12-29',{});
  const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['not a pricing tool']]),'Sheet1');
  expect(()=>parseV25(XLSX.write(wb,{type:'array',bookType:'xlsx'}),'not-v25.xlsx',engine)).toThrow('Not a V2.5 workbook');
  expect(()=>parseV25(new Uint8Array(15*1024*1024+1),'big.xlsx',engine)).toThrow('15 MB');
});
const dir=process.env['V25_FIXTURE_DIR'];
describe.skipIf(!dir)('10534 real original and R1: read-only reconciliation',()=>{
  it('reads both source workbooks, preserves their inputs and returns independently priced comparisons',async()=>{
    const engine=await startEngine('2026-12-29',{});
    const reports=[];const validFiles:{filename:string;bytes:Uint8Array}[]=[];
    for(const [filename,subtotal,discount,tax,total] of [
      ['10534_ISC_West_-_Pricing_Tool.xlsx',250004.37,29532.57,8740.71,258745.08],
      ['10534_ISC_West_-_Pricing_Tool_-_R1.xlsx',271802.97,33119.74,9307.21,281110.17],
    ] as const){
      const bytes=new Uint8Array(readFileSync(`${dir}/${filename}`));validFiles.push({filename,bytes});const parsed=parseV25(bytes,filename,engine);
      expect(parsed.details).toMatchObject({jobNumber:'10534',client:'Salto Systems',show:'ISC West',venue:'The Venetian Expo',width:30,depth:50,pricedDate:'2026-01-15',pricedMonth:'2026-01',brandRep:'Omar Jimenez'});
      for(const [key,amount] of Object.entries({Subtotal:subtotal,Discounts:discount,Tax:tax,Investment:total}))expect(Math.round(parsed.targets[key]!*100)/100).toBe(amount);
      expect(parsed.source['Main']?.['V11'].v).toBeLessThan(0);
      expect(parsed.workbook['job']['po']).toBe('');
      expect(parsed.workbook['version']['status']).toBe('Issued');
      if(parsed.revision===1)expect(parsed.details['notes'].some((x:{text:string})=>x.text.includes('Engineering stamps were not included'))).toBe(true);
      expect(parsed.card['scope']).toBe('past-job');expect(parsed.card['referenceSheets']['NewDic']).toBeDefined();
      const before=JSON.stringify(parsed);const report=reconcileV25(parsed,engine);expect(JSON.stringify(parsed)).toBe(before);
      // Changing source inputs must change Hub totals, not merely echo Proposal PDF targets.
      const changed=engine.clone(parsed);changed.workbook['avCx'][0]['cost']+=100;
      expect(reconcileV25(changed,engine).categories.find(x=>x.category==='AV')?.hub).toBeGreaterThan(report.categories.find(x=>x.category==='AV')!.hub);
      if(parsed.revision===1)expect(report.categories.every(x=>x.difference===0)).toBe(true);
      else {expect(report.status).toBe('Needs review');expect(report.lineDifferences.map(x=>x['cell'])).toEqual(['F74','G14']);}
      reports.push(report);
    }
    const batch=reviewV25Batch([...validFiles,{filename:'not-v25.xlsx',bytes:new Uint8Array([1,2,3])}],engine);expect(batch.filter(x=>x.review).length).toBe(2);expect(batch[2]?.error).toBeTruthy();
    expect(()=>reviewV25Batch(Array.from({length:26},()=>({filename:'file.xlsx',bytes:new Uint8Array()})),engine)).toThrow('25');
    const out=process.env['V25_REPORT_PATH'];if(out)writeFileSync(out,JSON.stringify(reports,null,2));
  },60_000);
});

it('reads job number from PO#, a separate client PO, and only Date Created for pricing',async()=>{
  const engine=await startEngine('2026-12-29',{});
  const wb=XLSX.utils.book_new();
  for(const name of ['Milestones & Client Info','Main','Proposal PDF','SH - Items','Rental Labor'])XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([]),name);
  const info=wb.Sheets['Milestones & Client Info']!;
  XLSX.utils.sheet_add_aoa(info,[['PO#',10534],['Booth Size','30 x 50'],['Client PO','CLIENT-99'],['Date Created',new Date('2026-01-15')],['Proposal Expiration',new Date('2025-09-17')]],{origin:'A10'});
  const main=wb.Sheets['Main']!;
  XLSX.utils.sheet_add_aoa(main,[[-10]],{origin:'V11'});
  XLSX.utils.sheet_add_aoa(main,[['The Venetian Expo']],{origin:'W14'});
  XLSX.utils.sheet_add_aoa(main,[['*To include'],['Design Time']],{origin:'A15'});
  XLSX.utils.sheet_add_aoa(main,[['Engineering stamps were not included']],{origin:'Q17'});
  const p=parseV25(new Uint8Array(XLSX.write(wb,{type:'array',bookType:'xlsx'})),'job_R1.xlsx',engine);
  expect(p.details).toMatchObject({jobNumber:'10534',clientPO:'CLIENT-99',pricedDate:'2026-01-15',venue:'The Venetian Expo'});
  expect(p.workbook['job']['po']).toBe('CLIENT-99');expect(p.targets['Tax']).toBe(10);
  expect(p.details['notes'].some((x:{text:string})=>x.text==='Engineering stamps were not included')).toBe(true);
  expect(p.version).toBe(2);
});

it('leaves all 131 sample versions and the master card unchanged during a historical preview',async()=>{
  const {createContext,runInContext}=await import('node:vm');
  const storage=new Map<string,string>();
  const ctx=createContext({window:{addEventListener(){},innerWidth:1440,location:{hash:''}},document:{readyState:'loading',addEventListener(){}},localStorage:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)},location:{hash:''},setInterval:()=>0,setTimeout:()=>0,clearInterval(){},clearTimeout(){},URL,Uint32Array,crypto:globalThis.crypto});
  runInContext(readFileSync('public/legacy/hub-app.js','utf8'),ctx);
  const snapshot=()=>runInContext('JSON.stringify(Object.entries(WBK).map(([id,w])=>[id,compute(w).main.sub,compute(w).main.withTax]))',ctx) as string;
  const before=snapshot();expect(JSON.parse(before)).toHaveLength(131);
  const engine=runInContext('({makeW,compute,clone,RC0})',ctx);
  const cardBefore=JSON.stringify(engine.RC0);
  if(dir){const fn='10534_ISC_West_-_Pricing_Tool.xlsx';const p=parseV25(new Uint8Array(readFileSync(`${dir}/${fn}`)),fn,engine);reconcileV25(p,engine);}
  expect(snapshot()).toBe(before);expect(JSON.stringify(engine.RC0)).toBe(cardBefore);
},30_000);
