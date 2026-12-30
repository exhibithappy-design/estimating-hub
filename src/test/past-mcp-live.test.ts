// Explicitly enabled read/dry-run checks only. No live project or workbook writes.
import { readFileSync, writeFileSync } from 'node:fs';
import {it,expect} from 'vitest';
import type {ToolContext} from '@lovable.dev/mcp-js';
import {openHub} from '../lib/mcp/hub';
import { runPastImport,runPastList,runPastPreview,runPastStart } from '../lib/mcp/past';
it.skipIf(!process.env['PAST_MCP_CHECK'])('all four MCP paths run as Liz, preview only, and replay arguments are checked',async()=>{
 const session=JSON.parse(readFileSync('/root/.cache/lovable-auth/session.json','utf8'));
 const ctx={isAuthenticated:()=>true,getUserId:()=>session.user_id,getToken:()=>session.access_token} as unknown as ToolContext;
 const files=['10534_ISC_West_-_Pricing_Tool.xlsx','10534_ISC_West_-_Pricing_Tool_-_R1.xlsx'].map(filename=>({filename,base64:readFileSync('/mnt/user-uploads/project/'+filename).toString('base64'),outcome:'Signed' as const}));
 const read=(r:Awaited<ReturnType<typeof runPastImport>>)=>{expect('isError' in r?r.isError:false).not.toBe(true);return JSON.parse(r.content[0]!.text);};
 const imported=read(await runPastImport(ctx,files));expect(imported.rows.map((r:{status:string})=>r.status)).toEqual(['Already in the Hub','Already in the Hub']);
 const hub=await openHub(ctx);expect(JSON.stringify(hub.engine.queue({}))).not.toContain('past-10534');expect(JSON.stringify(hub.engine.capacity())).not.toContain('past-10534');
 const listed=read(await runPastList(ctx,'Salto Systems','10534'));expect(listed.past_jobs).toHaveLength(1);
 const preview=read(await runPastPreview(ctx,'past-10534-r1'));expect(preview.thenTotal).toBe(281110.17);
 const start=read(await runPastStart(ctx,'past-10534-r1',{jobno:'Reprice test, ignore',show:'Reprice test, ignore',client:'Salto Systems',city:'Las Vegas, NV',w:30,d:50,showOpen:'2027-04-01',installStart:'2027-03-28',due:'2027-03-01',est:'Liz Tran'}));expect(start.dry_run).toBe(true);expect(start.copied_lines.version.status).toBe('Draft');
 // Alex, Dec 29: issued subtotals and totals to the cent, no Deal check, no signed date taken from Date Created.
 const sums=[];for(const [id,sub,total] of [['past-10534-r0',250004.37,258745.08],['past-10534-r1',271802.97,281110.17]] as const){const s=hub.engine.summary({workbook:id}) as any,f=JSON.stringify(hub.engine.flags({workbook:id}));
  expect(s.totals.price).toBe(sub);expect(s.totals.price_with_tax).toBe(total);expect(s.deal.manager_ok_needed).toBe(false);expect(s.deal.status).toBe('Past job, priced January 2026. No Deal check.');expect(s.signed).toBeNull();expect(s.signed_date).toBe('Signed date not recorded');expect(s.priced).toBe('2026-01-15');
  // The Deal block's list price is named so it cannot be read as the quoted total (Alex, Dec 29).
  expect(s.deal.workbook_price).toBeUndefined();expect(s.deal.list_price_before_discounts-s.deal.discount).toBeCloseTo(sub,2);if(id==='past-10534-r1'){expect(s.deal.list_price_before_discounts).toBe(304922.71);expect(s.deal.discount).toBe(33119.74);}
  for(const bad of ['Below the lowest price','manager approval','Below margin floor'])expect(JSON.stringify(s)+f).not.toContain(bad);
  sums.push({id,version:s.version_no,status:s.status,priced:s.priced,signed_date:s.signed_date,price:s.totals.price,tax:s.totals.tax,price_with_tax:s.totals.price_with_tax,discount:s.totals.discount,deal:s.deal,sections:s.proposal_sections.map((x:any)=>[x.section,x.price])});}
 writeFileSync('/tmp/past-summary.json',JSON.stringify(sums,null,1));
 writeFileSync('/tmp/past-mcp-result.json',JSON.stringify({importPreview:imported.preview_id,startPreview:start.preview_id,nowTotal:preview.nowTotal,passed:true}));
},60000);
// Alex, Dec 30: Claude's tools show a past job's issued values, never the Hub's recalculation in their place. Reads only.
it.skipIf(!process.env['PAST_MCP_CHECK'])('get_summary, get_project and list_past_jobs report issued values with hub_recalculation apart',async()=>{
 const session=JSON.parse(readFileSync('/root/.cache/lovable-auth/session.json','utf8'));
 const ctx={isAuthenticated:()=>true,getUserId:()=>session.user_id,getToken:()=>session.access_token} as unknown as ToolContext;
 const hub=await openHub(ctx),out:Record<string,unknown>={};
 const s=hub.engine.summary({workbook:'past-11182-r5'}) as any;
 expect(s.totals.price_with_tax).toBe(113767.72);expect(s.totals.price).toBe(110937.15);expect(s.totals.tax).toBe(2830.57);expect(s.issued_values_captured).toBe(true);
 expect(s.issued).toMatchObject({subtotal:110937.15,tax:2830.57,total_investment:113767.72});expect(s.issued.by_section.find((x:any)=>x.section==='Flooring').price).toBe(1633.4);
 expect(s.hub_recalculation).toMatchObject({total_investment:113767.72,difference:0,matches_issued:true});expect(JSON.stringify(s)).not.toContain('114035.9');
 const o=hub.engine.summary({workbook:'past-10534-r0'}) as any;expect(o.totals.price_with_tax).toBe(258745.08);expect(o.issued.total_investment).toBe(258745.08);expect(o.hub_recalculation).toMatchObject({total_investment:263138.04,difference:4392.96,matches_issued:false});
 const r1=hub.engine.summary({workbook:'past-10534-r1'}) as any;expect(r1.totals.price_with_tax).toBe(281110.17);expect(r1.totals.price).toBe(271802.97);
 const p=hub.engine.project('past-11182') as any;expect(p.versions).toHaveLength(1);expect(p.versions[0]).toMatchObject({revision:'R5',past_job:true,issued_values_captured:true});expect(p.versions[0].issued.total_investment).toBe(113767.72);expect(p.versions[0].hub_recalculation.matches_issued).toBe(true);
 const listed=JSON.parse((await runPastList(ctx)).content[0]!.text);const j=listed.past_jobs.find((x:any)=>x.job_number==='11182'),k=listed.past_jobs.find((x:any)=>x.job_number==='10534');
 expect(j.issued.total_investment).toBe(113767.72);expect(j.hub_recalculation.total_investment).toBe(113767.72);expect(k.issued.total_investment).toBe(281110.17);expect(listed.issued_values_not_captured).toEqual([]);
 out['summary_11182']={totals:s.totals,issued:s.issued,hub_recalculation:s.hub_recalculation};out['summary_10534_original']={issued:o.issued.total_investment,hub_recalculation:o.hub_recalculation};out['list']=listed.past_jobs.map((x:any)=>[x.job_number,x.outcome,x.issued?.total_investment,x.hub_recalculation?.total_investment,x.hub_recalculation?.difference]);
 writeFileSync('/tmp/past-issued-live.json',JSON.stringify(out,null,1));
},60000);
