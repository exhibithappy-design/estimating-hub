import { it,expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseBrowserPast } from '../legacy/past-jobs';
import { parsePastFile, makePastRecord, pastPreview, derivedProject, pastRole, FORMULA_ERROR } from '../lib/past-jobs';
import { startEngine } from '../lib/mcp/engine';
const dir=process.env['V25_FIXTURE_DIR'];
it('only admins and estimators may import history',()=>{expect(pastRole('Admin')).toBe(true);expect(pastRole('Estimator')).toBe(true);expect(pastRole('Team lead')).toBe(false);});
it.skipIf(!dir)('both real revisions parse identically through browser and MCP paths, preserve issued values and reprice with corrected math',async()=>{
 const e=await startEngine('2026-12-29',{});
 for(const [filename,total] of [['10534_ISC_West_-_Pricing_Tool.xlsx',258745.08],['10534_ISC_West_-_Pricing_Tool_-_R1.xlsx',281110.17]] as const){
  const bytes=new Uint8Array(readFileSync(`${dir}/${filename}`));const app=parseBrowserPast(bytes,filename,e),mcp=parsePastFile(bytes,filename,e);expect(app).toEqual(mcp);
  expect(()=>makePastRecord(app,'p','w',undefined as never)).toThrow('Pick Signed');const rec=makePastRecord(app,'p','w','Signed');expect(rec.project['est']).toBe('Estimator not recorded');expect(rec.workbook['frozenCard']['historicalODC']).toEqual({costPercent:0.02,markup:2});expect((e.compute(rec.workbook)['main'] as Record<string,number>)['withTax']).toBeCloseTo(total,2);
  const old=JSON.stringify(rec),preview=pastPreview(rec.workbook,app.card,'test',e);expect(JSON.stringify(rec)).toBe(old);expect(preview.workbook['past']).toBeUndefined();expect(preview.workbook['issuedValues']).toBeUndefined();expect(preview.workbook['items'].map((x:{qty:number})=>x.qty)).toEqual(rec.workbook['items'].map((x:{qty:number})=>x.qty));
  if(app.parsed.revision===0){expect(rec.workbook['issuedValues']).toEqual({onsite:2864,odc:3959.43});expect(app.report.formulaFlag).toBe(FORMULA_ERROR);expect(preview.nowTotal).toBeGreaterThan(total);}
  const n=derivedProject(rec.workbook,rec.project,{jobno:'new',show:'New show',showOpen:'2027-04-01',installStart:'2027-03-30',due:'2027-03-01',est:'Liz Tran',client:'Salto Systems',city:'Las Vegas, NV',w:30,d:50},app.card,'current',e,'new','new-w','2026-12-29');expect(n.project['status']).toBe('active');expect(n.workbook['version']['status']).toBe('Draft');expect(n.workbook['frozenCard']).toBeUndefined();expect(n.workbook['basedOn']['workbook']).toBe('w');
 }
},60000);
it('new work requires its own job number, show, dates and estimator',async()=>{const e=await startEngine('2026-12-29',{});expect(()=>derivedProject({}, {}, {}, e.RC0,'current',e,'p','w','2026-12-29')).toThrow('Enter the new job number');});
