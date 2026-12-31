import { existsSync, readFileSync } from 'node:fs';
import { it,expect } from 'vitest';
import { startEngine } from '../lib/mcp/engine';
import { parsePastFile } from '../lib/past-jobs';
const root=process.env['V25_FIXTURE_DIR']||'/mnt/user-uploads/project';
it.skipIf(!existsSync(root+'/10899_Pricing_Tool.xlsx')||!existsSync(root+'/10942_Pricing_Tool_Estimate_R3.xlsx'))('reads the two supplied real workbooks without typing, with independent math',async()=>{
 const engine=await startEngine('2026-12-30',{});
 for(const [filename,total] of [['10899_Pricing_Tool.xlsx',154444.68],['10942_Pricing_Tool_Estimate_R3.xlsx',203784.25]] as const){
  const f=parsePastFile(new Uint8Array(readFileSync(root+'/'+filename)),filename,engine);
  expect(f.workbook['issuedValues'].investment).toBe(total);if(filename.startsWith('10899')){expect(f.parsed.details).toMatchObject({jobNumber:'10899',client:'Gallagher',show:'ISC West',width:30,depth:30});const av=(engine.compute(f.parsed.workbook,f.card)['av'] as Record<string,any>)['rows'];for(const [name,price] of [['43\" 4K LED TV',1050],['85\" HD LED Monitor',2700],['Mouse / Keyboard',120]])expect(av.find((r:Record<string,any>)=>r['n']===name)?.price).toBe(price);}else{expect(f.parsed.revision).toBe(3);expect(f.parsed.targets['GC']).toBe(0);expect(f.parsed.workbook['items'].some((r:Record<string,any>)=>r['uc']===8000&&r['ur']===0)).toBe(true);expect(f.parsed.workbook['hanging'][0].sourceSqft).toBe(300);}
  expect(f.report.hubMath.find(x=>x.category==='Investment')?.hub).toBe(total);
 }
},30000);
